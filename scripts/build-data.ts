// CLI: `npm run data:build`. Builds every city config in `src/cities/` except the
// template (Requirements 1.3, 13.1).
//
// Per city:
// 1. Recover from a crashed earlier run (`planRecovery`): delete a stale `.tmp-<city>/`, and
//    restore or delete a stale `.bak-<city>/` (1.8, 11.4).
// 2. Run the read-only pipeline. On any Validation_Error, stop: nothing under `public/data/`
//    changes (11.4).
// 3. Serialise every Output_File with `buildOutputFiles` (deterministic, 11.5 to 11.7) and write
//    them into `public/data/.tmp-<city>/`, with `OverlayResult.image` already set (5.9). Then
//    write one `oldmap-<mapId>.jpg` Web_Image per Available_Overlay beside them (5.8, 5.11). A
//    Web_Image that fails or has the wrong size fails the city before the swap.
// 4. Swap: rename `<city>/` to `.bak-<city>/` (when it exists), rename `.tmp-<city>/` to
//    `<city>/`, delete `.bak-<city>/`. If the second rename fails, `.bak-<city>/` is renamed back.
// On any failure before the swap, `.tmp-<city>/` is deleted and `<city>/` is left untouched.
// A crash in one city is reported against it and the other cities still build; the process
// then exits 1.
//
// All renames stay inside `public/data/`, so each is atomic. Nothing under `src/cities/`,
// `data/raw/` or `data/traced/` is ever written (1.9).

import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { CITIES_DIR, listCityIds, printIssues, REPO_ROOT, runCityPipeline } from './city-pipeline.ts'
import { buildOutputFiles, type CityOutputs } from './lib/outputs.ts'
import sharp from 'sharp'
import {
  bakDir,
  outputDir,
  planRecovery,
  type RecoveryAction,
  tmpDir,
  WEB_IMAGE_MAX_SIDE_PX,
  webImageFileName,
  webImageSize,
} from './lib/paths.ts'
import { error, hasErrors, type Issue, warning } from './lib/result.ts'
import type { CityConfig, OverlayResult } from './lib/types.ts'
import { withWebImagePaths } from './lib/web-image.ts'

interface BuildOutcome {
  issues: Issue[]
  /** Repo-relative paths written for the city; empty when it had errors. */
  written: string[]
}

/** Absolute path for a repo-relative one. */
const abs = (repoPath: string): string => join(REPO_ROOT, repoPath)

async function buildCity(cityId: string): Promise<BuildOutcome> {
  const dirs = { city: outputDir(cityId), tmp: tmpDir(cityId), bak: bakDir(cityId) }
  const issues: Issue[] = []

  // 1. Stale-folder recovery.
  const actions = planRecovery({
    tmpExists: await exists(dirs.tmp),
    bakExists: await exists(dirs.bak),
    cityExists: await exists(dirs.city),
  })
  for (const action of actions) {
    await recover(action, dirs)
    issues.push(
      warning({ cityId, rule: '11.4', message: `recovered from an earlier interrupted build: ${describe(action, dirs)}` }),
    )
  }

  // 2. Pipeline (read-only).
  const run = await runCityPipeline(cityId)
  issues.push(...run.issues)
  if (hasErrors(run.issues)) return { issues, written: [] }
  const pipelineOutputs = completeOutputs(run)
  // 5.9: `image` is set before `overlays.json` is serialised.
  const outputs: CityOutputs = { ...pipelineOutputs, overlays: withWebImagePaths(cityId, pipelineOutputs.overlays) }

  // 3. Stage every output in `.tmp-<city>/`: the JSON files, then one Web_Image per
  // Available_Overlay, so the images are swapped in together with the JSON.
  const files = buildOutputFiles(outputs)
  const images = webImageJobs(run.config, outputs.overlays, dirs.tmp)
  try {
    await mkdir(abs(dirs.tmp), { recursive: true })
    for (const file of files) await writeFile(abs(`${dirs.tmp}/${file.name}`), file.content, 'utf8')
    const imageIssues: Issue[] = []
    for (const job of images) imageIssues.push(...(await writeWebImage(job, cityId)))
    if (hasErrors(imageIssues)) {
      // A failed Web_Image fails this city: nothing is swapped in.
      await rm(abs(dirs.tmp), { recursive: true, force: true })
      return { issues: [...issues, ...imageIssues], written: [] }
    }
    issues.push(...imageIssues)
  } catch (e) {
    await rm(abs(dirs.tmp), { recursive: true, force: true })
    throw e
  }

  // 4. Swap.
  const hadCity = await exists(dirs.city)
  try {
    if (hadCity) await rename(abs(dirs.city), abs(dirs.bak))
  } catch (e) {
    await rm(abs(dirs.tmp), { recursive: true, force: true })
    throw e
  }
  try {
    await rename(abs(dirs.tmp), abs(dirs.city))
  } catch (e) {
    if (hadCity) await rename(abs(dirs.bak), abs(dirs.city))
    await rm(abs(dirs.tmp), { recursive: true, force: true })
    throw e
  }
  if (hadCity) {
    try {
      await rm(abs(dirs.bak), { recursive: true, force: true })
    } catch (e) {
      // The new outputs are in place; the next run deletes the leftover (planRecovery).
      issues.push(warning({ cityId, rule: '11.4', message: `${dirs.bak}/ could not be deleted (${errorText(e)})` }))
    }
  }
  const writtenNames = [...files.map((f) => f.name), ...images.map((j) => j.fileName)]
  return { issues, written: writtenNames.map((name) => `${dirs.city}/${name}`) }
}

/** One Web_Image to write: the repo-relative Image_File and the staged output path. */
interface WebImageJob {
  imageFile: string
  fileName: string
  /** Repo-relative path inside `.tmp-<city>/`. */
  outFile: string
}

/** One job per available Overlay_Result, using the Image_File its config entry names. */
function webImageJobs(config: CityConfig | null, overlays: readonly OverlayResult[], tmp: string): WebImageJob[] {
  const byId = new Map((config?.oldMaps ?? []).map((m) => [m.id, m]))
  return overlays
    .filter((o) => o.available)
    .map((o) => {
      const overlay = byId.get(o.id)
      if (overlay === undefined) throw new Error(`overlay ${o.id} has no config entry`)
      const fileName = webImageFileName(o.id)
      return { imageFile: overlay.imageFile, fileName, outFile: `${tmp}/${fileName}` }
    })
}

/**
 * Write one Web_Image with sharp (5.8): long side at most WEB_IMAGE_MAX_SIDE_PX, never enlarged,
 * JPEG quality 80. sharp drops EXIF and other metadata by default (no `withMetadata`). The
 * Image_File is only read (5.10). The written size is read back and must equal `webImageSize` of
 * the original; any failure is a Validation_Error for the city.
 */
async function writeWebImage(job: WebImageJob, cityId: string): Promise<Issue[]> {
  const fail = (message: string): Issue[] => [error({ cityId, file: job.imageFile, rule: '5.8', message })]
  const input = abs(job.imageFile)
  const output = abs(job.outFile)
  try {
    const original = await sharp(input).metadata()
    await sharp(input)
      .resize({ width: WEB_IMAGE_MAX_SIDE_PX, height: WEB_IMAGE_MAX_SIDE_PX, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toFile(output)
    const written = await sharp(output).metadata()
    const expected = webImageSize(original.width, original.height)
    if (written.width !== expected.widthPx || written.height !== expected.heightPx) {
      return fail(
        `the web image ${job.fileName} is ${written.width} × ${written.height} px, ` +
          `expected ${expected.widthPx} × ${expected.heightPx} px`,
      )
    }
    return []
  } catch (e) {
    return fail(`the web image ${job.fileName} could not be generated (${errorText(e).split(input).join(job.imageFile)})`)
  }
}

/** The pipeline outputs, all present. `runCityPipeline` leaves one null only alongside a Validation_Error. */
function completeOutputs(run: Awaited<ReturnType<typeof runCityPipeline>>): CityOutputs {
  const { overlays, lakes, coverage, floodPoints, drains, stats } = run
  if (
    overlays === null ||
    lakes === null ||
    coverage === null ||
    floodPoints === null ||
    drains === null ||
    stats === null
  ) {
    throw new Error(`${run.cityId}: missing pipeline outputs despite no Validation_Error`)
  }
  return { overlays, lakes, coverage, floodPoints, drains, stats }
}

async function recover(action: RecoveryAction, dirs: { city: string; tmp: string; bak: string }): Promise<void> {
  if (action.kind === 'delete-tmp') await rm(abs(dirs.tmp), { recursive: true, force: true })
  else if (action.kind === 'delete-bak') await rm(abs(dirs.bak), { recursive: true, force: true })
  else await rename(abs(dirs.bak), abs(dirs.city))
}

function describe(action: RecoveryAction, dirs: { city: string; tmp: string; bak: string }): string {
  if (action.kind === 'delete-tmp') return `deleted the unfinished ${dirs.tmp}/`
  if (action.kind === 'delete-bak') return `deleted the leftover ${dirs.bak}/`
  return `restored ${dirs.bak}/ to ${dirs.city}/`
}

async function exists(repoPath: string): Promise<boolean> {
  try {
    await stat(abs(repoPath))
    return true
  } catch {
    return false
  }
}

/** An error's message with the absolute repo root removed, so output carries no machine paths. */
function errorText(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e)
  return message.split(REPO_ROOT).join('')
}

async function main(): Promise<void> {
  const cityIds = await listCityIds()
  if (cityIds.length === 0) {
    console.error(`No city configs found in ${CITIES_DIR}/.`)
    process.exitCode = 1
    return
  }

  const failed: string[] = []
  for (const cityId of cityIds) {
    let outcome: BuildOutcome
    try {
      outcome = await buildCity(cityId)
    } catch (e) {
      // A crash (e.g. a write or rename failure) fails this city only.
      outcome = {
        issues: [error({ cityId, rule: '11.4', message: `the build crashed: ${errorText(e)}` })],
        written: [],
      }
    }
    const { issues, written } = outcome
    printIssues(issues)
    if (hasErrors(issues)) {
      failed.push(cityId)
      console.error(`${cityId}: failed with ${count(issues, 'error')} error(s); existing outputs left unchanged.`)
    } else {
      console.log(`${cityId}: built with ${count(issues, 'warning')} warning(s). Wrote ${written.join(', ')}.`)
    }
  }

  if (failed.length > 0) {
    console.error(`data:build: ${failed.length} of ${cityIds.length} city(ies) failed: ${failed.join(', ')}.`)
    process.exitCode = 1
  }
}

function count(issues: Issue[], severity: Issue['severity']): number {
  return issues.filter((i) => i.severity === severity).length
}

await main()

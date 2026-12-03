// CLI: `npm run data:build`. Builds every city config in `src/cities/` except the
// template (Requirements 1.3, 13.1).
//
// Per city:
// 1. Recover from a crashed earlier run (`planRecovery`): delete a stale `.tmp-<city>/`, and
//    restore or delete a stale `.bak-<city>/` (1.8, 11.4).
// 2. Run the read-only pipeline. On any Validation_Error, stop: nothing under `public/data/`
//    changes (11.4).
// 3. Serialise every Output_File with `buildOutputFiles` (deterministic, 11.5 to 11.7) and write
//    them into `public/data/.tmp-<city>/`.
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
import { bakDir, outputDir, planRecovery, type RecoveryAction, tmpDir } from './lib/paths.ts'
import { error, hasErrors, type Issue, warning } from './lib/result.ts'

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
  const outputs = completeOutputs(run)

  // 3. Stage every output in `.tmp-<city>/`.
  const files = buildOutputFiles(outputs)
  try {
    await mkdir(abs(dirs.tmp), { recursive: true })
    for (const file of files) await writeFile(abs(`${dirs.tmp}/${file.name}`), file.content, 'utf8')
    // Task 10.3 hook: write each Available_Overlay's `oldmap-<mapId>.jpg` into `dirs.tmp` here,
    // so the web image is swapped in together with the JSON files.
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
  return { issues, written: files.map((f) => `${dirs.city}/${f.name}`) }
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

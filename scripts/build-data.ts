// CLI: `npm run data:build`. Builds every city config in `src/cities/` except the
// template (Requirements 1.3, 13.1).
// At this stage it runs the config, overlay (corners and alignment RMS) and lake and
// coverage stages and, for a city with no Validation_Error, writes `overlays.json`,
// `lakes.geojson` and `coverage.geojson` to `public/data/<city>/` with an interim writer.
// Task 9.4 replaces the interim writer with deterministic serialisation and the
// atomic staging swap. Nothing under `src/cities/`, `data/raw/` or `data/traced/` is
// ever written.

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  CITIES_DIR,
  type CityPipelineResult,
  listCityIds,
  printIssues,
  REPO_ROOT,
  runCityPipeline,
} from './city-pipeline.ts'
import { coverageToFeatureCollection, lakesToFeatureCollection } from './lib/lakes.ts'
import { hasErrors, type Issue } from './lib/result.ts'

/** Repo-relative folder that holds one Output_Directory per city. */
const OUTPUT_ROOT = 'public/data'

interface BuildOutcome {
  issues: Issue[]
  /** Repo-relative paths written for the city; empty when it had errors. */
  written: string[]
}

async function buildCity(cityId: string): Promise<BuildOutcome> {
  const run = await runCityPipeline(cityId)
  if (hasErrors(run.issues)) return { issues: run.issues, written: [] }
  return { issues: run.issues, written: await writeOutputs(run) }
}

/**
 * Interim writer: plain `JSON.stringify` with a 2-space indent and a trailing newline, straight
 * into `public/data/<city>/`. Called only for a city with no Validation_Error.
 */
async function writeOutputs(run: CityPipelineResult): Promise<string[]> {
  const { overlays, lakes, coverage } = run
  if (overlays === null || lakes === null || coverage === null) {
    // runCityPipeline sets these to null only alongside a Validation_Error.
    throw new Error(`${run.cityId}: missing pipeline outputs despite no Validation_Error`)
  }
  const dir = `${OUTPUT_ROOT}/${run.cityId}`
  await mkdir(join(REPO_ROOT, dir), { recursive: true })

  const outputs: [name: string, contents: unknown][] = [
    ['overlays.json', overlays],
    ['lakes.geojson', lakesToFeatureCollection(lakes)],
    ['coverage.geojson', coverageToFeatureCollection(coverage)],
  ]
  const written: string[] = []
  for (const [name, contents] of outputs) {
    const file = `${dir}/${name}`
    await writeFile(join(REPO_ROOT, file), `${JSON.stringify(contents, null, 2)}\n`, 'utf8')
    written.push(file)
  }
  return written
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
    const { issues, written } = await buildCity(cityId)
    printIssues(issues)
    if (hasErrors(issues)) {
      failed.push(cityId)
      console.error(`${cityId}: failed with ${count(issues, 'error')} error(s); nothing written.`)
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

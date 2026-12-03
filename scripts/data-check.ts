// CLI: `npm run data:check -- --city <id>`. Runs every pipeline validation for one
// city and writes no files (Requirement 13.2). A missing or unknown `--city` prints
// the known city ids and exits non-zero (Requirement 13.3).
// At this stage it validates the city config, the old-map overlays and their alignment
// error, and the traced lakes and coverage, and prints a 9.3 Warning for any declared
// flood-point or drain source while KML ingestion is not built; on success it prints the
// lake count, coverage polygon count and each overlay with its alignment error
// (Requirement 13.4).

import { listCityIds, printIssues, runCityPipeline } from './city-pipeline.ts'
import { parseCityArg } from './lib/config.ts'
import { hasErrors, type Issue } from './lib/result.ts'
import type { OverlayResult } from './lib/types.ts'

async function checkCity(cityId: string): Promise<Issue[]> {
  const run = await runCityPipeline(cityId)
  printIssues(run.issues)
  const { overlays, lakes, coverage } = run
  if (!hasErrors(run.issues) && overlays !== null && lakes !== null && coverage !== null) {
    console.log(
      `${cityId}: no errors. ${countOf(lakes.length, 'lake')}, ${countOf(coverage.length, 'coverage polygon')}. ` +
        `Old maps: ${overlays.map(describeOverlay).join(', ')}.`,
    )
  }
  return run.issues
}

/** e.g. `11 lakes`, `1 coverage polygon`. */
function countOf(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`
}

/** e.g. `blr-1914 (available, alignment error about 66 m RMS)` or `ams-1950s (pending)`. */
function describeOverlay(o: OverlayResult): string {
  if (!o.available) return `${o.id} (pending)`
  const rms = o.alignmentRmsM === null ? 'not measured' : `about ${o.alignmentRmsM} m RMS`
  return `${o.id} (available, alignment error ${rms})`
}

async function main(): Promise<void> {
  const arg = parseCityArg(process.argv.slice(2), await listCityIds())
  if (arg.value === null) {
    printIssues(arg.issues)
    process.exitCode = 1
    return
  }

  const issues = await checkCity(arg.value)
  if (hasErrors(issues)) {
    const errors = issues.filter((i) => i.severity === 'error').length
    console.error(`${arg.value}: check failed with ${errors} error(s).`)
    process.exitCode = 1
  }
}

await main()

// CLI: `npm run data:check -- --city <id>`. Runs every pipeline validation for one
// city and writes no files (Requirement 13.2). A missing or unknown `--city` prints
// the known city ids and exits non-zero (Requirement 13.3).
// At this stage it validates the city config and the old-map overlays; later tasks
// add the lake, coverage and alignment checks and the full summary (Requirement 13.4).

import { listCityIds, printIssues, runCityPipeline } from './city-pipeline.ts'
import { parseCityArg } from './lib/config.ts'
import { hasErrors, type Issue } from './lib/result.ts'

async function checkCity(cityId: string): Promise<Issue[]> {
  const run = await runCityPipeline(cityId)
  printIssues(run.issues)
  if (!hasErrors(run.issues) && run.overlays !== null) {
    const overlays = run.overlays.map((o) => `${o.id} (${o.available ? 'available' : 'pending'})`).join(', ')
    console.log(`${cityId}: no errors. Old maps: ${overlays}.`)
  }
  return run.issues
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

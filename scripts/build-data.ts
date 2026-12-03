// CLI: `npm run data:build`. Builds every city config in `src/cities/` except the
// template (Requirements 1.3, 13.1).
// At this stage it loads and validates each config and reports issues; no output
// files are written yet. Tasks 2.7 onward add an interim writer, and task 9.4
// replaces it with the atomic staging swap. Nothing under `src/cities/` is ever written.

import { CITIES_DIR, listCityIds, printIssues, runCityPipeline } from './city-pipeline.ts'
import { hasErrors, type Issue } from './lib/result.ts'

async function buildCity(cityId: string): Promise<Issue[]> {
  const run = await runCityPipeline(cityId)
  return run.issues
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
    const issues = await buildCity(cityId)
    printIssues(issues)
    if (hasErrors(issues)) {
      failed.push(cityId)
      console.error(`${cityId}: failed with ${count(issues, 'error')} error(s); nothing written.`)
    } else {
      console.log(`${cityId}: config valid, ${count(issues, 'warning')} warning(s). No output files are written yet.`)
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

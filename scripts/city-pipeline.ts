// Read-only orchestration for one city, shared by `data:build` and `data:check`.
// This module reads input files and calls the pure functions in `scripts/lib/`.
// It never writes a file: writing belongs to `scripts/build-data.ts` alone, and
// nothing under `src/cities/` is ever written (Requirements 1.9, 13.2, 13.5).
// Issue file paths are repo-relative with forward slashes, so messages carry no
// machine-specific paths.

import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadCityIds, validateCityConfig } from './lib/config.ts'
import { error, formatIssue, type Issue } from './lib/result.ts'
import type { CityConfig } from './lib/types.ts'

/** Absolute path of the repository root (the parent of `scripts/`). */
export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url))

/** Repo-relative folder holding the hand-edited city configs. */
export const CITIES_DIR = 'src/cities'

/**
 * What one pipeline run produced for a city. Later tasks add the output
 * contents (overlays, lakes, coverage, flood points, drains, stats).
 */
export interface CityPipelineResult {
  cityId: string
  /** Repo-relative config path, e.g. `src/cities/bangalore.json`. */
  configFile: string
  /** The validated config, or null when it failed to load or validate. */
  config: CityConfig | null
  /** Every Validation_Error and Warning found, in the order the stages ran. */
  issues: Issue[]
}

/** City ids under `src/cities/`, sorted, without the template (Requirement 1.3). */
export async function listCityIds(root: string = REPO_ROOT): Promise<string[]> {
  return loadCityIds(await readdir(join(root, CITIES_DIR)))
}

/** Load and validate one city. Reads files only; never writes. */
export async function runCityPipeline(cityId: string, root: string = REPO_ROOT): Promise<CityPipelineResult> {
  const configFile = `${CITIES_DIR}/${cityId}.json`
  const fail = (message: string): CityPipelineResult => ({
    cityId,
    configFile,
    config: null,
    issues: [error({ cityId, file: configFile, rule: '1.1', message })],
  })

  let text: string
  try {
    text = await readFile(join(root, configFile), 'utf8')
  } catch (e) {
    // Report the error code (e.g. ENOENT), not the message, which holds an absolute path.
    return fail(`the city config could not be read (${errorCode(e)})`)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (e) {
    return fail(`the city config is not valid JSON: ${errorMessage(e)}`)
  }

  const validated = validateCityConfig(parsed, configFile)
  return { cityId, configFile, config: validated.value, issues: validated.issues }
}

/** Print each issue with `formatIssue`: errors to stderr, warnings with `console.warn`. */
export function printIssues(issues: readonly Issue[]): void {
  for (const issue of issues) {
    if (issue.severity === 'error') console.error(formatIssue(issue))
    else console.warn(formatIssue(issue))
  }
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function errorCode(e: unknown): string {
  const code: unknown = typeof e === 'object' && e !== null && 'code' in e ? e.code : undefined
  return typeof code === 'string' ? code : errorMessage(e)
}

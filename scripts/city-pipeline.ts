// Read-only orchestration for one city, shared by `data:build` and `data:check`.
// This module reads input files and calls the pure functions in `scripts/lib/`.
// It never writes a file: writing belongs to `scripts/build-data.ts` alone, and
// nothing under `src/cities/` is ever written (Requirements 1.9, 13.2, 13.5).
// Issue file paths are repo-relative with forward slashes, so messages carry no
// machine-specific paths.

import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { ATTRIBUTION_PATH, checkAttribution } from './lib/attribution.ts'
import {
  classifyOverlay,
  cornersInBbox,
  loadCityIds,
  type OverlayClassification,
  overlayInputFiles,
  pendingSourceWarnings,
  requireAvailableOverlay,
  sortOverlays,
  validateCityConfig,
} from './lib/config.ts'
import { cleanCoverage, cleanLakes, sortLakes } from './lib/lakes.ts'
import { alignmentWarning, computeAlignmentRmsM, parseControlPoints } from './lib/points.ts'
import { error, formatIssue, hasErrors, type Issue, type Result } from './lib/result.ts'
import { computeStats, type StatsSource, TRACED_DATA_LICENSE_PATH, tracedDataSource } from './lib/stats.ts'
import type {
  CityConfig,
  CityStats,
  CleanCoverage,
  CleanLake,
  ControlPoint,
  Drain,
  FloodPoint,
  OldMapOverlay,
  OverlayResult,
  WorldFileTransform,
} from './lib/types.ts'
import { computeCorners, type Corners, parseWorldFile } from './lib/worldfile.ts'

/** Absolute path of the repository root (the parent of `scripts/`). */
export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url))

/** Repo-relative folder holding the hand-edited city configs. */
export const CITIES_DIR = 'src/cities'

/**
 * Blob URL of the repository's default branch, used to link repository files from built data
 * (the deployed site serves only `public/`).
 */
export const REPO_FILE_URL = 'https://github.com/souparno-nag/ghost-lakes/blob/main'

/** What one pipeline run produced for a city. */
export interface CityPipelineResult {
  cityId: string
  /** Repo-relative config path, e.g. `src/cities/bangalore.json`. */
  configFile: string
  /** The validated config, or null when it failed to load or validate. */
  config: CityConfig | null
  /**
   * The contents of `overlays.json`: one Overlay_Result per Old_Map_Overlay, sorted by year
   * then id (Requirements 2.5, 2.6). Null when the config is invalid or the overlay stage
   * reported a Validation_Error, so a non-null value is always complete.
   */
  overlays: OverlayResult[] | null
  /**
   * The cleaned lakes of every Available_Overlay, sorted by `sourceYear` then `id` (3.11).
   * Null when the config is invalid or the lake and coverage stage reported a Validation_Error.
   */
  lakes: CleanLake[] | null
  /**
   * The cleaned coverage polygons of every Available_Overlay, in overlay order (year then id)
   * and then file order (7.1). Null under the same conditions as `lakes`.
   */
  coverage: CleanCoverage[] | null
  /**
   * The contents of `flood-points.geojson`. Always empty for a valid config until KML ingestion
   * is built (task 12): a declared `floodPointSource` only adds a 9.3 Warning (9.1, 9.3). Null
   * only when the config is invalid.
   */
  floodPoints: FloodPoint[] | null
  /** The contents of `drains.geojson`, under the same rules as `floodPoints` (9.2, 9.3). */
  drains: Drain[] | null
  /**
   * The contents of `stats.json` (Requirements 10, 12.7), computed from `lakes`, `floodPoints`,
   * `drains` and the Available_Overlays. Null when any earlier stage reported a
   * Validation_Error, so it always describes the outputs written beside it.
   */
  stats: CityStats | null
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
    overlays: null,
    lakes: null,
    coverage: null,
    floodPoints: null,
    drains: null,
    stats: null,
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
  const config = validated.value
  const issues = [...validated.issues]
  if (config === null) {
    return {
      cityId,
      configFile,
      config,
      overlays: null,
      lakes: null,
      coverage: null,
      floodPoints: null,
      drains: null,
      stats: null,
      issues,
    }
  }

  const overlays = await runOverlayStage(config, configFile, root)
  issues.push(...overlays.issues)
  // Lakes and coverage are cleaned even when an overlay failed to place, so one run reports
  // every problem.
  const traced = await runTracedStage(config, overlays.available, root)
  issues.push(...traced.issues)
  // Flood points and drains (Requirement 9): KML ingestion is not built yet, so both are empty
  // and each declared source gets a 9.3 Warning. Task 12 reads the KML here instead.
  issues.push(...pendingSourceWarnings(config))
  // Attribution (Requirements 12.2, 12.3): runs whenever the config is valid, so one run reports
  // every problem. Its errors block the build like any other Validation_Error.
  issues.push(...(await runAttributionStage(config, overlays.available, root)))
  // Traced-data licence (ghost-map 9.5, 9.6): read `data/LICENSE` whenever the config is valid,
  // so a missing or unrecognised licence is reported in the same run as every other problem.
  // Its error blocks the build; there is no fallback licence.
  const tracedLicense = await runTracedLicenseStage(config, traced.lakes ?? [], root)
  issues.push(...tracedLicense.issues)
  const floodPoints: FloodPoint[] = []
  const drains: Drain[] = []
  // Statistics (Requirements 10, 12.7), only when every earlier stage passed. With no errors
  // the lake stage always returns its lakes; the null check only narrows the type.
  let stats: CityStats | null = null
  if (!hasErrors(issues) && traced.lakes !== null) {
    const computed = runStatsStage(
      config,
      configFile,
      overlays.available,
      traced.lakes,
      floodPoints,
      drains,
      tracedLicense.value ?? undefined,
    )
    issues.push(...computed.issues)
    stats = computed.value
  }
  return {
    cityId,
    configFile,
    config,
    overlays: overlays.value,
    lakes: traced.lakes,
    coverage: traced.coverage,
    floodPoints,
    drains,
    stats,
    issues,
  }
}

/** Print each issue with `formatIssue`: errors to stderr, warnings with `console.warn`. */
export function printIssues(issues: readonly Issue[]): void {
  for (const issue of issues) {
    if (issue.severity === 'error') console.error(formatIssue(issue))
    else console.warn(formatIssue(issue))
  }
}

// ---------------------------------------------------------------------------
// Overlay stage (Requirements 2.1 to 2.6, 5.2 to 5.4, 5.7, 6.1 to 6.5).

/** Where an Available_Overlay sits and how well it lines up with today's map. */
interface OverlayPlacement {
  transform: WorldFileTransform
  /** Original image size, the one the world file was made against (5.4). */
  widthPx: number
  heightPx: number
  corners: Corners
  /** Alignment_RMS in metres, unrounded (6.2). Rounded only when the Overlay_Result is built (6.3). */
  alignmentRmsM: number
}

interface OverlayStage extends Result<OverlayResult[]> {
  /**
   * Every Available_Overlay, in year-then-id order, whether or not it placed without error.
   * The lake and coverage stage reads their traced files.
   */
  available: OldMapOverlay[]
}

/**
 * Classify every overlay by which input files exist, place each Available_Overlay from its
 * world file and original image size, measure its alignment error from the control-point file,
 * and build one Overlay_Result per overlay, sorted by year then id. Collects every issue
 * instead of stopping at the first.
 */
async function runOverlayStage(config: CityConfig, configFile: string, root: string): Promise<OverlayStage> {
  const cityId = config.id
  const issues: Issue[] = []
  const classifications: OverlayClassification[] = []
  const results: OverlayResult[] = []
  const available: OldMapOverlay[] = []

  for (const overlay of sortOverlays(config.oldMaps)) {
    const existing = await existingFiles(overlayInputFiles(overlay), root)
    const classification = classifyOverlay(overlay, existing, cityId)
    classifications.push(classification)
    issues.push(...classification.issues)

    if (classification.kind === 'pending') {
      // 2.2: written with available: false and every computed field null.
      results.push({ id: overlay.id, available: false, image: null, coordinates: null, alignmentRmsM: null })
    } else if (classification.kind === 'available') {
      available.push(overlay)
      const placement = await placeOverlay(overlay, config, root)
      issues.push(...placement.issues)
      if (placement.value !== null) {
        // 2.1: `image` is set by the web-image step (task 10).
        results.push({
          id: overlay.id,
          available: true,
          image: null,
          coordinates: placement.value.corners,
          // 6.3: nearest metre. The RMS is never negative, so Math.round cannot give -0.
          alignmentRmsM: Math.round(placement.value.alignmentRmsM),
        })
      }
    }
    // A partial overlay already carries its 2.3 error and gets no result.
  }

  issues.push(...requireAvailableOverlay(classifications, { cityId, file: configFile }))
  return { value: hasErrors(issues) ? null : results, issues, available }
}

// ---------------------------------------------------------------------------
// Lake and coverage stage (Requirements 3, 4, 7.1, 7.2).

interface TracedStage {
  lakes: CleanLake[] | null
  coverage: CleanCoverage[] | null
  issues: Issue[]
}

/**
 * Read, clean and combine the traced lakes and coverage of every Available_Overlay.
 *
 * - `available` is in overlay order (year then id), so coverage comes out in overlay order and
 *   then file order (7.1). Lakes are combined and sorted by `sourceYear` then `id` (3.11).
 * - Each overlay's coverage is cleaned first and passed to `cleanLakes` for the 4.6 check. When
 *   the coverage file failed to read, parse or clean, `null` is passed instead: its own errors
 *   already stop the build, and the lakes are still checked for every other rule.
 * - Every file is read and cleaned before anything stops, so one run reports every broken file.
 *
 * `lakes` and `coverage` are both null when this stage found any Validation_Error.
 */
async function runTracedStage(
  config: CityConfig,
  available: readonly OldMapOverlay[],
  root: string,
): Promise<TracedStage> {
  const cityId = config.id
  const issues: Issue[] = []
  const lakes: CleanLake[] = []
  const coverage: CleanCoverage[] = []

  for (const overlay of available) {
    const coverageJson = await readTracedFile(overlay.coverageFile, 'coverage file', cityId, root)
    issues.push(...coverageJson.issues)
    let ownCoverage: CleanCoverage[] | null = null
    if (coverageJson.value !== null) {
      const cleaned = cleanCoverage(coverageJson.value.json, overlay, cityId, config.bbox)
      issues.push(...cleaned.issues)
      ownCoverage = cleaned.value
      if (cleaned.value !== null) coverage.push(...cleaned.value)
    }

    const lakesJson = await readTracedFile(overlay.lakesFile, 'traced lake file', cityId, root)
    issues.push(...lakesJson.issues)
    if (lakesJson.value !== null) {
      const cleaned = cleanLakes(lakesJson.value.json, overlay, cityId, config.bbox, ownCoverage)
      issues.push(...cleaned.issues)
      if (cleaned.value !== null) lakes.push(...cleaned.value)
    }
  }

  if (hasErrors(issues)) return { lakes: null, coverage: null, issues }
  return { lakes: sortLakes(lakes), coverage, issues }
}

/**
 * Read and JSON-parse one Traced_Lake_File or Coverage_File. The parsed value is wrapped in
 * `{ json }` because a file holding `null` is valid JSON and must reach the cleaner, which
 * reports any shape problem. Read and parse failures are rule 4.1 errors (the file must be a
 * GeoJSON FeatureCollection) naming the repo-relative path.
 */
async function readTracedFile(
  path: string,
  what: string,
  cityId: string,
  root: string,
): Promise<Result<{ json: unknown }>> {
  const fail = (message: string): Result<{ json: unknown }> => ({
    value: null,
    issues: [error({ cityId, file: path, rule: '4.1', message })],
  })

  let text: string
  try {
    text = await readFile(join(root, path), 'utf8')
  } catch (e) {
    // The error code only (e.g. ENOENT): the message would quote the absolute path.
    return fail(`the ${what} could not be read (${errorCode(e)})`)
  }
  try {
    return { value: { json: JSON.parse(text) as unknown }, issues: [] }
  } catch (e) {
    return fail(`the ${what} is not valid JSON: ${errorMessage(e)}`)
  }
}

// ---------------------------------------------------------------------------
// Attribution stage (Requirements 12.2, 12.3).

/**
 * Read the Attribution_File and check that it credits every Available_Overlay id and the title
 * of each declared flood-point or drain source. A missing file (ENOENT) is passed to
 * `checkAttribution` as `null`, which reports the 12.3 error. Any other read failure is a 12.3
 * error naming the repo-relative path and the error code only, never an absolute path.
 */
async function runAttributionStage(
  config: CityConfig,
  available: readonly OldMapOverlay[],
  root: string,
): Promise<Issue[]> {
  let text: string | null
  try {
    text = await readFile(join(root, ATTRIBUTION_PATH), 'utf8')
  } catch (e) {
    if (errorCode(e) !== 'ENOENT') {
      return [
        error({
          cityId: config.id,
          file: ATTRIBUTION_PATH,
          rule: '12.3',
          message: `the attribution file ${ATTRIBUTION_PATH} could not be read (${errorCode(e)})`,
        }),
      ]
    }
    text = null
  }
  const sourceTitles = [config.floodPointSource, config.drainSource]
    .filter((s): s is NonNullable<typeof s> => s !== undefined)
    .map((s) => s.title)
  return checkAttribution(
    text,
    ATTRIBUTION_PATH,
    available.map((o) => o.id),
    sourceTitles,
    config.id,
  )
}

// ---------------------------------------------------------------------------
// Traced-data licence stage (ghost-map Requirements 9.5, 9.6).

/**
 * Read the Traced_Data_License_File and build the traced-data `sources` entry with
 * `tracedDataSource`. A missing file (ENOENT) is passed as `null`, which `tracedDataSource`
 * reports as a 9.6 error. Any other read failure is a 9.6 error naming the repo-relative path and
 * the error code only. With no traced lakes the value is null and, for a recognised licence, there
 * is no issue.
 */
async function runTracedLicenseStage(
  config: CityConfig,
  lakes: readonly CleanLake[],
  root: string,
): Promise<Result<StatsSource>> {
  const file = TRACED_DATA_LICENSE_PATH
  let text: string | null
  try {
    text = await readFile(join(root, file), 'utf8')
  } catch (e) {
    if (errorCode(e) !== 'ENOENT') {
      return {
        value: null,
        issues: [
          error({
            cityId: config.id,
            file,
            rule: '9.6',
            message: `the traced-data licence file ${file} could not be read (${errorCode(e)})`,
          }),
        ],
      }
    }
    text = null
  }
  const result = tracedDataSource(text, lakes, REPO_FILE_URL)
  return {
    value: result.value,
    issues: result.issue === null ? [] : [error({ cityId: config.id, ...result.issue })],
  }
}

// ---------------------------------------------------------------------------
// Statistics stage (Requirements 10, 12.7).

/**
 * Compute `stats.json` from the combined lakes, the flood points and drains, every
 * Available_Overlay (year then id, as the overlay stage returns them) and the config's declared
 * sources. A declared source is credited only when it contributed features (12.7).
 *
 * `computeStats` throws a RangeError for inconsistent input: flood points without a
 * `floodPointSource`, drains without a `drainSource` or its `year`, or a flood point that is not
 * a valid `[lng, lat]`. None of these can happen yet, because flood points and drains are always
 * empty until KML ingestion is built (task 12). The catch is there so that, once they are read
 * from KML, a bad state (for example a `drainSource` with no `year`) is reported as a
 * Validation_Error naming the city config instead of crashing the build. Any other exception is
 * a bug and is rethrown.
 */
function runStatsStage(
  config: CityConfig,
  configFile: string,
  available: readonly OldMapOverlay[],
  lakes: readonly CleanLake[],
  floodPoints: readonly FloodPoint[],
  drains: readonly Drain[],
  tracedData: StatsSource | undefined,
): Result<CityStats> {
  try {
    const stats = computeStats({
      lakes,
      floodPoints,
      drains,
      overlays: available,
      floodPointSource: config.floodPointSource,
      drainSource: config.drainSource,
      tracedData,
    })
    return { value: stats, issues: [] }
  } catch (e) {
    if (!(e instanceof RangeError)) throw e
    return {
      value: null,
      issues: [
        error({
          cityId: config.id,
          file: configFile,
          rule: '10.1',
          message: `stats.json could not be computed: ${e.message}`,
        }),
      ],
    }
  }
}

/**
 * Parse the world file and the control-point file, read the original image size, compute the
 * corners (5.1 to 5.7) and the alignment RMS (6.1, 6.2, 6.4), and add the over-150 m Warning
 * (6.5). All three inputs are read before anything stops, so one run reports every broken file.
 */
async function placeOverlay(
  overlay: OldMapOverlay,
  config: CityConfig,
  root: string,
): Promise<Result<OverlayPlacement>> {
  const cityId = config.id
  const transform = await readWorldFile(overlay.worldFile, cityId, root)
  const size = await readImageSize(overlay.imageFile, cityId, root)
  const points = await readControlPoints(overlay.controlPointFile, cityId, root)
  const issues = [...transform.issues, ...size.issues, ...points.issues]
  if (transform.value === null || size.value === null) return { value: null, issues }

  const { widthPx, heightPx } = size.value
  const corners = computeCorners(transform.value, widthPx, heightPx)
  issues.push(...cornersInBbox(corners, config.bbox, { cityId, file: overlay.worldFile }))
  if (points.value === null) return { value: null, issues }

  const rms = computeAlignmentRmsM(points.value, transform.value, widthPx, heightPx, {
    cityId,
    file: overlay.controlPointFile,
  })
  issues.push(...rms.issues)
  if (rms.value === null) return { value: null, issues }

  const tooFarOff = alignmentWarning(cityId, overlay.id, rms.value, overlay.controlPointFile)
  if (tooFarOff !== null) issues.push(tooFarOff)
  if (hasErrors(issues)) return { value: null, issues }
  return { value: { transform: transform.value, widthPx, heightPx, corners, alignmentRmsM: rms.value }, issues }
}

async function readWorldFile(worldFile: string, cityId: string, root: string): Promise<Result<WorldFileTransform>> {
  const ctx = { cityId, file: worldFile }
  let text: string
  try {
    text = await readFile(join(root, worldFile), 'utf8')
  } catch (e) {
    return {
      value: null,
      issues: [error({ ...ctx, rule: '5.1', message: `the world file could not be read (${errorCode(e)})` })],
    }
  }
  return parseWorldFile(text, ctx)
}

async function readControlPoints(
  controlPointFile: string,
  cityId: string,
  root: string,
): Promise<Result<ControlPoint[]>> {
  const ctx = { cityId, file: controlPointFile }
  let text: string
  try {
    text = await readFile(join(root, controlPointFile), 'utf8')
  } catch (e) {
    // The error code only (e.g. ENOENT): the message would quote the absolute path.
    return {
      value: null,
      issues: [error({ ...ctx, rule: '6.1', message: `the control-point file could not be read (${errorCode(e)})` })],
    }
  }
  return parseControlPoints(text, ctx)
}

/**
 * The original image size in pixels, read from the image header with sharp (5.2). This is the
 * stored size: EXIF orientation is not applied, matching QGIS, whose georeferencer reads the
 * image through GDAL without rotating it.
 */
async function readImageSize(
  imageFile: string,
  cityId: string,
  root: string,
): Promise<Result<{ widthPx: number; heightPx: number }>> {
  const fail = (message: string): Result<{ widthPx: number; heightPx: number }> => ({
    value: null,
    issues: [error({ cityId, file: imageFile, rule: '5.2', message })],
  })

  const absPath = join(root, imageFile)
  let width: unknown
  let height: unknown
  try {
    const metadata = await sharp(absPath).metadata()
    width = metadata.width
    height = metadata.height
  } catch (e) {
    // sharp's messages can quote the absolute path; swap it for the repo-relative one.
    const reason = errorMessage(e).split(absPath).join(imageFile)
    return fail(`the image width and height could not be read from the image header (${reason})`)
  }

  if (!isPixelCount(width) || !isPixelCount(height)) {
    return fail(
      `the image header gave no usable width and height (got ${String(width)} × ${String(height)}); ` +
        'the old-map corners need the original image size in whole pixels',
    )
  }
  return { value: { widthPx: width, heightPx: height }, issues: [] }
}

/**
 * The subset of `paths` (repo-relative, exactly as written in the city config) that exist as
 * regular files under `root`. A path that cannot be checked counts as missing.
 */
async function existingFiles(paths: readonly string[], root: string): Promise<Set<string>> {
  const checked = await Promise.all(paths.map(async (path) => ((await isFile(join(root, path))) ? path : null)))
  return new Set(checked.filter((path): path is string => path !== null))
}

async function isFile(absPath: string): Promise<boolean> {
  try {
    return (await stat(absPath)).isFile()
  } catch {
    return false
  }
}

function isPixelCount(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function errorCode(e: unknown): string {
  const code: unknown = typeof e === 'object' && e !== null && 'code' in e ? e.code : undefined
  return typeof code === 'string' ? code : errorMessage(e)
}

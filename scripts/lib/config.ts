// City config loading and validation. Pure: no fs, no process access.
// The caller reads `src/cities/` and the config JSON and passes them in.
// Positions are [lng, lat]; bbox is [west, south, east, north].

import { error, hasErrors, type Issue, type IssueContext, type Result, warning } from './result.ts'
import type { BBox, CityConfig, OldMapOverlay, SourceSpec } from './types.ts'
import type { Corners } from './worldfile.ts'

/** The city template file. It holds placeholder values and is never built (Requirement 1.3, 1.7). */
export const TEMPLATE_FILE_NAME = '_template.json'

const JSON_EXT = '.json'

/** The only fields an Old_Map_Overlay may carry (Requirement 1.2). */
const OVERLAY_STRING_FIELDS = [
  'id',
  'title',
  'scale',
  'imageFile',
  'worldFile',
  'controlPointFile',
  'lakesFile',
  'coverageFile',
] as const
const OVERLAY_INPUT_FIELDS: ReadonlySet<string> = new Set([
  ...OVERLAY_STRING_FIELDS,
  'year',
  'source',
  'license',
])

/** Fields the pipeline computes into overlays.json. They must not appear in a city config. */
const OVERLAY_COMPUTED_FIELDS: ReadonlySet<string> = new Set([
  'available',
  'image',
  'coordinates',
  'alignmentRmsM',
])

/**
 * City ids from a listing of `src/cities/`, e.g. `["_template.json", "bangalore.json", "types.ts"]`
 * gives `["bangalore"]`. Only `.json` files count; the template is skipped. Sorted for a stable
 * build order.
 */
export function loadCityIds(fileNames: readonly string[]): string[] {
  return fileNames
    .map(baseName)
    .filter((n) => n.endsWith(JSON_EXT) && n !== TEMPLATE_FILE_NAME)
    .map((n) => n.slice(0, -JSON_EXT.length))
    .sort()
}

/**
 * Validate a parsed city config. `fileName` is the config's path or base name, e.g.
 * `src/cities/bangalore.json`; the expected id is the base name without `.json`.
 * Every problem is reported as an error Issue; `value` is null when any error exists.
 */
export function validateCityConfig(cfg: unknown, fileName: string): Result<CityConfig> {
  const expectedId = cityIdFromFileName(fileName)
  const issues: Issue[] = []
  const fail = (rule: string, message: string): void => {
    issues.push(error({ cityId: expectedId, file: fileName, rule, message }))
  }

  if (!isRecord(cfg)) {
    fail('1.1', 'the city config must be a JSON object')
    return { value: null, issues }
  }

  // id (1.1, 1.4)
  let id: string | null = null
  if (!isNonEmptyString(cfg.id)) {
    fail('1.1', 'field "id" must be a non-empty string')
  } else if (cfg.id !== expectedId) {
    fail('1.4', `id "${cfg.id}" differs from the file name; expected "${expectedId}"`)
  } else {
    id = cfg.id
  }

  // name (1.1)
  const name = isNonEmptyString(cfg.name) ? cfg.name : null
  if (name === null) fail('1.1', 'field "name" must be a non-empty string')

  // center (1.1)
  const center = readLngLat(cfg.center)
  if (center === null) fail('1.1', 'field "center" must be [lng, lat] with two finite numbers')

  // zoom (1.1)
  const zoom = isFiniteNumber(cfg.zoom) ? cfg.zoom : null
  if (zoom === null) fail('1.1', 'field "zoom" must be a finite number')

  // bbox (1.1, 1.6)
  const bbox = readBbox(cfg.bbox)
  let bboxOrdered = false
  if (bbox === null) {
    fail('1.1', 'field "bbox" must be [west, south, east, north] with four finite numbers')
  } else {
    const [west, south, east, north] = bbox
    if (west >= east) fail('1.6', `bbox west (${west}) must be less than east (${east})`)
    if (south >= north) fail('1.6', `bbox south (${south}) must be less than north (${north})`)
    bboxOrdered = west < east && south < north
  }
  const usableBbox = bbox !== null && bboxOrdered ? bbox : null

  // center inside bbox (1.5)
  if (center !== null && usableBbox !== null && !inBbox(center, usableBbox)) {
    fail('1.5', outsideBboxMessage('center', center, usableBbox))
  }

  // oldMaps (1.1, 1.2, 12.1)
  let oldMaps: OldMapOverlay[] | null = null
  if (!Array.isArray(cfg.oldMaps)) {
    fail('1.1', 'field "oldMaps" must be an array')
  } else {
    const parsed = cfg.oldMaps.map((o: unknown, i) => readOverlay(o, i, fail))
    // Overlay ids name lake ids and web-image files, so they must be unique (2.6).
    const seen = new Set<string>()
    for (const o of cfg.oldMaps as unknown[]) {
      if (!isRecord(o) || !isNonEmptyString(o.id)) continue
      if (seen.has(o.id)) fail('2.6', `two oldMaps entries share the id "${o.id}"; overlay ids must be unique`)
      seen.add(o.id)
    }
    oldMaps = parsed.every((o) => o !== null) ? parsed.filter((o) => o !== null) : null
  }

  // presets (1.1, 1.5)
  let presets: CityConfig['presets'] | null = null
  if (!Array.isArray(cfg.presets)) {
    fail('1.1', 'field "presets" must be an array')
  } else {
    const parsed = cfg.presets.map((p: unknown, i) => {
      const preset = readPreset(p, i, fail)
      if (preset !== null && usableBbox !== null && !inBbox(preset.lngLat, usableBbox)) {
        fail('1.5', outsideBboxMessage(`preset "${preset.name}" lngLat`, preset.lngLat, usableBbox))
      }
      return preset
    })
    presets = parsed.every((p) => p !== null) ? parsed.filter((p) => p !== null) : null
  }

  // dataPath (1.1)
  const dataPath = isNonEmptyString(cfg.dataPath) ? cfg.dataPath : null
  if (dataPath === null) fail('1.1', 'field "dataPath" must be a non-empty string')

  // Optional sources (1.1, 12.1)
  const floodPointSource =
    cfg.floodPointSource === undefined ? undefined : readSourceSpec(cfg.floodPointSource, 'floodPointSource', fail)
  const drainSource =
    cfg.drainSource === undefined ? undefined : readSourceSpec(cfg.drainSource, 'drainSource', fail)

  if (
    hasErrors(issues) ||
    id === null ||
    name === null ||
    center === null ||
    zoom === null ||
    bbox === null ||
    oldMaps === null ||
    presets === null ||
    dataPath === null ||
    floodPointSource === null ||
    drainSource === null
  ) {
    return { value: null, issues }
  }

  const value: CityConfig = { id, name, center, zoom, bbox, oldMaps, presets, dataPath }
  if (floodPointSource !== undefined) value.floodPointSource = floodPointSource
  if (drainSource !== undefined) value.drainSource = drainSource
  return { value, issues }
}

/**
 * Read `--city <id>` or `--city=<id>` from CLI arguments (e.g. `process.argv.slice(2)`).
 * When the argument is missing or names no known city, the error lists the known ids (13.3).
 */
export function parseCityArg(argv: readonly string[], knownIds: readonly string[]): Result<string> {
  let value: string | undefined
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--city') {
      const next = argv[i + 1]
      value = next !== undefined && !next.startsWith('--') ? next : ''
      break
    }
    if (arg.startsWith('--city=')) {
      value = arg.slice('--city='.length)
      break
    }
  }

  const known = [...knownIds].sort()
  const knownText =
    known.length > 0 ? `Known city ids: ${known.join(', ')}.` : 'No city configs were found in src/cities/.'

  if (value === undefined || value === '') {
    return {
      value: null,
      issues: [error({ cityId: '(none)', rule: '13.3', message: `Missing --city <id>. ${knownText}` })],
    }
  }
  if (!known.includes(value)) {
    return {
      value: null,
      issues: [error({ cityId: value, rule: '13.3', message: `No city config named "${value}". ${knownText}` })],
    }
  }
  return { value, issues: [] }
}

// ---------------------------------------------------------------------------
// Overlay classification (Requirement 2) and the corner bbox check (5.7).

/** The five input files an Old_Map_Overlay needs, in the order they are checked and listed. */
export const OVERLAY_FILE_FIELDS = [
  'imageFile',
  'worldFile',
  'controlPointFile',
  'lakesFile',
  'coverageFile',
] as const

export type OverlayFileField = (typeof OVERLAY_FILE_FIELDS)[number]

/**
 * The overlay's five input file paths, as written in the city config, in `OVERLAY_FILE_FIELDS`
 * order. The IO layer checks these for existence to build the `existing` set for `classifyOverlay`.
 */
export function overlayInputFiles(overlay: OldMapOverlay): string[] {
  return OVERLAY_FILE_FIELDS.map((field) => overlay[field])
}

/**
 * Overlays sorted by ascending `year`, then by `id` (Requirement 2.5). Ids compare by UTF-16
 * code unit, not by locale, so the order is the same on every machine. Returns a new array and
 * leaves the input untouched.
 */
export function sortOverlays<T extends Pick<OldMapOverlay, 'id' | 'year'>>(overlays: readonly T[]): T[] {
  return [...overlays].sort((x, y) => x.year - y.year || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
}

/**
 * How an Old_Map_Overlay's input files stand. Discriminated on `kind`:
 *
 * - `available`: all five input files exist (2.1). `issues` is empty. The pipeline goes on to
 *   compute corners, alignment RMS and lakes for it.
 * - `pending`: none of the five exist (2.2). `issues` holds one Warning naming the overlay; the
 *   overlay is written to overlays.json with `available: false` and null computed fields.
 * - `partial`: some but not all exist (2.3). `missing` lists the absent paths in
 *   `OVERLAY_FILE_FIELDS` order, and `issues` holds one Validation_Error listing them.
 *
 * Neither `pending` nor `partial` counts as available for `requireAvailableOverlay` (2.4).
 */
export type OverlayClassification =
  | { kind: 'available'; overlay: OldMapOverlay; issues: Issue[] }
  | { kind: 'pending'; overlay: OldMapOverlay; issues: Issue[] }
  | { kind: 'partial'; overlay: OldMapOverlay; missing: string[]; issues: Issue[] }

/**
 * Classify one overlay by which of its five input files exist (Requirements 2.1 to 2.3).
 *
 * `existing` holds the repo-relative paths that exist on disk. Paths are matched exactly as
 * written in the city config (no normalisation), so the IO layer should build the set from
 * `overlayInputFiles(overlay)`.
 */
export function classifyOverlay(
  overlay: OldMapOverlay,
  existing: ReadonlySet<string>,
  cityId: string,
): OverlayClassification {
  const missingFields = OVERLAY_FILE_FIELDS.filter((field) => !existing.has(overlay[field]))
  const label = `overlay "${overlay.id}" (${overlay.year})`

  if (missingFields.length === 0) {
    return { kind: 'available', overlay, issues: [] }
  }

  if (missingFields.length === OVERLAY_FILE_FIELDS.length) {
    return {
      kind: 'pending',
      overlay,
      issues: [
        warning({
          cityId,
          rule: '2.2',
          message:
            `${label} is pending: none of its five input files exist yet. It is written to overlays.json ` +
            'with available: false and stays off the time slider until all five files are added',
        }),
      ],
    }
  }

  const missing = missingFields.map((field) => overlay[field])
  const list = missingFields.map((field) => `${field} (${overlay[field]})`).join(', ')
  return {
    kind: 'partial',
    overlay,
    missing,
    issues: [
      error({
        cityId,
        rule: '2.3',
        message:
          `${label} has ${OVERLAY_FILE_FIELDS.length - missingFields.length} of its five input files; ` +
          `missing: ${list}. Add the missing files, or leave out all five to keep the overlay pending`,
      }),
    ],
  }
}

/**
 * One Validation_Error (rule 2.4) when no overlay is `available`, otherwise no issues.
 * Pass the classifications of every overlay in the city config; `ctx.file` is usually the
 * config path.
 */
export function requireAvailableOverlay(
  classifications: readonly OverlayClassification[],
  ctx: IssueContext,
): Issue[] {
  if (classifications.some((c) => c.kind === 'available')) return []

  const need = `at least one overlay needs all five input files (${OVERLAY_FILE_FIELDS.join(', ')})`
  const message =
    classifications.length === 0
      ? `the city config lists no old-map overlays; ${need}`
      : `no old-map overlay is available; ${need}. Found: ` +
        classifications.map((c) => `"${c.overlay.id}" (${c.kind})`).join(', ')
  return [error({ ...ctx, rule: '2.4', message })]
}

/** Corner names in `Corners` order. */
export const CORNER_LABELS = ['TL', 'TR', 'BR', 'BL'] as const

/**
 * One Validation_Error (rule 5.7) per corner of an old-map image that lies outside the city
 * `bbox`, naming the corner (TL, TR, BR or BL) and its [lng, lat]. Points on the bbox edge count
 * as inside. `ctx.file` is usually the overlay's world file. Returns no issues when all four
 * corners are inside.
 */
export function cornersInBbox(corners: Corners, bbox: BBox, ctx: IssueContext): Issue[] {
  const issues: Issue[] = []
  corners.forEach((corner, i) => {
    if (inBbox(corner, bbox)) return
    const [lng, lat] = corner
    // Values beyond ±180 / ±90 cannot be degrees, which points to a projected CRS (e.g. metres).
    const crsHint =
      Math.abs(lng) > 180 || Math.abs(lat) > 90
        ? '; these are not valid degrees, so the world file may be in a projected CRS instead of EPSG:4326'
        : '; check the world file and that it was made against this image at its original size'
    issues.push(
      error({
        ...ctx,
        rule: '5.7',
        message:
          `old-map corner ${CORNER_LABELS[i]} [${formatCoord(lng)}, ${formatCoord(lat)}] lies outside ` +
          `the city bbox [${bbox.join(', ')}]${crsHint}`,
      }),
    )
  })
  return issues
}

/** 7 dp, matching output rounding (4.7), without trailing zeros. Non-finite values print as-is. */
function formatCoord(n: number): string {
  return Number.isFinite(n) ? String(Number(n.toFixed(7))) : String(n)
}

// ---------------------------------------------------------------------------
// Declared flood-point and drain sources (Requirement 9).

/** The optional KML source fields, in the order their Warnings are reported. */
const SOURCE_OUTPUTS = [
  { field: 'floodPointSource', output: 'flood-points.geojson' },
  { field: 'drainSource', output: 'drains.geojson' },
] as const

/**
 * One Warning (rule 9.3) for each declared `floodPointSource` or `drainSource`, flood points
 * first. KML ingestion (Requirements 14 to 16) is not implemented yet, so the pipeline writes the
 * matching output as an empty FeatureCollection; the Warning says so. `file` is the declared KML
 * path and the message names the field and the source title. A config that declares neither
 * gets no issues.
 */
export function pendingSourceWarnings(cfg: Pick<CityConfig, 'id' | 'floodPointSource' | 'drainSource'>): Issue[] {
  const issues: Issue[] = []
  for (const { field, output } of SOURCE_OUTPUTS) {
    const source = cfg[field]
    if (source === undefined) continue
    issues.push(
      warning({
        cityId: cfg.id,
        file: source.file,
        rule: '9.3',
        message:
          `${field} "${source.title}" is declared, but KML ingestion is not built yet, so ` +
          `${output} is written as an empty FeatureCollection for now`,
      }),
    )
  }
  return issues
}

// ---------------------------------------------------------------------------
// Internal readers. Each returns the typed value, or null after reporting why.

type Fail = (rule: string, message: string) => void

function readOverlay(o: unknown, index: number, fail: Fail): OldMapOverlay | null {
  if (!isRecord(o)) {
    fail('1.2', `oldMaps[${index}] must be an object`)
    return null
  }
  const label = isNonEmptyString(o.id) ? `overlay "${o.id}"` : `oldMaps[${index}]`
  let ok = true

  for (const key of Object.keys(o)) {
    if (OVERLAY_COMPUTED_FIELDS.has(key)) {
      fail(
        '1.2',
        `${label} has the computed field "${key}"; computed fields belong in public/data/<city>/overlays.json, not the city config`,
      )
      ok = false
    } else if (!OVERLAY_INPUT_FIELDS.has(key)) {
      fail('1.2', `${label} has the unknown field "${key}"`)
      ok = false
    }
  }

  const str: Partial<Record<(typeof OVERLAY_STRING_FIELDS)[number], string>> = {}
  for (const key of OVERLAY_STRING_FIELDS) {
    const v = o[key]
    if (isNonEmptyString(v)) {
      str[key] = v
    } else {
      fail('1.2', `${label} field "${key}" must be a non-empty string`)
      ok = false
    }
  }
  const year = typeof o.year === 'number' && Number.isInteger(o.year) ? o.year : null
  if (year === null) {
    fail('1.2', `${label} field "year" must be an integer`)
    ok = false
  }
  const source = readCredit(o.source, `${label} field "source"`, fail, '1.2')
  const license = readCredit(o.license, `${label} field "license"`, fail, '1.2')

  const { id, title, scale, imageFile, worldFile, controlPointFile, lakesFile, coverageFile } = str
  if (
    !ok ||
    year === null ||
    source === null ||
    license === null ||
    id === undefined ||
    title === undefined ||
    scale === undefined ||
    imageFile === undefined ||
    worldFile === undefined ||
    controlPointFile === undefined ||
    lakesFile === undefined ||
    coverageFile === undefined
  ) {
    return null
  }
  // Rebuilt from checked values, so only input fields are kept.
  return { id, title, year, scale, source, license, imageFile, worldFile, controlPointFile, lakesFile, coverageFile }
}

function readPreset(p: unknown, index: number, fail: Fail): CityConfig['presets'][number] | null {
  if (!isRecord(p)) {
    fail('1.1', `presets[${index}] must be an object with "name" and "lngLat"`)
    return null
  }
  const name = isNonEmptyString(p.name) ? p.name : null
  if (name === null) fail('1.1', `presets[${index}] field "name" must be a non-empty string`)
  const lngLat = readLngLat(p.lngLat)
  if (lngLat === null) fail('1.1', `presets[${index}] field "lngLat" must be [lng, lat] with two finite numbers`)
  return name !== null && lngLat !== null ? { name, lngLat } : null
}

function readSourceSpec(s: unknown, field: string, fail: Fail): SourceSpec | null {
  if (!isRecord(s)) {
    fail('1.1', `field "${field}" must be an object with "file", "title", "source" and "license"`)
    return null
  }
  const file = isNonEmptyString(s.file) ? s.file : null
  if (file === null) fail('1.1', `${field} field "file" must be a non-empty string`)
  const title = isNonEmptyString(s.title) ? s.title : null
  if (title === null) fail('1.1', `${field} field "title" must be a non-empty string`)
  const source = readCredit(s.source, `${field} field "source"`, fail, '1.1')
  const license = readCredit(s.license, `${field} field "license"`, fail, '1.1')
  // Optional dataset year, credited in stats.json (12.7). Only an integer is accepted when given.
  const yearOk = s.year === undefined || (typeof s.year === 'number' && Number.isInteger(s.year))
  if (!yearOk) fail('1.1', `${field} field "year" must be an integer when given`)
  if (file === null || title === null || source === null || license === null || !yearOk) return null
  const spec: SourceSpec = { file, title, source, license }
  if (typeof s.year === 'number') spec.year = s.year
  return spec
}

/**
 * Read a `source` or `license` value: a missing, empty or blank value is reported under 12.1
 * (every layer must be credited), any other non-string under `typeRule`.
 */
function readCredit(v: unknown, label: string, fail: Fail, typeRule: string): string | null {
  if (v === undefined || v === null) {
    fail('12.1', `${label} is missing; every data layer needs a source URL and a license`)
    return null
  }
  if (typeof v !== 'string') {
    fail(typeRule, `${label} must be a string`)
    return null
  }
  if (v.trim() === '') {
    fail('12.1', `${label} is empty; every data layer needs a source URL and a license`)
    return null
  }
  return v
}

function outsideBboxMessage(label: string, p: [number, number], bbox: BBox): string {
  const swapHint = inBbox([p[1], p[0]], bbox) ? '; it may be written as [lat, lng] instead of [lng, lat]' : ''
  return `${label} [${p[0]}, ${p[1]}] lies outside bbox [${bbox.join(', ')}]${swapHint}`
}

/** Inclusive: a point on the bbox edge counts as inside. */
function inBbox(p: [number, number], bbox: BBox): boolean {
  const [west, south, east, north] = bbox
  return p[0] >= west && p[0] <= east && p[1] >= south && p[1] <= north
}

function readLngLat(v: unknown): [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2) return null
  const [lng, lat]: unknown[] = v
  return isFiniteNumber(lng) && isFiniteNumber(lat) ? [lng, lat] : null
}

function readBbox(v: unknown): BBox | null {
  if (!Array.isArray(v) || v.length !== 4) return null
  const [west, south, east, north]: unknown[] = v
  return isFiniteNumber(west) && isFiniteNumber(south) && isFiniteNumber(east) && isFiniteNumber(north)
    ? [west, south, east, north]
    : null
}

function cityIdFromFileName(fileName: string): string {
  const base = baseName(fileName)
  return base.endsWith(JSON_EXT) ? base.slice(0, -JSON_EXT.length) : base
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim() !== ''
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

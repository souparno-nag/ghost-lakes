// QGIS georeferencer control points (`.points`) and the alignment error they imply. Pure: no IO.
//
// A `.points` file is CSV. QGIS 3 writes a `#CRS: …` comment line, then the header
// `mapX,mapY,sourceX,sourceY,enable,dX,dY,residual`, then one row per control point.
// `dX`, `dY` and `residual` are in image pixels; `residual` is the length of (dX, dY).
// Only rows with `enable` equal to 1 were used to fit the transform (Requirement 6).

import { distance } from '@turf/turf'
import { error, type Issue, type IssueContext, type Result, warning } from './result.ts'
import type { ControlPoint, WorldFileTransform } from './types.ts'
import { pixelToLngLat } from './worldfile.ts'

/** Columns every `.points` file must have, matched by exact header name (6.1). */
export const CONTROL_POINT_COLUMNS = [
  'mapX',
  'mapY',
  'sourceX',
  'sourceY',
  'enable',
  'dX',
  'dY',
  'residual',
] as const satisfies readonly (keyof ControlPoint)[]

/** Fewest enabled control points that give a meaningful RMS (6.4). */
export const MIN_ENABLED_POINTS = 3

/** Alignment RMS above this many metres earns a Warning (6.5). */
export const ALIGNMENT_WARNING_THRESHOLD_M = 150

/**
 * A plain decimal number with an optional exponent, the same rule `parseWorldFile` uses.
 * Stricter than `Number()`, which would also accept `0x10`, `Infinity` and the empty string.
 */
const DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/

/** Longest raw value quoted back in an error message. */
const MAX_QUOTED = 40

/**
 * Parse a QGIS `.points` file into control points (Requirement 6.1). `ctx` names the city and
 * the control-point file path on every Issue.
 *
 * How lines are read: the text is split on `\n`, `\r\n` or `\r` and lines are numbered from 1
 * as an editor shows them. A leading byte-order mark is ignored. Lines whose first non-blank
 * character is `#` (the `#CRS:` line) and blank lines are skipped wherever they appear. The
 * first remaining line is the header; every line after it is one control point. Cells are
 * split on commas and trimmed. Columns are found by header name, so their order does not
 * matter and extra columns are ignored.
 *
 * Errors (rule 6.1, value is null), each naming the physical line:
 * - no header line, a header missing any of `CONTROL_POINT_COLUMNS`, or a required column
 *   named twice;
 * - a row with a different number of cells from the header;
 * - a required cell that is not a finite decimal number.
 *
 * A file with a valid header and no rows parses to an empty array; the "too few enabled
 * points" check belongs to `computeAlignmentRmsM` (6.4).
 */
export function parseControlPoints(text: string, ctx: IssueContext): Result<ControlPoint[]> {
  const issues: Issue[] = []
  const fail = (line: number, message: string): void => {
    issues.push(error({ ...ctx, line, rule: '6.1', message }))
  }

  const lines: { line: number; raw: string }[] = []
  text
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\r|\n/)
    .forEach((physical, index) => {
      const raw = physical.trim()
      if (raw !== '' && !raw.startsWith('#')) lines.push({ line: index + 1, raw })
    })

  if (lines.length === 0) {
    fail(1, `the control-point file has no header line; expected ${CONTROL_POINT_COLUMNS.join(',')}`)
    return { value: null, issues }
  }

  // Header (6.1): find each required column by name.
  const [header, ...rows] = lines
  const names = splitCells(header.raw)
  const columnIndex = new Map<keyof ControlPoint, number>()
  const missing: string[] = []
  const repeated: string[] = []
  for (const column of CONTROL_POINT_COLUMNS) {
    const first = names.indexOf(column)
    if (first === -1) missing.push(column)
    else if (names.indexOf(column, first + 1) !== -1) repeated.push(column)
    else columnIndex.set(column, first)
  }
  if (missing.length > 0) {
    fail(
      header.line,
      `the header is missing column${missing.length === 1 ? '' : 's'} ${missing.join(', ')}; ` +
        `expected ${CONTROL_POINT_COLUMNS.join(',')} and found "${quote(header.raw)}"`,
    )
  }
  if (repeated.length > 0) {
    fail(header.line, `the header names column${repeated.length === 1 ? '' : 's'} ${repeated.join(', ')} more than once`)
  }
  if (issues.length > 0) return { value: null, issues }

  // Rows (6.1): every required cell must be a finite decimal number.
  const points: ControlPoint[] = []
  for (const { line, raw } of rows) {
    const cells = splitCells(raw)
    if (cells.length !== names.length) {
      fail(line, `the row has ${cells.length} cell${cells.length === 1 ? '' : 's'}; the header has ${names.length}`)
      continue
    }
    const point: Partial<ControlPoint> = {}
    let rowOk = true
    for (const column of CONTROL_POINT_COLUMNS) {
      // Every required column was found in the header check above.
      const cell = cells[columnIndex.get(column) as number]
      const n = DECIMAL.test(cell) ? Number(cell) : Number.NaN
      if (!Number.isFinite(n)) {
        fail(line, `${column} is "${quote(cell)}", which is not a finite number`)
        rowOk = false
      } else {
        point[column] = n
      }
    }
    if (rowOk) points.push(point as ControlPoint)
  }

  if (issues.length > 0) return { value: null, issues }
  return { value: points, issues }
}

/**
 * Alignment error of an old map in metres (Requirement 6.2): the root-mean-square of the
 * `residual` column over rows with `enable === 1`, converted from pixels to metres with the
 * world-file pixel size at the image centre. The value is unrounded; the caller rounds it to
 * the nearest metre for `alignmentRmsM` (6.3).
 *
 * Pixel size: at the image centre (cx, cy), with o = pixelToLngLat(t, cx, cy),
 *   sx = turf.distance(o, pixelToLngLat(t, cx + 1, cy))   metres per pixel along a row
 *   sy = turf.distance(o, pixelToLngLat(t, cx, cy + 1))   metres per pixel down a column
 * and the pixel RMS is scaled by (sx + sy) / 2. turf.distance measures on a sphere, which can
 * differ from the WGS 84 ellipsoid by up to about 0.5 %; that is small next to the RMS itself.
 *
 * Image-centre convention: (cx, cy) = (W/2 − 0.5, H/2 − 0.5). Pixel centres sit at whole
 * numbers and the image spans −0.5 … W−0.5 by −0.5 … H−0.5 (the same convention as
 * `computeCorners`), so this is the geometric centre. Using (W/2, H/2) instead moves the sample
 * point by half a pixel, which changes the 1914 result by far less than a millimetre.
 *
 * `widthPx` and `heightPx` are the ORIGINAL image size the world file was made against.
 *
 * Errors (value is null):
 * - rule 6.4: fewer than `MIN_ENABLED_POINTS` rows have `enable === 1`.
 *
 * Throws a RangeError unless both dimensions are integers of at least 1 px.
 */
export function computeAlignmentRmsM(
  points: readonly ControlPoint[],
  t: WorldFileTransform,
  widthPx: number,
  heightPx: number,
  ctx: IssueContext,
): Result<number> {
  if (!isPixelCount(widthPx) || !isPixelCount(heightPx)) {
    throw new RangeError(
      `computeAlignmentRmsM: image size must be whole pixels of at least 1, got ${widthPx} × ${heightPx}`,
    )
  }

  const enabled = points.filter((p) => p.enable === 1)
  if (enabled.length < MIN_ENABLED_POINTS) {
    return {
      value: null,
      issues: [
        error({
          ...ctx,
          rule: '6.4',
          message:
            `the control-point file has ${enabled.length} enabled row${enabled.length === 1 ? '' : 's'} ` +
            `(enable = 1) out of ${points.length}; at least ${MIN_ENABLED_POINTS} are needed to measure ` +
            'the alignment error',
        }),
      ],
    }
  }

  const rmsPx = Math.sqrt(enabled.reduce((sum, p) => sum + p.residual * p.residual, 0) / enabled.length)
  return { value: rmsPx * metresPerPixelAtCentre(t, widthPx, heightPx), issues: [] }
}

/**
 * A Warning (rule 6.5) naming the overlay and its alignment error when `rmsM` (unrounded)
 * exceeds `ALIGNMENT_WARNING_THRESHOLD_M`, otherwise null. The message rounds the RMS to the
 * nearest metre and prefixes it with "about". `file` is usually the control-point file.
 *
 * Throws a RangeError when `rmsM` is negative or not finite.
 */
export function alignmentWarning(cityId: string, overlayId: string, rmsM: number, file?: string): Issue | null {
  if (!Number.isFinite(rmsM) || rmsM < 0) {
    throw new RangeError(`alignmentWarning: rmsM must be a finite number of metres ≥ 0, got ${rmsM}`)
  }
  if (rmsM <= ALIGNMENT_WARNING_THRESHOLD_M) return null
  const message =
    `overlay "${overlayId}" has an alignment error of about ${Math.round(rmsM)} m (RMS over enabled control ` +
    `points), above the ${ALIGNMENT_WARNING_THRESHOLD_M} m warning threshold. The build continues; consider ` +
    're-georeferencing the map in QGIS with more or better-spread control points'
  return warning(
    file === undefined ? { cityId, rule: '6.5', message } : { cityId, file, rule: '6.5', message },
  )
}

/** Mean ground size of one pixel at the image centre, in metres: (sx + sy) / 2. */
function metresPerPixelAtCentre(t: WorldFileTransform, widthPx: number, heightPx: number): number {
  const cx = widthPx / 2 - 0.5
  const cy = heightPx / 2 - 0.5
  const o = pixelToLngLat(t, cx, cy)
  const sx = distance(o, pixelToLngLat(t, cx + 1, cy), { units: 'meters' })
  const sy = distance(o, pixelToLngLat(t, cx, cy + 1), { units: 'meters' })
  return (sx + sy) / 2
}

function splitCells(raw: string): string[] {
  return raw.split(',').map((cell) => cell.trim())
}

function isPixelCount(n: number): boolean {
  return Number.isInteger(n) && n >= 1
}

function quote(raw: string): string {
  return raw.length > MAX_QUOTED ? `${raw.slice(0, MAX_QUOTED)}…` : raw
}

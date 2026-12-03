// World-file parsing and pixel <-> [lng, lat] maths for old-map overlays. Pure: no IO.
//
// A QGIS world file (.wld or .jgw) holds six numbers, one per line, in the order
// A, D, B, E, C, F. For pixel column `col` and row `row` of the image it was made against:
//
//   lng = A·col + B·row + C
//   lat = D·col + E·row + F
//
// (C, F) is the centre of the top-left pixel, so the outer corners of a W × H px image sit at
// pixel positions (−0.5, −0.5), (W−0.5, −0.5), (W−0.5, H−0.5), (−0.5, H−0.5)
// (Requirement 5, geo-conventions.md). Positions are [lng, lat] in EPSG:4326.

import { error, type Issue, type IssueContext, type Result } from './result.ts'
import type { WorldFileTransform } from './types.ts'

/** A position in GeoJSON order. */
export type LngLat = [lng: number, lat: number]

/** Image corners in the order MapLibre's `image` source expects: TL, TR, BR, BL. */
export type Corners = [tl: LngLat, tr: LngLat, br: LngLat, bl: LngLat]

/** Term names in file order: line 1 is A, line 2 is D, and so on. */
const TERM_LABELS = ['A', 'D', 'B', 'E', 'C', 'F'] as const
const TERM_COUNT = TERM_LABELS.length

/**
 * A plain decimal number with an optional exponent, e.g. `-0.0000243`, `3.77962e-06`, `77.5`.
 * Stricter than `Number()`, which would also accept `0x10`, `Infinity` and the empty string.
 */
const DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/

/** Longest raw value quoted back in an error message. */
const MAX_QUOTED = 40

/**
 * Parse a world file into its six terms (Requirement 5.1). `ctx` names the city and the
 * world-file path on every Issue.
 *
 * How lines are counted: the text is split on `\n`, `\r\n` or `\r`, and lines are numbered
 * from 1 as an editor shows them. A leading byte-order mark is ignored. Whitespace around a
 * value is ignored, and blank (whitespace-only) lines are skipped wherever they appear, so a
 * trailing newline or trailing blank lines are fine (GDAL reads world files the same way).
 * The six numeric lines are the non-blank lines, taken in order; every Issue's `line` is the
 * physical line number in the file.
 *
 * Errors (value is null):
 * - rule 5.5: fewer or more than six numeric lines, or a value that is not a finite decimal
 *   number. `line` is the offending line; for a short file it is the line where the first
 *   missing value was expected.
 * - rule 5.6: the determinant A·E − B·D is 0, so the transform is degenerate.
 */
export function parseWorldFile(text: string, ctx: IssueContext): Result<WorldFileTransform> {
  const issues: Issue[] = []
  const fail = (rule: string, message: string, line?: number): void => {
    issues.push(error(line === undefined ? { ...ctx, rule, message } : { ...ctx, line, rule, message }))
  }

  const numericLines: { line: number; raw: string }[] = []
  text
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\r|\n/)
    .forEach((physical, index) => {
      const raw = physical.trim()
      if (raw !== '') numericLines.push({ line: index + 1, raw })
    })

  // Line count (5.5).
  const count = numericLines.length
  if (count === 0) {
    fail('5.5', `the world file has no values; expected six numeric lines (${TERM_LABELS.join(', ')})`, 1)
  } else if (count < TERM_COUNT) {
    const missing = TERM_LABELS.slice(count)
    const nextLine = numericLines[count - 1].line + 1
    fail(
      '5.5',
      `the world file ends after ${count} numeric line${count === 1 ? '' : 's'}; ` +
        `expected six (${TERM_LABELS.join(', ')}), so ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} missing`,
      nextLine,
    )
  } else if (count > TERM_COUNT) {
    fail(
      '5.5',
      `the world file has ${count} numeric lines; expected exactly six (${TERM_LABELS.join(', ')}), ` +
        'and this is the first extra one',
      numericLines[TERM_COUNT].line,
    )
  }

  // Each of the first six values must be a finite decimal number (5.5).
  const values: number[] = []
  numericLines.slice(0, TERM_COUNT).forEach(({ line, raw }, i) => {
    const n = DECIMAL.test(raw) ? Number(raw) : Number.NaN
    if (!Number.isFinite(n)) {
      fail('5.5', `value ${TERM_LABELS[i]} is "${quote(raw)}", which is not a finite number`, line)
    }
    values.push(n)
  })

  if (issues.length > 0) return { value: null, issues }

  const [a, d, b, e, c, f] = values
  const transform: WorldFileTransform = { a, d, b, e, c, f }

  // Degenerate transform (5.6): the pixel axes collapse onto one line, so no inverse exists.
  if (determinant(transform) === 0) {
    fail(
      '5.6',
      'the world-file transform is degenerate (A·E − B·D = 0), so the image cannot be placed on the map',
    )
    return { value: null, issues }
  }

  return { value: transform, issues }
}

/** A·E − B·D. Zero means the transform is degenerate and has no inverse (5.6). */
export function determinant(t: WorldFileTransform): number {
  return t.a * t.e - t.b * t.d
}

/** Forward transform: pixel (col, row) to [lng, lat]. Pixel centres sit at whole numbers. */
export function pixelToLngLat(t: WorldFileTransform, col: number, row: number): LngLat {
  return [t.a * col + t.b * row + t.c, t.d * col + t.e * row + t.f]
}

/**
 * Inverse transform: [lng, lat] to pixel (col, row), by solving the 2 × 2 linear system
 *
 *   col = ( E·(lng − C) − B·(lat − F)) / det
 *   row = (−D·(lng − C) + A·(lat − F)) / det,   det = A·E − B·D.
 *
 * Throws a RangeError for a degenerate transform; `parseWorldFile` never returns one.
 */
export function lngLatToPixel(t: WorldFileTransform, lng: number, lat: number): [col: number, row: number] {
  const det = determinant(t)
  if (det === 0) throw new RangeError('lngLatToPixel: the transform is degenerate (A·E − B·D = 0)')
  const dx = lng - t.c
  const dy = lat - t.f
  return [(t.e * dx - t.b * dy) / det, (-t.d * dx + t.a * dy) / det]
}

/**
 * The image's outer corners in TL, TR, BR, BL order, each [lng, lat] (Requirement 5.3).
 * `widthPx` and `heightPx` are the ORIGINAL image size the world file was made against, never
 * the resized web copy (5.4). Values are unrounded; output rounding to 7 dp happens at
 * serialisation (4.7).
 *
 * Throws a RangeError unless both dimensions are integers of at least 1 px.
 */
export function computeCorners(t: WorldFileTransform, widthPx: number, heightPx: number): Corners {
  if (!isPixelCount(widthPx) || !isPixelCount(heightPx)) {
    throw new RangeError(`computeCorners: image size must be whole pixels of at least 1, got ${widthPx} × ${heightPx}`)
  }
  const left = -0.5
  const top = -0.5
  const right = widthPx - 0.5
  const bottom = heightPx - 0.5
  return [
    pixelToLngLat(t, left, top),
    pixelToLngLat(t, right, top),
    pixelToLngLat(t, right, bottom),
    pixelToLngLat(t, left, bottom),
  ]
}

function isPixelCount(n: number): boolean {
  return Number.isInteger(n) && n >= 1
}

function quote(raw: string): string {
  return raw.length > MAX_QUOTED ? `${raw.slice(0, MAX_QUOTED)}…` : raw
}

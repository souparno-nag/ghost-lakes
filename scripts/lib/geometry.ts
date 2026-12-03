// Geometry validation and normalisation for traced lakes and coverage areas. Pure: no IO.
// Positions are [lng, lat] in EPSG:4326 degrees. Every geometric test uses turf.js
// (kinks, booleanIntersects, rewind); this module only compares and rounds numbers.

import { booleanIntersects, kinks, rewind } from '@turf/turf'
import type { Feature, Geometry, MultiPolygon, Polygon, Position } from 'geojson'
import { error, type Issue, type IssueContext } from './result.ts'
import type { BBox } from './types.ts'

/** Decimal places kept in every output coordinate (Requirement 4.7). */
export const COORD_DECIMALS = 7

/** Fewest positions in a linear ring: three corners plus the closing position (4.2, RFC 7946). */
export const MIN_RING_POSITIONS = 4

/** A lake or coverage shape, as a Feature or a bare geometry. */
export type PolygonalInput = Feature<Polygon | MultiPolygon> | Polygon | MultiPolygon

/** Most crossing points quoted in one 4.3 message. */
const MAX_LISTED_POINTS = 3

/** Longest raw value quoted back in an error message. */
const MAX_QUOTED = 60

/**
 * Check one lake or coverage feature's geometry (Requirement 4.1 to 4.5) and return every
 * problem found as an error Issue. An empty array means the geometry is usable.
 *
 * `ctx` names the city and the input file. When `feature.properties.fid` is an integer it is
 * set as `Issue.fid`; otherwise the message names the feature by its 1-based position in the
 * file, taken from `featureIndex` (0-based) when given. Checking that `fid` exists and is
 * unique is `cleanLakes`' job (3.6), not this function's.
 *
 * Checks, each reported at most once per ring or once per feature so a broken shape does not
 * flood the output:
 * - 4.1: the geometry exists and is a Polygon or MultiPolygon. Nothing else is checked otherwise.
 * - 4.2: the Polygon (or each MultiPolygon part) has at least one ring; each ring is an array
 *   with at least `MIN_RING_POSITIONS` positions; its first and last positions have the same
 *   lng and lat. One error per failing ring.
 * - 4.4: every position is an array of at least two finite numbers with lng in −180..180 and
 *   lat in −90..90. One error per feature giving the count and the first bad position.
 * - 4.5: every valid position lies inside `bbox` (edges count as inside). One error per feature
 *   giving the count, the first outside position and a note on a possible [lat, lng] swap.
 * - 4.3: the outline does not cross or touch itself, as found by `turf.kinks` on the whole
 *   geometry (so a hole crossing its exterior ring, or two MultiPolygon parts crossing, also
 *   count). Runs only when 4.2 and 4.4 found nothing, because kinks assumes well-formed rings.
 *   Repeated consecutive positions are dropped from the copy given to kinks, since kinks
 *   reports a false crossing at a repeated vertex; the feature itself is not changed.
 *
 * Extra values after [lng, lat] (an altitude) must be finite too but are otherwise ignored.
 */
export function validateGeometry(
  feature: Feature<Geometry | null>,
  bbox: BBox,
  ctx: IssueContext,
  featureIndex?: number,
): Issue[] {
  const fid = readFid(feature)
  const prefix = fid !== undefined ? '' : `${describeFeatureWithoutFid(featureIndex)}: `
  const issues: Issue[] = []
  const fail = (rule: string, message: string): void => {
    const text = prefix + message
    issues.push(error(fid === undefined ? { ...ctx, rule, message: text } : { ...ctx, fid, rule, message: text }))
  }

  // 4.1: Polygon or MultiPolygon only.
  const geometry: unknown = isRecord(feature) ? feature.geometry : undefined
  if (!isRecord(geometry)) {
    fail('4.1', 'the feature has no geometry; lakes and coverage areas must be Polygon or MultiPolygon')
    return issues
  }
  const type = geometry.type
  if (type !== 'Polygon' && type !== 'MultiPolygon') {
    fail(
      '4.1',
      `the geometry type is ${quote(JSON.stringify(type) ?? String(type))}; ` +
        'lakes and coverage areas must be Polygon or MultiPolygon',
    )
    return issues
  }

  // 4.2: collect the rings of every part.
  // Plain loops below (not forEach) so TypeScript sees every assignment to these lets.
  let structural = false
  const coordinates: unknown = geometry.coordinates
  const ringSets: { part: number | null; rings: unknown[] }[] = []
  if (type === 'Polygon') {
    if (!Array.isArray(coordinates) || coordinates.length === 0) {
      fail('4.2', 'the Polygon has no rings; it needs an exterior ring of at least 4 positions')
      return issues
    }
    ringSets.push({ part: null, rings: coordinates })
  } else {
    if (!Array.isArray(coordinates) || coordinates.length === 0) {
      fail('4.2', 'the MultiPolygon has no polygons; it needs at least one exterior ring of at least 4 positions')
      return issues
    }
    for (const [p, part] of (coordinates as unknown[]).entries()) {
      if (!Array.isArray(part) || part.length === 0) {
        fail('4.2', `part ${p + 1} of the MultiPolygon has no rings; it needs an exterior ring of at least 4 positions`)
        structural = true
      } else {
        ringSets.push({ part: p, rings: part })
      }
    }
  }

  // Walk every position once: 4.2 per ring, 4.4 and 4.5 tallied per feature.
  let invalidCount = 0
  let firstInvalid: { where: string; raw: unknown } | null = null
  let beyondDegrees = false
  let validCount = 0
  let outsideCount = 0
  let swappedInsideCount = 0
  let firstOutside: { where: string; position: Position } | null = null
  const kinkParts: Position[][][] = []

  for (const { part, rings } of ringSets) {
    const kinkRings: Position[][] = []
    for (const [r, ring] of rings.entries()) {
      const label = ringLabel(part, r)
      if (!Array.isArray(ring)) {
        fail('4.2', `the ${label} is not a list of positions`)
        structural = true
        continue
      }

      const read: (Position | null)[] = []
      for (const [j, raw] of (ring as unknown[]).entries()) {
        const position = readPosition(raw)
        if (position.kind !== 'ok') {
          invalidCount++
          if (position.kind === 'range') beyondDegrees = true
          firstInvalid ??= { where: `position ${j + 1} of the ${label}`, raw }
          read.push(null)
          continue
        }
        validCount++
        if (!inBbox(position.value, bbox)) {
          outsideCount++
          if (inBbox([position.value[1], position.value[0]], bbox)) swappedInsideCount++
          firstOutside ??= { where: `position ${j + 1} of the ${label}`, position: position.value }
        }
        read.push(position.value)
      }

      // One 4.2 error per ring, naming every problem the ring has.
      const ringProblems: string[] = []
      if (ring.length < MIN_RING_POSITIONS) {
        ringProblems.push(
          `has ${ring.length} position${ring.length === 1 ? '' : 's'}; a ring needs at least ` +
            `${MIN_RING_POSITIONS} (3 corners plus a closing position equal to the first)`,
        )
      }
      const first = read[0]
      const last = read[read.length - 1]
      if (ring.length >= 2 && first != null && last != null && (first[0] !== last[0] || first[1] !== last[1])) {
        ringProblems.push(
          `is not closed: the first position ${formatPosition(first)} differs from the last ` +
            `${formatPosition(last)}`,
        )
      }
      if (ringProblems.length > 0) {
        fail('4.2', `the ${label} ${ringProblems.join(', and it ')}`)
        structural = true
      }
      kinkRings.push(dropRepeatedPositions(read.filter((p) => p !== null)))
    }
    kinkParts.push(kinkRings)
  }

  // 4.4: finite, in-range degrees.
  if (invalidCount > 0 && firstInvalid !== null) {
    const { where, raw } = firstInvalid
    const hint = beyondDegrees
      ? '; values beyond ±180 or ±90 are not degrees, so the layer may have been exported in a projected ' +
        'CRS instead of EPSG:4326'
      : ''
    fail(
      '4.4',
      `${invalidCount} position${invalidCount === 1 ? ' is' : 's are'} not valid [lng, lat] degrees ` +
        `(finite numbers, longitude −180 to 180, latitude −90 to 90); the first is ${where}: ` +
        `${quote(JSON.stringify(raw) ?? String(raw))}${hint}`,
    )
    structural = true
  }

  // 4.5: inside the city bbox, with a [lat, lng] swap note.
  if (outsideCount > 0 && firstOutside !== null) {
    const { where, position } = firstOutside
    let note: string
    if (swappedInsideCount === outsideCount) {
      note =
        `${outsideCount === 1 ? 'It falls' : 'All of them fall'} inside the bbox when read as [lat, lng], ` +
        'so the coordinates are probably swapped; GeoJSON order is [lng, lat]'
    } else if (swappedInsideCount > 0) {
      note =
        `${swappedInsideCount} of them fall inside the bbox when read as [lat, lng], so some coordinates ` +
        'may be swapped; GeoJSON order is [lng, lat]'
    } else {
      note =
        'Possible causes: a [lat, lng] swap (GeoJSON order is [lng, lat]), a layer exported in a CRS ' +
        'other than EPSG:4326, or a shape drawn outside the city'
    }
    fail(
      '4.5',
      `${outsideCount} of ${validCount} position${validCount === 1 ? '' : 's'} ` +
        `${outsideCount === 1 ? 'lies' : 'lie'} outside the city bbox [${bbox.join(', ')}]; ` +
        `the first is ${formatPosition(position)} (${where}). ${note}`,
    )
  }

  // 4.3: self-intersection, only on structurally sound rings.
  if (!structural) {
    const shape: Polygon | MultiPolygon =
      type === 'Polygon'
        ? { type: 'Polygon', coordinates: kinkParts[0] }
        : { type: 'MultiPolygon', coordinates: kinkParts }
    const crossings = distinctPoints(kinks(shape).features.map((f) => f.geometry.coordinates))
    if (crossings.length > 0) {
      const listed = crossings.slice(0, MAX_LISTED_POINTS).map(formatPosition).join(', ')
      const more = crossings.length > MAX_LISTED_POINTS ? ', …' : ''
      fail(
        '4.3',
        `the outline crosses or touches itself at ${crossings.length} point${crossings.length === 1 ? '' : 's'} ` +
          `(${listed}${more}); a valid polygon outline does not cross itself. QGIS's "Check validity" ` +
          'tool shows where to fix it',
      )
    }
  }

  return issues
}

/**
 * True when the lake touches or overlaps at least one coverage polygon, tested with
 * `turf.booleanIntersects` (Requirement 4.6). False means the lake lies entirely outside every
 * coverage polygon, which `cleanLakes` reports as an error. An empty `coverage` gives false.
 * Pass only the coverage polygons of the lake's own Old_Map_Overlay.
 */
export function lakeWithinCoverage(lake: PolygonalInput, coverage: readonly PolygonalInput[]): boolean {
  return coverage.some((area) => booleanIntersects(lake, area))
}

/**
 * A new geometry with every position rounded to `COORD_DECIMALS` (7) decimal places
 * (Requirement 4.7). Works for every geometry type, including GeometryCollection.
 *
 * - Positions keep only [lng, lat]; an altitude, if present, is dropped.
 * - The result holds only `type` and `coordinates` (or `geometries`); a `bbox` member is dropped
 *   because it would no longer match the rounded positions.
 * - Rounding uses `Number(x.toFixed(7))`, which is exact and the same on every machine, and
 *   turns `-0` into `0`, so serialised output never shows `-0`.
 * - The input is not changed.
 *
 * Throws a RangeError for a non-finite coordinate or a position with fewer than two values; call
 * it only on geometry that passed `validateGeometry`.
 */
export function roundCoords<T extends Geometry>(geom: T): T {
  // Each branch rebuilds the same geometry type it was given, so the cast is safe.
  return roundGeometry(geom) as T
}

/**
 * A new Polygon or MultiPolygon with rings oriented per RFC 7946 §3.1.6: exterior rings
 * counter-clockwise, holes clockwise (Requirement 4.8). Uses `turf.rewind` with
 * `reverse: false` (turf's default, which gives exactly this winding) and `mutate: false`, so
 * the input is cloned and left unchanged. Winding is measured in the [lng, lat] plane.
 *
 * Call it after `roundCoords`, as `orientRings(roundCoords(geom))`, so the winding is decided
 * on the coordinates that are written out.
 *
 * Throws a TypeError for any other geometry type, because turf.rewind would also reverse
 * LineStrings, which must keep their drawn direction.
 */
export function orientRings<T extends Polygon | MultiPolygon>(geom: T): T {
  if (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon') {
    throw new TypeError(`orientRings: expected a Polygon or MultiPolygon, got ${String((geom as Geometry).type)}`)
  }
  // rewind returns the same geometry type it was given (a cloned Polygon or MultiPolygon).
  return rewind(geom, { reverse: false, mutate: false }) as T
}

// ---------------------------------------------------------------------------
// Internals.

type ReadPosition = { kind: 'ok'; value: Position } | { kind: 'shape' | 'nonfinite' | 'range' }

/** Classify one raw position for 4.4. A valid position comes back as a 2-D [lng, lat] copy. */
function readPosition(raw: unknown): ReadPosition {
  if (!Array.isArray(raw) || raw.length < 2) return { kind: 'shape' }
  if (!raw.every((v: unknown) => typeof v === 'number' && Number.isFinite(v))) return { kind: 'nonfinite' }
  const [lng, lat] = raw as number[]
  if (lng < -180 || lng > 180 || lat < -90 || lat > 90) return { kind: 'range' }
  return { kind: 'ok', value: [lng, lat] }
}

/** Drop positions equal to the one before them; turf.kinks reports a false crossing at a repeat. */
function dropRepeatedPositions(ring: Position[]): Position[] {
  return ring.filter((p, i) => i === 0 || p[0] !== ring[i - 1][0] || p[1] !== ring[i - 1][1])
}

/** kinks can report one crossing more than once; keep the first of each 7 dp location. */
function distinctPoints(points: Position[]): Position[] {
  const seen = new Set<string>()
  return points.filter((p) => {
    const key = formatPosition(p)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function roundGeometry(g: Geometry): Geometry {
  switch (g.type) {
    case 'Point':
      return { type: 'Point', coordinates: roundPosition(g.coordinates) }
    case 'MultiPoint':
      return { type: 'MultiPoint', coordinates: g.coordinates.map(roundPosition) }
    case 'LineString':
      return { type: 'LineString', coordinates: g.coordinates.map(roundPosition) }
    case 'MultiLineString':
      return { type: 'MultiLineString', coordinates: g.coordinates.map((line) => line.map(roundPosition)) }
    case 'Polygon':
      return { type: 'Polygon', coordinates: g.coordinates.map((ring) => ring.map(roundPosition)) }
    case 'MultiPolygon':
      return {
        type: 'MultiPolygon',
        coordinates: g.coordinates.map((poly) => poly.map((ring) => ring.map(roundPosition))),
      }
    case 'GeometryCollection':
      return { type: 'GeometryCollection', geometries: g.geometries.map(roundGeometry) }
  }
}

function roundPosition(p: Position): Position {
  if (p.length < 2) {
    throw new RangeError(`roundCoords: a position needs [lng, lat], got ${quote(JSON.stringify(p))}`)
  }
  return [roundCoord(p[0]), roundCoord(p[1])]
}

function roundCoord(x: number): number {
  if (!Number.isFinite(x)) throw new RangeError(`roundCoords: coordinate ${x} is not a finite number`)
  const r = Number(x.toFixed(COORD_DECIMALS))
  // -0 === 0, so this also turns -0 into 0.
  return r === 0 ? 0 : r
}

function readFid(feature: unknown): number | undefined {
  if (!isRecord(feature) || !isRecord(feature.properties)) return undefined
  const fid = feature.properties.fid
  return typeof fid === 'number' && Number.isInteger(fid) ? fid : undefined
}

function describeFeatureWithoutFid(featureIndex: number | undefined): string {
  return featureIndex === undefined
    ? 'a feature with no integer fid'
    : `feature ${featureIndex + 1} in file order (no integer fid)`
}

/** "exterior ring", "hole 2", "exterior ring of part 3". Numbers are 1-based. */
function ringLabel(part: number | null, ring: number): string {
  const name = ring === 0 ? 'exterior ring' : `hole ${ring}`
  return part === null ? name : `${name} of part ${part + 1}`
}

/** Inclusive: a point on the bbox edge counts as inside. */
function inBbox(p: Position, bbox: BBox): boolean {
  const [west, south, east, north] = bbox
  return p[0] >= west && p[0] <= east && p[1] >= south && p[1] <= north
}

/** [lng, lat] at 7 dp without trailing zeros. */
function formatPosition(p: Position): string {
  return `[${formatCoord(p[0])}, ${formatCoord(p[1])}]`
}

function formatCoord(n: number): string {
  return Number.isFinite(n) ? String(Number(n.toFixed(COORD_DECIMALS))) : String(n)
}

function quote(raw: string): string {
  return raw.length > MAX_QUOTED ? `${raw.slice(0, MAX_QUOTED)}…` : raw
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

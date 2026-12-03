// Traced lake and coverage cleaning (Requirements 3, 4.6 and 7). Pure: no IO.
// Input is a QGIS GeoJSON export after JSON.parse, passed in as `unknown`. Positions are
// [lng, lat] in EPSG:4326; areas are square metres from turf.area. Attribute values with typos
// are reported as Validation_Errors and never corrected; the maintainer fixes them in QGIS.

import { area } from '@turf/turf'
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from 'geojson'
import { lakeWithinCoverage, orientRings, roundCoords, validateGeometry } from './geometry.ts'
import { error, hasErrors, type Issue, type IssueContext, type Result, warning } from './result.ts'
import type { BBox, CleanCoverage, CleanLake, OldMapOverlay } from './types.ts'

/** Allowed `confidence` values, after trimming and lower-casing (Requirement 3.1). */
export const CONFIDENCE_LEVELS = ['high', 'medium', 'low'] as const satisfies readonly CleanLake['confidence'][]

/** Digits the fid is zero-padded to in a lake id (Requirement 3.7). */
export const FID_PAD_DIGITS = 3

/** A trimmed name starting with this, in any case, means the lake has no printed name (3.2). */
const UNNAMED_PREFIX = /^unnamed/i

/** Longest raw value quoted back in an error message. */
const MAX_QUOTED = 60

/**
 * The stable lake id `<cityId>-<mapId>-<fid padded to 3 digits>` (Requirement 3.7), e.g.
 * `lakeId("bangalore", "blr-1914", 7)` gives `"bangalore-blr-1914-007"`. A fid of 1000 or more
 * keeps all its digits.
 *
 * Throws a RangeError unless `fid` is a safe integer of 0 or more; `cleanLakes` reports any other
 * fid as a 3.6 error before it builds ids.
 */
export function lakeId(cityId: string, mapId: string, fid: number): string {
  if (!isFid(fid)) throw new RangeError(`lakeId: fid must be a whole number of 0 or more, got ${fid}`)
  return `${cityId}-${mapId}-${String(fid).padStart(FID_PAD_DIGITS, '0')}`
}

/**
 * Validate and clean one Coverage_File: the area that was checked for lakes on one old map
 * (Requirements 4 and 7).
 *
 * - `fc` is the parsed file. Anything other than a FeatureCollection with a `features` array is
 *   one rule 4.1 error, and so is each `features` entry that is not a GeoJSON Feature.
 * - Each feature goes through `validateGeometry` (4.1 to 4.5) against the city `bbox`. A feature
 *   that passes becomes `{ sourceMap: overlay.id, sourceYear: overlay.year, geometry }` (7.1),
 *   with the geometry rounded to 7 dp and rings oriented per RFC 7946 (4.7, 4.8).
 * - A file with no Polygon or MultiPolygon feature is a rule 7.2 error, so the app is never
 *   given an overlay with no checked area.
 * - Coverage properties (QGIS writes only `fid`) are not read.
 *
 * `file` names the input on every Issue and defaults to `overlay.coverageFile`.
 * Output keeps file order. `value` is null when any error was found in this file.
 */
export function cleanCoverage(
  fc: unknown,
  overlay: Pick<OldMapOverlay, 'id' | 'year' | 'coverageFile'>,
  cityId: string,
  bbox: BBox,
  file: string = overlay.coverageFile,
): Result<CleanCoverage[]> {
  const ctx: IssueContext = { cityId, file }
  const issues: Issue[] = []
  const features = readFeatureCollection(fc, ctx, 'coverage file', issues)
  if (features === null) return { value: null, issues }

  const areas: CleanCoverage[] = []
  let polygonFeatures = 0
  for (const [i, entry] of features.entries()) {
    if (!isFeature(entry)) {
      issues.push(notAFeature(ctx, i, entry))
      continue
    }
    if (isPolygonal(entry.geometry)) polygonFeatures++
    const geometryIssues = validateGeometry(asFeature(entry), bbox, ctx, i)
    issues.push(...geometryIssues)
    if (hasErrors(geometryIssues)) continue
    areas.push({
      sourceMap: overlay.id,
      sourceYear: overlay.year,
      // validateGeometry found no error, so the geometry is a well-formed Polygon or MultiPolygon.
      geometry: normalise(entry.geometry as Polygon | MultiPolygon),
    })
  }

  if (polygonFeatures === 0) {
    const found =
      features.length === 0
        ? 'the coverage file has no features'
        : `the coverage file has ${features.length} feature${features.length === 1 ? '' : 's'} but none is a ` +
          'Polygon or MultiPolygon'
    issues.push(
      error({
        ...ctx,
        rule: '7.2',
        message:
          `${found}. Overlay "${overlay.id}" (${overlay.year}) needs at least one coverage polygon marking ` +
          'the area that was checked for lakes, so the app can tell traced areas from untraced ones',
      }),
    )
  }

  return { value: hasErrors(issues) ? null : areas, issues }
}

/**
 * Validate and clean one Traced_Lake_File (Requirements 3, 4 and 4.6).
 *
 * `fc` is the parsed file. Anything other than a FeatureCollection with a `features` array is one
 * rule 4.1 error, and so is each `features` entry that is not a GeoJSON Feature. Per feature:
 *
 * - `fid` (3.6): a whole number of 0 or more, unique within the file. A missing or non-integer
 *   fid is one error for that feature; a fid shared by several features is one error naming the
 *   fid and their positions in file order.
 * - `confidence` (3.1): after trimming and lower-casing, one of `high`, `medium`, `low`, written
 *   out in that normalised form. Anything else, including a missing value or a non-string, is an
 *   error naming the fid and quoting the value found.
 * - `name` (3.2, 3.3): trimmed. Empty after trimming, a trimmed name starting with "unnamed" in
 *   any case, a missing key or `null` (QGIS writes NULL attributes as `null`) all give `null`.
 *   A non-string name is a rule 3.3 error.
 * - `exists_today` (3.4, 3.5): `true` or `false` as given. A missing key or `null` gives `false`.
 *   Any other value, including the strings "true" and "false" or the numbers 0 and 1, is an error.
 * - Geometry (4.1 to 4.5): `validateGeometry` against the city `bbox`. A valid geometry is
 *   rounded to 7 dp and then oriented per RFC 7946 (4.7, 4.8), so the winding is decided on the
 *   written coordinates. `areaM2` is `turf.area` of that output geometry, rounded to the nearest
 *   square metre (3.8).
 * - Coverage (4.6): the output geometry must touch or overlap at least one polygon in `coverage`
 *   whose `sourceMap` equals `overlay.id`, so passing the coverage of every overlay is safe.
 *   Pass `null` when the overlay's coverage file failed to clean: its own errors already stop the
 *   build, and the check is skipped instead of adding one 4.6 error per lake.
 *
 * Each lake gets id `lakeId(cityId, overlay.id, fid)` (3.7), `sourceMap` = `overlay.id` and
 * `sourceYear` = `overlay.year` (3.9). File-level checks, after the per-feature issues:
 *
 * - Two or more lakes with the same non-null cleaned name (exact match after trimming) are all
 *   kept with their own ids, and one Warning per shared name lists them (3.10).
 * - A file with zero features gives a Warning and an empty array (3.12).
 *
 * Issues name the feature by `fid` when it is an integer, otherwise by its 1-based position in
 * file order. `file` names the input on every Issue and defaults to `overlay.lakesFile`.
 * Output is sorted by id in UTF-16 code-unit order, so it does not depend on QGIS export order.
 * `value` is null when any error was found in this file; warnings never null it.
 */
export function cleanLakes(
  fc: unknown,
  overlay: Pick<OldMapOverlay, 'id' | 'year' | 'lakesFile'>,
  cityId: string,
  bbox: BBox,
  coverage: readonly CleanCoverage[] | null,
  file: string = overlay.lakesFile,
): Result<CleanLake[]> {
  const ctx: IssueContext = { cityId, file }
  const issues: Issue[] = []
  const features = readFeatureCollection(fc, ctx, 'traced lake file', issues)
  if (features === null) return { value: null, issues }

  if (features.length === 0) {
    issues.push(
      warning({
        ...ctx,
        rule: '3.12',
        message:
          `the traced lake file has no features, so overlay "${overlay.id}" (${overlay.year}) adds no lakes ` +
          'to the map. Check the QGIS export if lakes were traced on this map',
      }),
    )
    return { value: [], issues }
  }

  const ownCoverage =
    coverage === null ? null : coverage.filter((c) => c.sourceMap === overlay.id).map((c) => c.geometry)
  const fidUses = new Map<number, number[]>()
  const nameUses = new Map<string, { fid: number | null; index: number }[]>()
  const lakes: CleanLake[] = []

  for (const [i, entry] of features.entries()) {
    if (!isFeature(entry)) {
      issues.push(notAFeature(ctx, i, entry))
      continue
    }
    const props = isRecord(entry.properties) ? entry.properties : {}
    const fail = featureFailer(ctx, props.fid, i, issues)

    const fid = readFid(props.fid, fail)
    if (fid !== null) fidUses.set(fid, [...(fidUses.get(fid) ?? []), i])
    const confidence = readConfidence(props.confidence, fail)
    const name = readName(props.name, fail)
    if (name !== null && name.value !== null) {
      nameUses.set(name.value, [...(nameUses.get(name.value) ?? []), { fid, index: i }])
    }
    const existsToday = readExistsToday(props.exists_today, fail)

    const geometryIssues = validateGeometry(asFeature(entry), bbox, ctx, i)
    issues.push(...geometryIssues)
    let geometry: Polygon | MultiPolygon | null = null
    if (!hasErrors(geometryIssues)) {
      // validateGeometry found no error, so the geometry is a well-formed Polygon or MultiPolygon.
      geometry = normalise(entry.geometry as Polygon | MultiPolygon)
      if (ownCoverage !== null && !lakeWithinCoverage(geometry, ownCoverage)) {
        fail(
          '4.6',
          `the lake lies entirely outside the coverage polygons of overlay "${overlay.id}" (${overlay.year}); ` +
            'every traced lake must touch or overlap the area marked as checked on the same map. Extend the ' +
            'coverage polygon in QGIS, or check that the lake was traced on this map',
        )
        geometry = null
      }
    }

    if (fid !== null && confidence !== null && name !== null && existsToday !== null && geometry !== null) {
      lakes.push({
        id: lakeId(cityId, overlay.id, fid),
        name: name.value,
        sourceMap: overlay.id,
        sourceYear: overlay.year,
        confidence,
        // turf.area is never negative, so Math.round cannot give -0.
        areaM2: Math.round(area(geometry)),
        existsToday,
        geometry,
      })
    }
  }

  // 3.6: each fid once per file.
  for (const [fid, indexes] of fidUses) {
    if (indexes.length < 2) continue
    issues.push(
      error({
        ...ctx,
        fid,
        rule: '3.6',
        message:
          `fid ${fid} is used by ${indexes.length} features (${listPositions(indexes)} in file order); each ` +
          `lake needs its own fid so that its id (${lakeId(cityId, overlay.id, fid)}) is unique and stable`,
      }),
    )
  }

  // 3.10: shared names are kept, with a Warning.
  for (const [name, uses] of nameUses) {
    if (uses.length < 2) continue
    const who = uses
      .map(({ fid, index }) => (fid === null ? `feature ${index + 1}` : `fid ${fid} (${lakeId(cityId, overlay.id, fid)})`))
      .join(', ')
    issues.push(
      warning({
        ...ctx,
        rule: '3.10',
        message:
          `${uses.length} lakes share the name "${quote(name)}": ${who}. All are kept with their own ids; check ` +
          'in QGIS that the name was not copied by mistake',
      }),
    )
  }

  if (hasErrors(issues)) return { value: null, issues }
  return { value: lakes.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)), issues }
}

// ---------------------------------------------------------------------------
// Output order and GeoJSON conversion (Requirements 3.11, 7.1, 11.1).

/** Properties of one `lakes.geojson` feature, in the order they are written (Requirement 11.1). */
export interface LakeProperties {
  id: string
  name: string | null
  sourceMap: string
  sourceYear: number
  confidence: CleanLake['confidence']
  areaM2: number
  existsToday: boolean
}

/** Properties of one `coverage.geojson` feature, in the order they are written (Requirement 7.1). */
export interface CoverageProperties {
  sourceMap: string
  sourceYear: number
}

export type LakesFeatureCollection = FeatureCollection<Polygon | MultiPolygon, LakeProperties>
export type CoverageFeatureCollection = FeatureCollection<Polygon | MultiPolygon, CoverageProperties>

/**
 * The `lakes.geojson` order (Requirement 3.11): ascending `sourceYear`, then `id` in UTF-16
 * code-unit order, the same locale-free rule `sortOverlays` and `cleanLakes` use. Lake ids are
 * unique within a city (overlay ids and fids are both unique), so the order is total.
 * Returns a new array and leaves the input untouched.
 */
export function sortLakes<T extends Pick<CleanLake, 'id' | 'sourceYear'>>(lakes: readonly T[]): T[] {
  return [...lakes].sort((x, y) => x.sourceYear - y.sourceYear || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
}

/**
 * `lakes.geojson` contents: one Feature per lake, in the order given (sort with `sortLakes`
 * first). Each Feature is written as `type`, `properties`, `geometry`, with the properties of
 * `LakeProperties` in that fixed order (11.1) and the geometry as `type`, `coordinates`.
 * Coordinates are shared with the input, not copied; neither is changed.
 */
export function lakesToFeatureCollection(lakes: readonly CleanLake[]): LakesFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: lakes.map((lake) => ({
      type: 'Feature',
      properties: {
        id: lake.id,
        name: lake.name,
        sourceMap: lake.sourceMap,
        sourceYear: lake.sourceYear,
        confidence: lake.confidence,
        areaM2: lake.areaM2,
        existsToday: lake.existsToday,
      },
      geometry: outputGeometry(lake.geometry),
    })),
  }
}

/**
 * `coverage.geojson` contents: one Feature per coverage polygon, in the order given (the pipeline
 * passes overlay order, year then id, then file order). Properties are `sourceMap`, `sourceYear`
 * in that order (7.1); key order and sharing as in `lakesToFeatureCollection`.
 */
export function coverageToFeatureCollection(coverage: readonly CleanCoverage[]): CoverageFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: coverage.map((area) => ({
      type: 'Feature',
      properties: { sourceMap: area.sourceMap, sourceYear: area.sourceYear },
      geometry: outputGeometry(area.geometry),
    })),
  }
}

/** The geometry with only `type` then `coordinates`, whatever members or key order it came with. */
function outputGeometry(g: Polygon | MultiPolygon): Polygon | MultiPolygon {
  return g.type === 'Polygon'
    ? { type: 'Polygon', coordinates: g.coordinates }
    : { type: 'MultiPolygon', coordinates: g.coordinates }
}

// ---------------------------------------------------------------------------
// Internals.

type Fail = (rule: string, message: string) => void

/** `orientRings(roundCoords(g))`: round first so the winding is decided on the written coordinates. */
function normalise<T extends Polygon | MultiPolygon>(g: T): T {
  return orientRings(roundCoords(g))
}

/**
 * The `features` array of a FeatureCollection, or null after pushing one rule 4.1 error that says
 * what was found instead.
 */
function readFeatureCollection(fc: unknown, ctx: IssueContext, what: string, issues: Issue[]): unknown[] | null {
  let found: string | null = null
  if (!isRecord(fc)) found = `the file holds ${describeType(fc)}`
  else if (fc.type !== 'FeatureCollection') found = `its "type" is ${show(fc.type)}`
  else if (!Array.isArray(fc.features)) found = `its "features" member is ${describeType(fc.features)}, not a list`
  if (found === null) return (fc as { features: unknown[] }).features

  issues.push(
    error({
      ...ctx,
      rule: '4.1',
      message: `the ${what} must be a GeoJSON FeatureCollection of Polygon or MultiPolygon features, but ${found}`,
    }),
  )
  return null
}

function notAFeature(ctx: IssueContext, index: number, entry: unknown): Issue {
  const found = isRecord(entry) ? `an object with "type" ${show(entry.type)}` : describeType(entry)
  return error({
    ...ctx,
    rule: '4.1',
    message: `entry ${index + 1} in "features" is ${found}, not a GeoJSON Feature`,
  })
}

/**
 * An error reporter for one feature. It sets `Issue.fid` when the raw fid is an integer (the same
 * test `validateGeometry` uses), and otherwise names the feature by its position in file order.
 */
function featureFailer(ctx: IssueContext, rawFid: unknown, index: number, issues: Issue[]): Fail {
  const fid = typeof rawFid === 'number' && Number.isInteger(rawFid) ? rawFid : undefined
  const prefix = fid === undefined ? `feature ${index + 1} in file order (no integer fid): ` : ''
  return (rule, message) => {
    const text = prefix + message
    issues.push(error(fid === undefined ? { ...ctx, rule, message: text } : { ...ctx, fid, rule, message: text }))
  }
}

/** 3.6: a whole number of 0 or more, or null after reporting why not. */
function readFid(raw: unknown, fail: Fail): number | null {
  if (raw === undefined || raw === null) {
    fail('3.6', 'the feature has no fid; every traced lake needs a unique whole-number fid')
    return null
  }
  if (!isFid(raw)) {
    fail('3.6', `fid is ${show(raw)}; it must be a whole number of 0 or more, unique within the file`)
    return null
  }
  return raw
}

/** 3.1: the normalised level, or null after reporting the value found. Never corrects a typo. */
function readConfidence(raw: unknown, fail: Fail): CleanLake['confidence'] | null {
  const expected = CONFIDENCE_LEVELS.join(', ')
  if (raw === undefined || raw === null) {
    fail('3.1', `the feature has no confidence value; expected one of ${expected}`)
    return null
  }
  if (typeof raw !== 'string') {
    fail('3.1', `confidence is ${show(raw)} (${describeType(raw)}); expected the text ${expected}`)
    return null
  }
  const level = CONFIDENCE_LEVELS.find((c) => c === raw.trim().toLowerCase())
  if (level === undefined) {
    fail(
      '3.1',
      `confidence is ${show(raw)}; expected one of ${expected} (case and surrounding spaces are ignored). ` +
        'The value is reported, not corrected: fix it in QGIS',
    )
    return null
  }
  return level
}

/** 3.2, 3.3: `{ value }` with the cleaned name or null, or null itself after reporting a non-string. */
function readName(raw: unknown, fail: Fail): { value: string | null } | null {
  if (raw === undefined || raw === null) return { value: null }
  if (typeof raw !== 'string') {
    fail('3.3', `name is ${show(raw)} (${describeType(raw)}); it must be text, or left empty for an unnamed lake`)
    return null
  }
  const trimmed = raw.trim()
  return { value: trimmed === '' || UNNAMED_PREFIX.test(trimmed) ? null : trimmed }
}

/** 3.4, 3.5: the boolean, false when missing or null, or null after reporting another value. */
function readExistsToday(raw: unknown, fail: Fail): boolean | null {
  if (raw === undefined || raw === null) return false
  if (typeof raw !== 'boolean') {
    fail(
      '3.5',
      `exists_today is ${show(raw)} (${describeType(raw)}); it must be true or false, or left empty to mean false`,
    )
    return null
  }
  return raw
}

function listPositions(indexes: readonly number[]): string {
  const n = indexes.map((i) => String(i + 1))
  return n.length === 2 ? `features ${n[0]} and ${n[1]}` : `features ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`
}

/**
 * The entry as a Feature for `validateGeometry`, which checks every member itself and accepts any
 * geometry (or none), so this cast does not hide an unchecked assumption.
 */
function asFeature(entry: Record<string, unknown>): Feature<Geometry | null> {
  return entry as unknown as Feature<Geometry | null>
}

function isFeature(v: unknown): v is Record<string, unknown> & { type: 'Feature' } {
  return isRecord(v) && v.type === 'Feature'
}

function isPolygonal(g: unknown): boolean {
  return isRecord(g) && (g.type === 'Polygon' || g.type === 'MultiPolygon')
}

function isFid(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Plain words for a JSON value's kind, used in messages. */
function describeType(v: unknown): string {
  if (v === undefined) return 'nothing'
  if (v === null) return 'null'
  if (Array.isArray(v)) return 'a list'
  switch (typeof v) {
    case 'string':
      return 'text'
    case 'number':
      return 'a number'
    case 'boolean':
      return 'a true/false value'
    case 'object':
      return 'an object'
    default:
      return typeof v
  }
}

/** A raw value as JSON, shortened, e.g. `"emedium"` with its quotes so stray spaces show. */
function show(v: unknown): string {
  return quote(JSON.stringify(v) ?? String(v))
}

function quote(raw: string): string {
  return raw.length > MAX_QUOTED ? `${raw.slice(0, MAX_QUOTED)}…` : raw
}

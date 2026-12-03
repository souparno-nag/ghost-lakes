// City_Data_Loader parsing (ghost-map Requirements 2.1, 2.2). Pure: takes the already-parsed
// JSON of the four pipeline outputs in `public/data/<city>/` and either returns typed `CityData`
// or a load failure naming the file and the reason. No IO, no DOM; fetching lives in the hook.
//
// Field names and types follow `src/cities/types.ts` (CityConfig, OverlayResult, CityStats) and
// the `lakes.geojson` / `coverage.geojson` schemas the pipeline writes. No field outside those
// schemas is read or invented. Positions are [lng, lat] in EPSG:4326.
// This module imports nothing from `scripts/`.

import type { MultiPolygon, Polygon, Position } from 'geojson'
import type { CityConfig, CityStats, OverlayResult } from '../cities/types.ts'

/** One traced lake, flattened from a `lakes.geojson` feature. Satisfies `DistanceLake`. */
export interface CityLake {
  id: string
  name: string | null
  sourceMap: string
  sourceYear: number
  confidence: 'high' | 'medium' | 'low'
  areaM2: number
  existsToday: boolean
  geometry: Polygon | MultiPolygon
}

/** One coverage polygon (the area checked on one map), flattened from `coverage.geojson`. */
export interface CityCoverage {
  sourceMap: string
  sourceYear: number
  geometry: Polygon | MultiPolygon
}

/** Parsed, validated city data held in app state after loading. */
export interface CityData {
  config: CityConfig
  overlays: OverlayResult[]
  lakes: CityLake[]
  coverage: CityCoverage[]
  stats: CityStats
  /** `[west, south, east, north]`, taken from the City_Config. */
  bbox: readonly [number, number, number, number]
}

/** The four files the loader fetches, as parsed JSON. `undefined` or `null` means missing. */
export interface RawCityFiles {
  overlays: unknown
  lakes: unknown
  coverage: unknown
  stats: unknown
}

export type CityDataFile = 'overlays.json' | 'lakes.geojson' | 'coverage.geojson' | 'stats.json'

export type ParseCityDataResult =
  | { ok: true; data: CityData }
  | { ok: false; file: CityDataFile; reason: string }

/** Thrown inside this module only; turned into a `{ ok: false }` result by `parseCityData`. */
class ShapeError extends Error {}

function fail(message: string): never {
  throw new ShapeError(message)
}

type Obj = Record<string, unknown>

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function obj(v: unknown, where: string): Obj {
  if (!isObj(v)) fail(`${where} must be an object`)
  return v
}

function str(o: Obj, key: string, where: string): string {
  const v = o[key]
  if (typeof v !== 'string') fail(`${where} "${key}" must be a string`)
  return v
}

function strOrNull(o: Obj, key: string, where: string): string | null {
  const v = o[key]
  if (v !== null && typeof v !== 'string') fail(`${where} "${key}" must be a string or null`)
  return v
}

function num(o: Obj, key: string, where: string): number {
  const v = o[key]
  if (!isFiniteNumber(v)) fail(`${where} "${key}" must be a finite number`)
  return v
}

function numOrNull(o: Obj, key: string, where: string): number | null {
  const v = o[key]
  if (v !== null && !isFiniteNumber(v)) fail(`${where} "${key}" must be a finite number or null`)
  return v
}

function int(o: Obj, key: string, where: string): number {
  const v = num(o, key, where)
  if (!Number.isInteger(v)) fail(`${where} "${key}" must be an integer`)
  return v
}

function bool(o: Obj, key: string, where: string): boolean {
  const v = o[key]
  if (typeof v !== 'boolean') fail(`${where} "${key}" must be true or false`)
  return v
}

function isLngLat(v: unknown): v is [number, number] {
  return (
    Array.isArray(v) &&
    v.length === 2 &&
    isFiniteNumber(v[0]) &&
    isFiniteNumber(v[1]) &&
    v[0] >= -180 &&
    v[0] <= 180 &&
    v[1] >= -90 &&
    v[1] <= 90
  )
}

/** A linear ring: at least 4 `[lng, lat]` positions. Closure is the pipeline's job, not re-checked. */
function checkRing(ring: unknown, where: string): Position[] {
  if (!Array.isArray(ring) || ring.length < 4 || !ring.every(isLngLat)) {
    fail(`${where} must be a ring of at least 4 [lng, lat] positions`)
  }
  return ring
}

function checkPolygonRings(rings: unknown, where: string): Position[][] {
  if (!Array.isArray(rings) || rings.length === 0) fail(`${where} must have at least one ring`)
  return rings.map((r, i) => checkRing(r, `${where} ring ${i}`))
}

function polygonal(v: unknown, where: string): Polygon | MultiPolygon {
  const g = obj(v, `${where} geometry`)
  if (g.type === 'Polygon') {
    return { type: 'Polygon', coordinates: checkPolygonRings(g.coordinates, `${where} geometry`) }
  }
  if (g.type === 'MultiPolygon') {
    const polys = g.coordinates
    if (!Array.isArray(polys) || polys.length === 0) {
      fail(`${where} geometry must have at least one polygon`)
    }
    return {
      type: 'MultiPolygon',
      coordinates: polys.map((p, i) => checkPolygonRings(p, `${where} geometry polygon ${i}`)),
    }
  }
  return fail(`${where} geometry must be a Polygon or MultiPolygon`)
}

function featureList(v: unknown): Obj[] {
  const fc = obj(v, 'the file')
  if (fc.type !== 'FeatureCollection') fail('the file must be a GeoJSON FeatureCollection')
  if (!Array.isArray(fc.features)) fail('"features" must be an array')
  return fc.features.map((f, i) => {
    const feature = obj(f, `feature ${i}`)
    if (feature.type !== 'Feature') fail(`feature ${i} must have type "Feature"`)
    return feature
  })
}

const CONFIDENCE = ['high', 'medium', 'low'] as const

function parseLakes(v: unknown): CityLake[] {
  return featureList(v).map((f, i) => {
    const where = `feature ${i}`
    const p = obj(f.properties, `${where} properties`)
    const pw = `${where} property`
    const confidence = p.confidence
    if (!CONFIDENCE.includes(confidence as CityLake['confidence'])) {
      fail(`${pw} "confidence" must be "high", "medium" or "low"`)
    }
    return {
      id: str(p, 'id', pw),
      name: strOrNull(p, 'name', pw),
      sourceMap: str(p, 'sourceMap', pw),
      sourceYear: int(p, 'sourceYear', pw),
      confidence: confidence as CityLake['confidence'],
      areaM2: num(p, 'areaM2', pw),
      existsToday: bool(p, 'existsToday', pw),
      geometry: polygonal(f.geometry, where),
    }
  })
}

function parseCoverage(v: unknown): CityCoverage[] {
  return featureList(v).map((f, i) => {
    const where = `feature ${i}`
    const p = obj(f.properties, `${where} properties`)
    const pw = `${where} property`
    return {
      sourceMap: str(p, 'sourceMap', pw),
      sourceYear: int(p, 'sourceYear', pw),
      geometry: polygonal(f.geometry, where),
    }
  })
}

function parseOverlays(v: unknown): OverlayResult[] {
  if (!Array.isArray(v)) fail('the file must be an array of overlays')
  return v.map((item, i) => {
    const where = `overlay ${i}`
    const o = obj(item, where)
    const id = str(o, 'id', where)
    const available = bool(o, 'available', where)
    const image = strOrNull(o, 'image', where)
    const alignmentRmsM = numOrNull(o, 'alignmentRmsM', where)
    const c = o.coordinates
    let coordinates: OverlayResult['coordinates'] = null
    if (c !== null) {
      if (!Array.isArray(c) || c.length !== 4 || !c.every(isLngLat)) {
        fail(`${where} "coordinates" must be four [lng, lat] corners or null`)
      }
      coordinates = [c[0], c[1], c[2], c[3]]
    }
    // The slider pins an available overlay's image to its corners, so both must be present.
    if (available && (image === null || coordinates === null)) {
      fail(`${where} is available but has no "image" or no "coordinates"`)
    }
    return { id, available, image, coordinates, alignmentRmsM }
  })
}

function parseStats(v: unknown): CityStats {
  const s = obj(v, 'the file')
  const where = 'field'
  const sources = s.sources
  if (!Array.isArray(sources)) fail('field "sources" must be an array')
  return {
    lakesTraced: int(s, 'lakesTraced', where),
    floodPoints: int(s, 'floodPoints', where),
    floodPointsWithin100m: int(s, 'floodPointsWithin100m', where),
    shareWithin100m: numOrNull(s, 'shareWithin100m', where),
    headlineAvailable: bool(s, 'headlineAvailable', where),
    method: str(s, 'method', where),
    sources: sources.map((item, i) => {
      const w = `source ${i}`
      const e = obj(item, w)
      return {
        title: str(e, 'title', w),
        source: str(e, 'source', w),
        license: str(e, 'license', w),
        year: int(e, 'year', w),
      }
    }),
  }
}

function parseFile<T>(
  file: CityDataFile,
  raw: unknown,
  parse: (v: unknown) => T,
): { ok: true; value: T } | { ok: false; file: CityDataFile; reason: string } {
  if (raw === undefined || raw === null) {
    return { ok: false, file, reason: `${file} is missing` }
  }
  try {
    return { ok: true, value: parse(raw) }
  } catch (err) {
    if (err instanceof ShapeError) {
      return { ok: false, file, reason: `${file}: ${err.message}` }
    }
    throw err
  }
}

/**
 * Validate the four parsed city files against their schemas and flatten the GeoJSON features.
 * The first missing or malformed file, in the order overlays, lakes, coverage, stats, is
 * reported as `{ ok: false, file, reason }`; the reason always starts with the file name.
 * `bbox` is copied from the City_Config.
 */
export function parseCityData(config: CityConfig, files: RawCityFiles): ParseCityDataResult {
  const overlays = parseFile('overlays.json', files.overlays, parseOverlays)
  if (!overlays.ok) return overlays
  const lakes = parseFile('lakes.geojson', files.lakes, parseLakes)
  if (!lakes.ok) return lakes
  const coverage = parseFile('coverage.geojson', files.coverage, parseCoverage)
  if (!coverage.ok) return coverage
  const stats = parseFile('stats.json', files.stats, parseStats)
  if (!stats.ok) return stats

  return {
    ok: true,
    data: {
      config,
      overlays: overlays.value,
      lakes: lakes.value,
      coverage: coverage.value,
      stats: stats.value,
      bbox: [config.bbox[0], config.bbox[1], config.bbox[2], config.bbox[3]],
    },
  }
}

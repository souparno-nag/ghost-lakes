// Pipeline-internal types. App-facing config types are defined once in
// src/cities/types.ts and re-exported here.
// Positions are always [lng, lat] (GeoJSON order), distances in metres, CRS EPSG:4326.

import type { LineString, MultiPolygon, Point, Polygon } from 'geojson'

export type {
  CityConfig,
  OldMapOverlay,
  OverlayResult,
  SourceSpec,
} from '../../src/cities/types.ts'

/** Bounding box as [west, south, east, north] in degrees. */
export type BBox = [west: number, south: number, east: number, north: number]

/** One cleaned lake, ready for `lakes.geojson`. */
export interface CleanLake {
  id: string
  name: string | null
  sourceMap: string
  sourceYear: number
  confidence: 'high' | 'medium' | 'low'
  areaM2: number
  existsToday: boolean
  geometry: Polygon | MultiPolygon
}

/** One coverage polygon (the area checked for lakes on one map), ready for `coverage.geojson`. */
export interface CleanCoverage {
  sourceMap: string
  sourceYear: number
  geometry: Polygon | MultiPolygon
}

/** One row of a QGIS georeferencer `.points` file. Residuals are in pixels. */
export interface ControlPoint {
  mapX: number
  mapY: number
  sourceX: number
  sourceY: number
  enable: number
  dX: number
  dY: number
  residual: number
}

/**
 * Six world-file terms, read from the file in the order A, D, B, E, C, F.
 * lng = a·col + b·row + c, lat = d·col + e·row + f, where (c, f) is the
 * centre of the top-left pixel.
 */
export interface WorldFileTransform {
  a: number
  d: number
  b: number
  e: number
  c: number
  f: number
}

/** One flood-prone location, ready for `flood-points.geojson`. */
export interface FloodPoint {
  id: string
  label: string
  source: string
  sourceYear: number
  nearestLakeId: string | null
  distanceToLakeM: number | null
  geometry: Point
}

/** One stormwater drain segment, ready for `drains.geojson`. */
export interface Drain {
  id: string
  kind: 'primary' | 'secondary' | 'tertiary' | 'unknown'
  source: string
  geometry: LineString
}

/** Contents of `stats.json`. No generation timestamp, so builds stay reproducible. */
export interface CityStats {
  lakesTraced: number
  floodPoints: number
  floodPointsWithin100m: number
  /** 0..1, rounded to 2 dp; null when floodPoints === 0. */
  shareWithin100m: number | null
  headlineAvailable: boolean
  method: string
  sources: { title: string; source: string; license: string; year: number }[]
}

// Flood-point and drain output layers (Requirements 9.1, 9.2, 11.2, 15.1, 16.1). Pure: no IO.
// Until KML ingestion (Requirements 14 to 16) is built, the pipeline passes empty arrays, so both
// files are written as empty FeatureCollections. Positions are [lng, lat] in EPSG:4326.

import type { FeatureCollection, LineString, Point } from 'geojson'
import type { Drain, FloodPoint } from './types.ts'

/** Properties of one `flood-points.geojson` feature, in the order they are written (15.1). */
export interface FloodPointProperties {
  id: string
  label: string
  source: string
  sourceYear: number
  nearestLakeId: string | null
  distanceToLakeM: number | null
}

/** Properties of one `drains.geojson` feature, in the order they are written (16.1). */
export interface DrainProperties {
  id: string
  kind: Drain['kind']
  source: string
}

export type FloodPointsFeatureCollection = FeatureCollection<Point, FloodPointProperties>
export type DrainsFeatureCollection = FeatureCollection<LineString, DrainProperties>

/**
 * `flood-points.geojson` contents: one Feature per flood point, in the order given. Each Feature
 * is written as `type`, `properties`, `geometry`, with the properties of `FloodPointProperties`
 * in that fixed order and the geometry as `type`, `coordinates`. No flood points give an empty
 * FeatureCollection (9.1). Coordinates are shared with the input, not copied; neither is changed.
 */
export function floodPointsToFeatureCollection(points: readonly FloodPoint[]): FloodPointsFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: points.map((p) => ({
      type: 'Feature',
      properties: {
        id: p.id,
        label: p.label,
        source: p.source,
        sourceYear: p.sourceYear,
        nearestLakeId: p.nearestLakeId,
        distanceToLakeM: p.distanceToLakeM,
      },
      geometry: { type: 'Point', coordinates: p.geometry.coordinates },
    })),
  }
}

/**
 * `drains.geojson` contents: one Feature per drain segment, in the order given, with properties
 * `id`, `kind`, `source` in that order. No drains give an empty FeatureCollection (9.2). Key order
 * and sharing as in `floodPointsToFeatureCollection`.
 */
export function drainsToFeatureCollection(drains: readonly Drain[]): DrainsFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: drains.map((d) => ({
      type: 'Feature',
      properties: { id: d.id, kind: d.kind, source: d.source },
      geometry: { type: 'LineString', coordinates: d.geometry.coordinates },
    })),
  }
}

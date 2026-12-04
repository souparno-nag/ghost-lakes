// Presentation-only geometry for the selected-place sonar line. The evaluated nearest lake and
// display label are inputs; this module never chooses a lake, computes a verdict or changes distance.
import { feature, featureEach, nearestPointOnLine, point, polygonToLine } from '@turf/turf'
import type { Feature, LineString, MultiLineString } from 'geojson'
import type { CityLake } from '../lib/data.ts'
import type { LngLat } from '../lib/geo.ts'

export interface SelectionEffect {
  origin: LngLat
  lakeEdge: LngLat
  label: string
}

/**
 * Finds only the display endpoint on the boundary of the already-evaluated nearest lake. Turf
 * handles Polygon rings, holes and MultiPolygons. This does not recalculate the nearest lake or
 * the measured distance shown to the user.
 */
export function selectionEffectFor(
  origin: LngLat,
  nearestLake: CityLake | null,
  label: string | null,
): SelectionEffect | null {
  if (!nearestLake || !label) return null
  const boundary = polygonToLine(feature(nearestLake.geometry))
  const candidates: { point: LngLat; distance: number }[] = []
  featureEach(boundary, (line: Feature<LineString | MultiLineString>) => {
    const candidate = nearestPointOnLine(line, point([origin[0], origin[1]]), { units: 'meters' })
    const coordinates = candidate.geometry.coordinates
    const distance = candidate.properties.dist
    if (
      coordinates.length >= 2 &&
      Number.isFinite(coordinates[0]) &&
      Number.isFinite(coordinates[1]) &&
      typeof distance === 'number'
    ) {
      candidates.push({ point: [coordinates[0]!, coordinates[1]!], distance })
    }
  })
  const best = candidates.sort((a, b) => a.distance - b.distance)[0]
  return best ? { origin: [origin[0], origin[1]], lakeEdge: best.point, label } : null
}

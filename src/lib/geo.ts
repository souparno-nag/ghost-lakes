// Geo_Module: the only home of the Lake_Distance implementation (ghost-map Requirements 4.1,
// 13.8) plus the two point tests the app needs (coverage and bbox). Pure: no IO, no DOM.
// Positions are [lng, lat] in EPSG:4326; distances are metres. All geometry comes from turf.js.
//
// This module imports nothing from `scripts/`, so the app never depends on the data pipeline;
// the pipeline reaches these functions through `scripts/lib/distance.ts`.
//
// `pointToPolygonDistance` from @turf/turf 7.4.0 returns a signed distance to the nearest ring
// edge: negative inside a polygon, positive outside, with holes counted as outside, so a point in
// a hole gets a positive distance to the hole edge. It accepts Polygon and MultiPolygon. A point
// exactly on an exterior edge or on any vertex comes back as 0, -0 or a tiny negative value. A
// point exactly on a hole edge of a Polygon (not a MultiPolygon) comes back slightly positive:
// 7.7e-9 m on a meridian edge and about 5 mm on a parallel edge, where the geodesic edge bows
// away from the straight lng/lat line. Yet `booleanPointInPolygon` counts that point as inside
// the lake, as it counts every edge. These facts were checked against the installed 7.4.0 on
// 3 Dec 2026 (tests/distance.test.ts).

import { booleanPointInPolygon, pointToPolygonDistance } from '@turf/turf'
import type { MultiPolygon, Polygon } from 'geojson'

/** A point as `[lng, lat]` in degrees. */
export type LngLat = readonly [lng: number, lat: number]

/** The members of a lake the distance needs. The pipeline's `CleanLake` and the app's lakes both have them. */
export type DistanceLake = { id: string; geometry: Polygon | MultiPolygon }

/** The nearest lake to a point and the Lake_Distance to it, from one pass over the lakes. */
export interface NearestLakeResult<L extends DistanceLake = DistanceLake> {
  lake: L
  /** Metres, ≥ 0, unrounded; 0 when the point is inside `lake` (or on its edge). Never -0. */
  distanceM: number
}

/**
 * The lake nearest to `point` and the Lake_Distance to it (data-pipeline Requirements 8.1 to 8.4).
 *
 * For each lake, `turf.pointToPolygonDistance(point, lake.geometry, { method: "geodesic",
 * units: "meters" })` gives a signed distance, which is clamped to `max(0, raw)`, and to 0 as
 * well when `turf.booleanPointInPolygon` puts the point inside the lake (edges included), which
 * only changes points on a hole edge. So a lake that contains the point scores 0, and any other
 * lake scores the distance to its nearest edge, including hole edges. The result is the lake
 * with the smallest clamped distance; ties (equal distances, such as a point inside two
 * overlapping lakes) go to the smaller `id` in UTF-16 code-unit order, not locale order. Input
 * order never affects the result (8.4).
 *
 * Why the clamped value: ranking by the raw signed value would pick the lake the point is
 * deepest inside, and ranking by absolute edge distance could pick lake B when a point inside
 * lake A is closer to B's edge than to A's own. Neither matches "the lake this spot is nearest
 * to, 0 m if it is on one".
 *
 * `distanceM` is the clamped value itself, so it always equals the returned lake's distance. It
 * is unrounded; callers round it for display or output (for example to the nearest metre for
 * `distanceToLakeM`, 15.3) and compare thresholds such as 100 m on the unrounded value (10.3).
 *
 * Returns null when `lakes` is empty.
 *
 * Throws a RangeError when `point` is not two finite numbers with longitude in −180..180 and
 * latitude in −90..90 (the point is checked even when `lakes` is empty), or when turf returns a
 * non-finite distance for a lake, which only a geometry that skipped `cleanLakes` can cause.
 */
export function nearestLakeWithDistance<L extends DistanceLake>(
  point: LngLat,
  lakes: readonly L[],
): NearestLakeResult<L> | null {
  const position = checkedPosition(point)
  let best: NearestLakeResult<L> | null = null

  for (const lake of lakes) {
    const raw = pointToPolygonDistance(position, lake.geometry, { method: 'geodesic', units: 'meters' })
    if (!Number.isFinite(raw)) {
      throw new RangeError(
        `nearestLakeWithDistance: turf returned ${raw} m for lake "${lake.id}"; its geometry must be a valid ` +
          'Polygon or MultiPolygon from cleanLakes',
      )
    }
    // max(0, raw), written so that both -0 (turf's value on an edge) and negatives give +0. A
    // positive raw value is also 0 when the point is on a hole edge (see the file header).
    const distanceM = raw > 0 && !booleanPointInPolygon(position, lake.geometry) ? raw : 0
    if (
      best === null ||
      distanceM < best.distanceM ||
      (distanceM === best.distanceM && lake.id < best.lake.id)
    ) {
      best = { lake, distanceM }
    }
  }

  return best
}

/**
 * The Lake_Distance from `point` to `lakes`, in metres (data-pipeline Requirement 8): 0 when the
 * point is inside a lake polygon and outside its holes (or on any lake edge), otherwise the
 * distance to the nearest edge of the nearest lake, hole edges included. Never negative and never
 * -0. Unrounded. A thin wrapper over `nearestLakeWithDistance`.
 *
 * Returns null when `lakes` is empty. The Lake_Distance is defined only for a non-empty lake set;
 * with no traced lakes there is no distance to report, and 0 or Infinity would each invent a
 * verdict. Callers must handle null explicitly: flood points write `nearestLakeId` and
 * `distanceToLakeM` as null (15.4), a flood point with no distance is not counted as within
 * 100 m, and `verdictFor` treats a null distance inside coverage as `not-near` (ghost-map 4.6).
 *
 * Throws a RangeError for the same inputs as `nearestLakeWithDistance`.
 */
export function lakeDistanceM(point: LngLat, lakes: readonly DistanceLake[]): number | null {
  return nearestLakeWithDistance(point, lakes)?.distanceM ?? null
}

/**
 * The lake nearest to `point`: the one with the smallest clamped distance, ties going to the
 * smaller id (data-pipeline Requirement 8.4). A lake that contains the point always beats one
 * whose edge is merely close. A thin wrapper over `nearestLakeWithDistance`; use that instead
 * when the distance is needed too, so the id and the distance come from the same pass.
 *
 * Returns null when `lakes` is empty. Throws a RangeError for the same inputs as
 * `nearestLakeWithDistance`.
 */
export function nearestLake<L extends DistanceLake>(point: LngLat, lakes: readonly L[]): L | null {
  return nearestLakeWithDistance(point, lakes)?.lake ?? null
}

/**
 * True when `point` lies inside, or on the edge of, at least one coverage polygon (a Covered_Point,
 * ghost-map Requirement 4.2). Uses `turf.booleanPointInPolygon`, which counts edges as inside by
 * default; a point inside a coverage polygon's hole is not covered. An empty list covers nothing.
 *
 * Throws a RangeError for the same points as `nearestLakeWithDistance`.
 */
export function inCoverage(
  point: LngLat,
  coverage: readonly { geometry: Polygon | MultiPolygon }[],
): boolean {
  const position = checkedPosition(point)
  return coverage.some((c) => booleanPointInPolygon(position, c.geometry))
}

/**
 * Inclusive bbox test: a point on an edge or corner counts as inside, mirroring the pipeline's
 * `inBbox` in `scripts/lib/config.ts`. `bbox` is `[west, south, east, north]`. Plain
 * comparisons, no geometry, so it needs no turf call. A non-finite coordinate is never inside.
 */
export function inBbox(point: LngLat, bbox: readonly [number, number, number, number]): boolean {
  const [lng, lat] = point
  const [west, south, east, north] = bbox
  return lng >= west && lng <= east && lat >= south && lat <= north
}

/** A fresh mutable `[lng, lat]` for turf, after checking the point is a finite in-range position. */
function checkedPosition(point: LngLat): [number, number] {
  const [lng, lat] = Array.isArray(point) ? point : [Number.NaN, Number.NaN]
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) {
    throw new RangeError(
      `lake distance: point must be [lng, lat] with finite longitude in −180..180 and latitude in −90..90, ` +
        `got ${describePoint(point)}`,
    )
  }
  return [lng, lat]
}

/** The point for an error message, keeping NaN and Infinity visible (JSON would print null). */
function describePoint(point: unknown): string {
  return Array.isArray(point) ? `[${point.map((v) => String(v)).join(', ')}]` : String(point)
}

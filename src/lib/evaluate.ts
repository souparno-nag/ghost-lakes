// Place evaluation (ghost-map Requirements 4.1–4.6): one selected place -> the facts the panel
// selector and the result card need. Pure: no IO, no map code, no DOM.
//
// It computes nothing of its own. Distances come from the Geo_Module (`geo.ts`, the same code the
// pipeline's `data:check` uses through `scripts/lib/distance.ts`) and the verdict from
// `verdict.ts`, combined exactly as `scripts/lib/presets.ts` does, so the app and `data:check`
// always agree. Positions are [lng, lat] in EPSG:4326; distances are metres.

import type { CityCoverage, CityData, CityLake } from './data.ts'
import {
  inBbox,
  inCoverage,
  nearestLakeWithDistance,
  type DistanceLake,
  type LngLat,
  type NearestLakeResult,
} from './geo.ts'
import { verdictFor, type Verdict } from './verdict.ts'

export interface PlaceEvaluation<L extends DistanceLake = CityLake> {
  /** True when the place lies inside the City_Config bbox (edges count as inside). */
  inBbox: boolean
  /** True when the place lies inside (or on the edge of) at least one coverage polygon. */
  inCoverage: boolean
  /** Unrounded Lake_Distance in metres, or null when no lakes are traced. */
  distanceM: number | null
  /** The nearest traced lake and its distance, or null when no lakes are traced. */
  nearest: NearestLakeResult<L> | null
  /** The verdict from `verdictFor`. */
  verdict: Verdict
}

/** What `evaluatePlace` reads from the city data. Generic so tests can pass bare lakes. */
export interface EvaluationData<L extends DistanceLake = CityLake> {
  lakes: readonly L[]
  coverage: readonly Pick<CityCoverage, 'geometry'>[]
  bbox: CityData['bbox']
}

/**
 * Evaluate one place. The nearest lake is reported even outside the coverage or the bbox; the
 * verdict is `not-traced` there, and `selectPanel` decides what to show.
 */
export function evaluatePlace<L extends DistanceLake = CityLake>(
  point: LngLat,
  { lakes, coverage, bbox }: EvaluationData<L>,
): PlaceEvaluation<L> {
  const covered = inCoverage(point, coverage)
  const nearest = nearestLakeWithDistance(point, lakes)
  const distanceM = nearest?.distanceM ?? null
  return {
    inBbox: inBbox(point, bbox),
    inCoverage: covered,
    distanceM,
    nearest,
    verdict: verdictFor({ inCoverage: covered, distanceM }),
  }
}

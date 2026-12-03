// The six JSON Output_Files of one city, serialised and ready to write (Requirements 2.5, 3.11,
// 7.1, 9.1, 9.2, 10, 11.1, 11.2, 11.5 to 11.7). Pure: no IO. `scripts/build-data.ts` writes the
// result into `public/data/.tmp-<city>/`; tests can call it directly to compare bytes.
//
// Order: lakes, flood points and drains are sorted here with `FEATURE_SORT_KEYS`, so the bytes do
// not depend on the order the pipeline produced them in. Overlays (year then id) and coverage
// (overlay order, then file order) have no sort key of their own and keep the pipeline order,
// which is already deterministic.

import { coverageToFeatureCollection, lakesToFeatureCollection } from './lakes.ts'
import { FEATURE_SORT_KEYS, KEY_ORDERS, sortFeatures, stableStringify } from './serialize.ts'
import { drainsToFeatureCollection, floodPointsToFeatureCollection } from './source-layers.ts'
import type { CityStats, CleanCoverage, CleanLake, Drain, FloodPoint, OverlayResult } from './types.ts'

/** Everything a successful pipeline run produced for one city. */
export interface CityOutputs {
  overlays: readonly OverlayResult[]
  lakes: readonly CleanLake[]
  coverage: readonly CleanCoverage[]
  floodPoints: readonly FloodPoint[]
  drains: readonly Drain[]
  stats: CityStats
}

/** One Output_File: its name inside the Output_Directory and its exact text. */
export interface OutputFile {
  name: string
  content: string
}

/** The JSON Output_File names, in the order `buildOutputFiles` returns them. */
export const OUTPUT_FILE_NAMES = [
  'overlays.json',
  'lakes.geojson',
  'coverage.geojson',
  'flood-points.geojson',
  'drains.geojson',
  'stats.json',
] as const

/**
 * The six JSON Output_Files for one city, each serialised with `stableStringify` and its declared
 * key order. The same input always gives the same bytes. Flood points and drains are written even
 * when empty (11.2). Throws (from `stableStringify` or `sortFeatures`) on schema drift or duplicate
 * feature ids, which are programmer errors.
 */
export function buildOutputFiles(outputs: CityOutputs): OutputFile[] {
  const lakes = lakesToFeatureCollection(outputs.lakes)
  const floodPoints = floodPointsToFeatureCollection(outputs.floodPoints)
  const drains = drainsToFeatureCollection(outputs.drains)
  const contents: Record<(typeof OUTPUT_FILE_NAMES)[number], string> = {
    'overlays.json': stableStringify(outputs.overlays, KEY_ORDERS.overlays),
    'lakes.geojson': stableStringify(
      { ...lakes, features: sortFeatures(lakes.features, FEATURE_SORT_KEYS.lakes) },
      KEY_ORDERS.lakes,
    ),
    'coverage.geojson': stableStringify(coverageToFeatureCollection(outputs.coverage), KEY_ORDERS.coverage),
    'flood-points.geojson': stableStringify(
      { ...floodPoints, features: sortFeatures(floodPoints.features, FEATURE_SORT_KEYS.floodPoints) },
      KEY_ORDERS.floodPoints,
    ),
    'drains.geojson': stableStringify(
      { ...drains, features: sortFeatures(drains.features, FEATURE_SORT_KEYS.drains) },
      KEY_ORDERS.drains,
    ),
    'stats.json': stableStringify(outputs.stats, KEY_ORDERS.stats),
  }
  return OUTPUT_FILE_NAMES.map((name) => ({ name, content: contents[name] }))
}

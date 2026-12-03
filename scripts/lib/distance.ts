// Lake_Distance (Requirement 8 of data-pipeline; ghost-map Requirements 13.8, 13.9): re-export only.
// The single implementation lives in src/lib/geo.ts so the app and the pipeline can never disagree.
// Kept so existing pipeline code and tests import from here unchanged (ghost-map Requirement 13.10).
export { lakeDistanceM, nearestLake, nearestLakeWithDistance } from '../../src/lib/geo.ts'
export type { DistanceLake, LngLat, NearestLakeResult } from '../../src/lib/geo.ts'

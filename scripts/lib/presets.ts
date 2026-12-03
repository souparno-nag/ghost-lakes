// Preset verdicts for `npm run data:check`: what the app would say for each preset in the city
// config, so a maintainer can confirm the presets show the verdicts they were chosen for.
// Pure: no IO. Distances come from the shared Lake_Distance (distance.ts) and verdicts from the
// app's own verdict rules (src/lib/verdict.ts).

import { booleanPointInPolygon } from '@turf/turf'
import { verdictFor, type Verdict } from '../../src/lib/verdict.ts'
import { nearestLakeWithDistance } from './distance.ts'
import type { CityConfig, CleanCoverage, CleanLake } from './types.ts'

export interface PresetVerdict {
  name: string
  lngLat: [number, number]
  inCoverage: boolean
  verdict: Verdict
  /** The nearest traced lake, or null when no lakes are traced. Reported even outside coverage. */
  nearestLake: Pick<CleanLake, 'id' | 'name' | 'existsToday'> | null
  /** Unrounded Lake_Distance in metres, or null when no lakes are traced. */
  distanceM: number | null
}

/** True when `point` lies inside (or on the edge of) at least one coverage polygon. */
export function inCoverage(point: [number, number], coverage: readonly CleanCoverage[]): boolean {
  return coverage.some((c) => booleanPointInPolygon(point, c.geometry))
}

/** One row per preset, in config order. */
export function presetVerdicts(
  presets: CityConfig['presets'],
  lakes: readonly CleanLake[],
  coverage: readonly CleanCoverage[],
): PresetVerdict[] {
  return presets.map(({ name, lngLat }) => {
    const covered = inCoverage(lngLat, coverage)
    const nearest = nearestLakeWithDistance(lngLat, lakes)
    const distanceM = nearest?.distanceM ?? null
    return {
      name,
      lngLat,
      inCoverage: covered,
      verdict: verdictFor({ inCoverage: covered, distanceM }),
      nearestLake:
        nearest === null
          ? null
          : { id: nearest.lake.id, name: nearest.lake.name, existsToday: nearest.lake.existsToday },
      distanceM,
    }
  })
}

/**
 * One plain line for the terminal, e.g.
 * `Sree Kanteerava Stadium [77.5926610, 12.9693497]: On a former lake bed. Nearest: Sampangi Tank (bangalore-blr-1914-004), 0.0 m.`
 * The unrounded distance (one decimal) is printed alongside the verdict so presets near the
 * 100 m line can be checked; the app itself shows only the rounded "about N m".
 */
export function describePresetVerdict(p: PresetVerdict): string {
  const where = `[${p.lngLat[0].toFixed(7)}, ${p.lngLat[1].toFixed(7)}]`
  const shown = p.verdict.distanceText === null ? '' : ` (${p.verdict.distanceText})`
  let nearest = 'no traced lakes'
  if (p.nearestLake !== null && p.distanceM !== null) {
    const lakeName = p.nearestLake.name ?? 'unnamed lake'
    const today = p.nearestLake.existsToday ? ', still a lake today' : ''
    nearest = `Nearest: ${lakeName} (${p.nearestLake.id}${today}), ${p.distanceM.toFixed(1)} m`
  }
  return `${p.name} ${where}: ${p.verdict.label}${shown}. ${nearest}.`
}

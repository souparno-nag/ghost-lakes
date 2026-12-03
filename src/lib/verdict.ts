// Verdict logic: the single source of truth for what the app says about a place
// (.kiro/steering/geo-conventions.md). Pure: no IO, no map code. Both the app's result card and
// `npm run data:check` use it, so the two can never disagree.
//
// The rules, in order:
// 1. Outside every traced coverage polygon -> "not-traced". The app must never say "not near"
//    for a place nobody has checked.
// 2. Lake distance 0 (inside a lake polygon, or on its edge) -> "on".
// 3. 0 < distance <= 100 m -> "near". The comparison uses the unrounded distance.
// 4. distance > 100 m -> "not-near".
// The distance itself comes from the caller (the pipeline's Lake_Distance, Requirement 8).

/** Distance at or below which a place counts as near a traced lake, in metres. */
export const NEAR_THRESHOLD_M = 100

/** Displayed distances are rounded to this step, in metres, and prefixed "about". */
export const DISPLAY_STEP_M = 10

export type VerdictKind = 'on' | 'near' | 'not-near' | 'not-traced'

export interface VerdictInput {
  /** True when the point lies inside at least one coverage polygon (edges count as inside). */
  inCoverage: boolean
  /** Unrounded Lake_Distance in metres, or null when no lakes are traced. */
  distanceM: number | null
}

export interface Verdict {
  kind: VerdictKind
  /** The plain headline shown to the reader. */
  label: string
  /**
   * Display text for the distance, e.g. "about 30 m", for "near" and "not-near" only. Null for
   * "on" (the distance is 0) and "not-traced" (no distance is claimed).
   */
  distanceText: string | null
}

const LABELS: Record<VerdictKind, string> = {
  on: 'On a former lake bed',
  near: 'Near a former lake bed',
  'not-near': 'Not near a traced former lake',
  'not-traced': "We haven't traced old maps for this area yet",
}

/**
 * The verdict for one place. Throws a RangeError for a negative or non-finite distance, which
 * no Lake_Distance can produce.
 */
export function verdictFor({ inCoverage, distanceM }: VerdictInput): Verdict {
  if (distanceM !== null && !(Number.isFinite(distanceM) && distanceM >= 0)) {
    throw new RangeError(`verdictFor: distance must be a finite number >= 0, got ${String(distanceM)}`)
  }
  if (!inCoverage) return make('not-traced', null)
  // Inside the coverage with no traced lakes at all: nothing was found near this place.
  if (distanceM === null) return make('not-near', null)
  if (distanceM === 0) return make('on', null)
  return make(distanceM <= NEAR_THRESHOLD_M ? 'near' : 'not-near', distanceText(distanceM))
}

/**
 * "about N m" with N rounded to the nearest 10 m. A positive distance never shows as
 * "about 0 m": anything under 5 m shows as "about 10 m", because 0 would read as "on".
 */
export function distanceText(distanceM: number): string {
  if (!(Number.isFinite(distanceM) && distanceM > 0)) {
    throw new RangeError(`distanceText: distance must be a finite number > 0, got ${String(distanceM)}`)
  }
  const rounded = Math.max(DISPLAY_STEP_M, Math.round(distanceM / DISPLAY_STEP_M) * DISPLAY_STEP_M)
  return `about ${rounded} m`
}

function make(kind: VerdictKind, text: string | null): Verdict {
  return { kind, label: LABELS[kind], distanceText: text }
}

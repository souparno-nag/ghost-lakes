// Time_Slider steps (Requirement 7). Pure: no DOM, no map, no network.
// The same "earliest available overlay" rule also feeds the loading copy (Requirement 10.10),
// so both helpers share one filter and live together here.

import type { OldMapOverlay, OverlayResult } from '../../cities/types.ts'

export const TODAY_STEP_ID = 'today'

/** Native range increment used between discrete map steps. */
export const SLIDER_INCREMENT = 0.01

/** Nearest valid step index for a continuous slider position. */
export function nearestStepIndex(position: number, stepCount: number): number {
  if (stepCount < 1) return 0
  return Math.max(0, Math.min(stepCount - 1, Math.round(position)))
}

export interface SliderStep {
  /** `'today'` for the present-day view, otherwise the overlay `id`. */
  id: string
  /** "Today", or `"{year} · {title}"` from the matching City_Config `oldMaps` entry. */
  label: string
  /** The overlay to show, or `null` for the today step. */
  overlay: OverlayResult | null
}

interface DatedOverlay {
  overlay: OverlayResult
  oldMap: OldMapOverlay
}

/**
 * Available overlays joined to their `oldMaps` entry, oldest first (ties by `id`, so the
 * order never depends on input order). Dropped: `available: false`, no matching `oldMaps`
 * entry, and an "available" entry with no image or corners, which could not be drawn.
 */
function availableOverlaysOldestFirst(
  overlays: readonly OverlayResult[],
  oldMaps: readonly OldMapOverlay[],
): DatedOverlay[] {
  const byId = new Map(oldMaps.map((m) => [m.id, m]))
  const dated: DatedOverlay[] = []
  for (const overlay of overlays) {
    if (!overlay.available || overlay.image === null || overlay.coordinates === null) continue
    const oldMap = byId.get(overlay.id)
    if (oldMap === undefined) continue
    dated.push({ overlay, oldMap })
  }
  return dated.sort(
    (a, b) =>
      a.oldMap.year - b.oldMap.year ||
      (a.overlay.id < b.overlay.id ? -1 : a.overlay.id > b.overlay.id ? 1 : 0),
  )
}

/** A `today` step first, then one step per drawable available overlay, oldest first. */
export function sliderSteps(
  overlays: readonly OverlayResult[],
  oldMaps: readonly OldMapOverlay[],
): SliderStep[] {
  const today: SliderStep = { id: TODAY_STEP_ID, label: 'Today', overlay: null }
  return [
    today,
    ...availableOverlaysOldestFirst(overlays, oldMaps).map(({ overlay, oldMap }) => ({
      id: overlay.id,
      label: `${oldMap.year} · ${oldMap.title}`,
      overlay,
    })),
  ]
}

/** The `oldMaps` year of the Earliest_Available_Overlay, or `null` when none is available. */
export function earliestAvailableOverlayYear(
  overlays: readonly OverlayResult[],
  oldMaps: readonly OldMapOverlay[],
): number | null {
  return availableOverlaysOldestFirst(overlays, oldMaps)[0]?.oldMap.year ?? null
}

import type { SliderStep } from './steps.ts'

/** Historical year printed at the final available scrubber step. */
export function historicalYear(steps: readonly SliderStep[]): number | null {
  const label = steps.at(-1)?.label ?? ''
  const match = /^(\d{4})\b/.exec(label)
  return match ? Number(match[1]) : null
}

/** Calendar year shown by the rolling visual readout at a continuous thumb position. */
export function yearAtPosition(
  position: number,
  maximum: number,
  todayYear: number,
  oldYear: number,
): number {
  if (maximum <= 0) return todayYear
  const progress = Math.max(0, Math.min(1, position / maximum))
  return Math.round(todayYear + (oldYear - todayYear) * progress)
}

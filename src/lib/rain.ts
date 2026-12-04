// Pure rain classification and Open-Meteo response parsing. No network, DOM or display copy.

export const RAIN_CATEGORY_ORDER = ['none', 'light', 'moderate', 'heavy'] as const
export type RainCategory = (typeof RAIN_CATEGORY_ORDER)[number]

export const RAIN_THRESHOLDS_MM = {
  light: 2.5,
  moderate: 15.6,
  heavy: 64.5,
} as const

export interface RainDay {
  date: string
  precipitationMm: number
  category: RainCategory
}

export type RainParseResult =
  | { ok: true; days: readonly [RainDay, RainDay, RainDay] }
  | { ok: false }

/** Classifies a daily total using the IMD category boundaries requested by the product. */
export function classifyRainfall(precipitationMm: number): RainCategory {
  if (precipitationMm < RAIN_THRESHOLDS_MM.light) return 'none'
  if (precipitationMm < RAIN_THRESHOLDS_MM.moderate) return 'light'
  if (precipitationMm < RAIN_THRESHOLDS_MM.heavy) return 'moderate'
  return 'heavy'
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

/** Parses unknown API data without throwing. Invalid or incomplete bodies return an error result. */
export function parseRainForecast(body: unknown): RainParseResult {
  if (typeof body !== 'object' || body === null || !('daily' in body)) return { ok: false }
  const daily = body.daily
  if (typeof daily !== 'object' || daily === null) return { ok: false }
  if (!('time' in daily) || !('precipitation_sum' in daily)) return { ok: false }
  const times = daily.time
  const totals = daily.precipitation_sum
  if (!Array.isArray(times) || !Array.isArray(totals) || times.length < 3 || totals.length < 3) {
    return { ok: false }
  }

  const days: RainDay[] = []
  for (let index = 0; index < 3; index += 1) {
    const date = times[index]
    const precipitationMm = totals[index]
    if (
      !isIsoDate(date) ||
      typeof precipitationMm !== 'number' ||
      !Number.isFinite(precipitationMm) ||
      precipitationMm < 0
    ) {
      return { ok: false }
    }
    days.push({ date, precipitationMm, category: classifyRainfall(precipitationMm) })
  }

  return { ok: true, days: days as [RainDay, RainDay, RainDay] }
}

export function hasHeavyRain(days: readonly RainDay[]): boolean {
  return days.some((day) => day.category === 'heavy')
}

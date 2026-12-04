import type { LngLat } from '../../lib/geo.ts'
import { parseRainForecast, type RainDay } from '../../lib/rain.ts'

export const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
export const RAIN_FORECAST_TIMEOUT_MS = 10_000
export const RAIN_CACHE_TTL_MS = 30 * 60 * 1_000
export const DEMO_RAIN_MM = [12, 48, 92] as const

export type RainForecastState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; days: readonly [RainDay, RainDay, RainDay]; simulated: boolean }
  | { kind: 'error' }

interface CacheEntry {
  storedAt: number
  days: readonly [RainDay, RainDay, RainDay]
}

const forecastCache = new Map<string, CacheEntry>()

export interface RainForecastOptions {
  demo?: boolean
  fetchImpl?: typeof fetch
  now?: number
  signal?: AbortSignal
}

/** The cache key is deliberately coarser than the selected marker location. */
export function rainPlaceKey([lng, lat]: LngLat): string {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`
}

export function buildRainForecastUrl([lng, lat]: LngLat): string {
  const url = new URL(OPEN_METEO_FORECAST_URL)
  url.searchParams.set('latitude', String(lat))
  url.searchParams.set('longitude', String(lng))
  url.searchParams.set('daily', 'precipitation_sum')
  url.searchParams.set('forecast_days', '3')
  url.searchParams.set('timezone', 'Asia/Kolkata')
  return url.toString()
}

export function isRainDemoMode(search?: string): boolean {
  const query = search ?? (typeof window === 'undefined' ? '' : window.location.search)
  return new URLSearchParams(query).get('rain') === 'demo'
}

function kolkataDateStrings(now: number): [string, string, string] {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(now))
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ''
  const start = new Date(`${part('year')}-${part('month')}-${part('day')}T00:00:00Z`)
  const dates = [0, 1, 2].map((offset) => {
    const date = new Date(start)
    date.setUTCDate(date.getUTCDate() + offset)
    return date.toISOString().slice(0, 10)
  })
  return dates as [string, string, string]
}

export function demoRainForecast(now = Date.now()): RainForecastState {
  const parsed = parseRainForecast({
    daily: { time: kolkataDateStrings(now), precipitation_sum: [...DEMO_RAIN_MM] },
  })
  return parsed.ok ? { kind: 'ready', days: parsed.days, simulated: true } : { kind: 'error' }
}

/** Test helper and a safe way to discard stale in-memory entries after configuration changes. */
export function clearRainForecastCache(): void {
  forecastCache.clear()
}

/** Fetches one selected place. It never throws and caches successful parsed results only. */
export async function loadRainForecast(
  lngLat: LngLat,
  options: RainForecastOptions = {},
): Promise<RainForecastState> {
  const now = options.now ?? Date.now()
  if (options.demo) return demoRainForecast(now)

  const key = rainPlaceKey(lngLat)
  const cached = forecastCache.get(key)
  if (cached && now - cached.storedAt < RAIN_CACHE_TTL_MS) {
    return { kind: 'ready', days: cached.days, simulated: false }
  }

  const timeoutController = new AbortController()
  const onAbort = () => timeoutController.abort()
  options.signal?.addEventListener('abort', onAbort, { once: true })
  const timeout = setTimeout(() => timeoutController.abort(), RAIN_FORECAST_TIMEOUT_MS)

  try {
    const response = await (options.fetchImpl ?? fetch)(buildRainForecastUrl(lngLat), {
      signal: timeoutController.signal,
    })
    if (!response.ok) return { kind: 'error' }
    const parsed = parseRainForecast(await response.json())
    if (!parsed.ok) return { kind: 'error' }
    forecastCache.set(key, { storedAt: now, days: parsed.days })
    return { kind: 'ready', days: parsed.days, simulated: false }
  } catch {
    return { kind: 'error' }
  } finally {
    clearTimeout(timeout)
    options.signal?.removeEventListener('abort', onAbort)
  }
}

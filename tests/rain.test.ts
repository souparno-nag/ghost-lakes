import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { RainStrip } from '../src/features/rain/RainStrip.tsx'
import { RAIN_COPY } from '../src/features/rain/format.ts'
import {
  DEMO_RAIN_MM,
  RAIN_CACHE_TTL_MS,
  RAIN_FORECAST_TIMEOUT_MS,
  buildRainForecastUrl,
  clearRainForecastCache,
  isRainDemoMode,
  loadRainForecast,
} from '../src/features/rain/rainForecast.ts'
import { classifyRainfall, parseRainForecast } from '../src/lib/rain.ts'

const demoNow = Date.parse('2026-12-04T06:00:00Z')

describe('rain classification and parsing', () => {
  it('uses the requested category boundaries', () => {
    expect(classifyRainfall(0)).toBe('none')
    expect(classifyRainfall(2.49)).toBe('none')
    expect(classifyRainfall(2.5)).toBe('light')
    expect(classifyRainfall(15.5)).toBe('light')
    expect(classifyRainfall(15.6)).toBe('moderate')
    expect(classifyRainfall(64.4)).toBe('moderate')
    expect(classifyRainfall(64.5)).toBe('heavy')
  })

  it('returns an error result for incomplete or invalid API data', () => {
    expect(parseRainForecast(null)).toEqual({ ok: false })
    expect(parseRainForecast({ daily: { time: [], precipitation_sum: [] } })).toEqual({ ok: false })
    expect(
      parseRainForecast({
        daily: {
          time: ['2026-12-04', 'bad-date', '2026-12-06'],
          precipitation_sum: [12, 48, 92],
        },
      }),
    ).toEqual({ ok: false })
  })
})

describe('forecast request and demo mode', () => {
  it('builds the exact 3-day Open-Meteo query with latitude before longitude', () => {
    const url = new URL(buildRainForecastUrl([77.6, 12.97]))
    expect(`${url.origin}${url.pathname}`).toBe('https://api.open-meteo.com/v1/forecast')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      latitude: '12.97',
      longitude: '77.6',
      daily: 'precipitation_sum',
      forecast_days: '3',
      timezone: 'Asia/Kolkata',
    })
  })

  it('recognises only ?rain=demo', () => {
    expect(isRainDemoMode('?rain=demo')).toBe(true)
    expect(isRainDemoMode('?rain=real')).toBe(false)
    expect(isRainDemoMode('')).toBe(false)
  })

  it('uses fixed demo totals without making a network call', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    const result = await loadRainForecast([77.6, 12.97], {
      demo: true,
      now: demoNow,
      fetchImpl,
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(result.kind).toBe('ready')
    if (result.kind !== 'ready') throw new Error('expected ready demo forecast')
    expect(result.simulated).toBe(true)
    expect(result.days.map((day) => day.precipitationMm)).toEqual(DEMO_RAIN_MM)
    expect(result.days.map((day) => day.category)).toEqual(['light', 'moderate', 'heavy'])
  })

  it('caches successful results for 30 minutes by coordinates rounded to 2 decimals', async () => {
    clearRainForecastCache()
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          daily: {
            time: ['2026-12-04', '2026-12-05', '2026-12-06'],
            precipitation_sum: [1, 2, 3],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    ) as typeof fetch

    await loadRainForecast([77.6001, 12.9701], { fetchImpl, now: 0 })
    await loadRainForecast([77.604, 12.974], { fetchImpl, now: RAIN_CACHE_TTL_MS - 1 })
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    await loadRainForecast([77.604, 12.974], { fetchImpl, now: RAIN_CACHE_TTL_MS })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('returns an error and aborts a request after 10 seconds', async () => {
    vi.useFakeTimers()
    try {
      let requestSignal: AbortSignal | undefined
      const fetchImpl = vi.fn((_input: string | URL | Request, init?: RequestInit) => {
        requestSignal = init?.signal ?? undefined
        return new Promise<Response>((_resolve, reject) => {
          requestSignal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        })
      }) as typeof fetch
      const pending = loadRainForecast([77.7, 12.8], { fetchImpl, now: 1 })
      await vi.advanceTimersByTimeAsync(RAIN_FORECAST_TIMEOUT_MS)
      await expect(pending).resolves.toEqual({ kind: 'error' })
      expect(requestSignal?.aborted).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('rain strip copy', () => {
  it('shows the demo label, totals, categories and heavy-rain note', async () => {
    const forecast = await loadRainForecast([77.6, 12.97], { demo: true, now: demoNow })
    const html = renderToStaticMarkup(createElement(RainStrip, { forecast }))
    expect(html).toContain(RAIN_COPY.demoLabel)
    expect(html).toContain('12 mm')
    expect(html).toContain('48 mm')
    expect(html).toContain('92 mm')
    expect(html).toContain(RAIN_COPY.heavyNote)
  })

  it('replaces the Open-Meteo line in demo mode and keeps the official IMD link', async () => {
    const forecast = await loadRainForecast([77.6, 12.97], { demo: true, now: demoNow })
    const html = renderToStaticMarkup(createElement(RainStrip, { forecast }))
    expect(html).toContain(RAIN_COPY.demoSourceLabel)
    expect(html).not.toContain(RAIN_COPY.sourceLabel)
    expect(html).toContain(RAIN_COPY.officialLabel)
    expect(html).toContain(RAIN_COPY.officialUrl)
  })

  it('shows the required error line and keeps the official forecast link available', () => {
    const html = renderToStaticMarkup(createElement(RainStrip, { forecast: { kind: 'error' } }))
    expect(html).toContain('The weather spirits aren&#x27;t answering right now.')
    expect(html).toContain(RAIN_COPY.officialLabel)
    expect(html).toContain(RAIN_COPY.officialUrl)
  })

  it('keeps every rain message free of banned claims', () => {
    const copy = Object.values(RAIN_COPY).join(' ')
    expect(copy).not.toMatch(/will flood|\bunsafe\b|\billegal\b|encroach/i)
  })
})

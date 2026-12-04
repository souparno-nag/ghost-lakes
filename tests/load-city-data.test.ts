// Example tests for the City_Data_Loader IO in src/map/loadCityData.ts
// (ghost-map Requirements 2.1, 2.3, 2.6, 2.7). `fetch` is injected as a tiny in-memory file
// server built from inline city files, so no network is used.

import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CityConfig } from '../src/cities/types.ts'
import { cityFileUrl, loadCityData } from '../src/map/loadCityData.ts'

const config: CityConfig = {
  id: 'testcity',
  name: 'Test City',
  center: [77.6, 12.97],
  zoom: 13,
  bbox: [77.5, 12.9, 77.7, 13.05],
  oldMaps: [],
  presets: [],
  dataPath: 'data/testcity',
}

const square = {
  type: 'Polygon',
  coordinates: [
    [
      [77.59, 12.96],
      [77.61, 12.96],
      [77.61, 12.98],
      [77.59, 12.98],
      [77.59, 12.96],
    ],
  ],
}

const files: Record<string, unknown> = {
  'overlays.json': [],
  'lakes.geojson': {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          id: 'testcity-a-001',
          name: null,
          sourceMap: 'a',
          sourceYear: 1914,
          confidence: 'high',
          areaM2: 1000,
          existsToday: false,
        },
        geometry: square,
      },
    ],
  },
  'coverage.geojson': {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: { sourceMap: 'a', sourceYear: 1914 }, geometry: square }],
  },
  'stats.json': {
    lakesTraced: 1,
    floodPoints: 0,
    floodPointsWithin100m: 0,
    shareWithin100m: null,
    headlineAvailable: false,
    method: 'Traced by hand.',
    sources: [],
  },
}

type Route = (file: string, signal: AbortSignal) => Promise<Response>

/** A fetch that serves `/base/data/testcity/<file>` through `route`, honouring abort. */
function fakeFetch(route: Route) {
  const requested: string[] = []
  const fn = ((input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requested.push(url)
    const signal = init?.signal ?? new AbortController().signal
    const file = url.replace('/base/data/testcity/', '')
    return new Promise<Response>((resolve, reject) => {
      const onAbort = () => reject(new DOMException('aborted', 'AbortError'))
      if (signal.aborted) return onAbort()
      signal.addEventListener('abort', onAbort, { once: true })
      route(file, signal).then(resolve, reject)
    })
  }) as typeof fetch
  return { fn, requested }
}

const serveAll: Route = async (file) =>
  file in files ? new Response(JSON.stringify(files[file])) : new Response('', { status: 404 })

afterEach(() => {
  vi.useRealTimers()
})

describe('cityFileUrl', () => {
  it('joins the base URL, dataPath and file name', () => {
    expect(cityFileUrl('/', 'data/bangalore', 'stats.json')).toBe('/data/bangalore/stats.json')
    expect(cityFileUrl('/ghost-lakes/', 'data/bangalore', 'lakes.geojson')).toBe(
      '/ghost-lakes/data/bangalore/lakes.geojson',
    )
  })

  it('tolerates a base without a trailing slash and a dataPath with stray slashes', () => {
    expect(cityFileUrl('/ghost-lakes', '/data/bangalore/', 'overlays.json')).toBe(
      '/ghost-lakes/data/bangalore/overlays.json',
    )
  })
})

describe('loadCityData', () => {
  it('requests the four files under the base URL and dataPath and returns parsed data', async () => {
    const { fn, requested } = fakeFetch(serveAll)
    const result = await loadCityData(config, { baseUrl: '/base/', fetchFn: fn })
    expect(requested.sort()).toEqual([
      '/base/data/testcity/coverage.geojson',
      '/base/data/testcity/lakes.geojson',
      '/base/data/testcity/overlays.json',
      '/base/data/testcity/stats.json',
    ])
    expect(result.kind).toBe('ready')
    if (result.kind !== 'ready') return
    expect(result.data.config).toBe(config)
    expect(result.data.lakes).toHaveLength(1)
    expect(result.data.lakes[0].name).toBeNull()
    expect(result.data.coverage).toHaveLength(1)
    expect(result.data.bbox).toEqual(config.bbox)
  })

  it('reports an HTTP error naming the file', async () => {
    const { fn } = fakeFetch((file, signal) =>
      file === 'lakes.geojson' ? Promise.resolve(new Response('', { status: 404 })) : serveAll(file, signal),
    )
    const result = await loadCityData(config, { baseUrl: '/base/', fetchFn: fn })
    expect(result).toEqual({ kind: 'error', file: 'lakes.geojson', reason: 'lakes.geojson returned HTTP 404' })
  })

  it('reports a network error and a non-JSON body naming the file', async () => {
    const network = fakeFetch((file, signal) =>
      file === 'stats.json' ? Promise.reject(new TypeError('Failed to fetch')) : serveAll(file, signal),
    )
    expect(await loadCityData(config, { baseUrl: '/base/', fetchFn: network.fn })).toMatchObject({
      kind: 'error',
      file: 'stats.json',
    })

    const garbled = fakeFetch((file, signal) =>
      file === 'overlays.json' ? Promise.resolve(new Response('<html>')) : serveAll(file, signal),
    )
    expect(await loadCityData(config, { baseUrl: '/base/', fetchFn: garbled.fn })).toEqual({
      kind: 'error',
      file: 'overlays.json',
      reason: 'overlays.json is not valid JSON',
    })
  })

  it('reports parsed overlays before slower sibling files finish', async () => {
    let releaseSiblings!: () => void
    const siblings = new Promise<void>((resolve) => {
      releaseSiblings = resolve
    })
    const loaded: string[] = []
    const { fn } = fakeFetch(async (file, signal) => {
      if (file !== 'overlays.json') await siblings
      return serveAll(file, signal)
    })
    const pending = loadCityData(config, {
      baseUrl: '/base/',
      fetchFn: fn,
      onFileLoaded: (file) => loaded.push(file),
    })
    await vi.waitFor(() => expect(loaded).toContain('overlays.json'))
    expect(loaded).toEqual(['overlays.json'])
    releaseSiblings()
    expect((await pending).kind).toBe('ready')
  })
  it('passes a shape-validation failure through from parseCityData', async () => {
    const { fn } = fakeFetch((file, signal) =>
      file === 'stats.json' ? Promise.resolve(new Response('{"lakesTraced":"eleven"}')) : serveAll(file, signal),
    )
    const result = await loadCityData(config, { baseUrl: '/base/', fetchFn: fn })
    expect(result.kind).toBe('error')
    if (result.kind !== 'error') return
    expect(result.file).toBe('stats.json')
    expect(result.reason.startsWith('stats.json')).toBe(true)
  })

  it('fails with a timeout error when the files never arrive', async () => {
    vi.useFakeTimers()
    const { fn } = fakeFetch(() => new Promise<Response>(() => {}))
    const pending = loadCityData(config, { baseUrl: '/base/', fetchFn: fn, timeoutMs: 5000 })
    await vi.advanceTimersByTimeAsync(5000)
    expect(await pending).toEqual({
      kind: 'error',
      file: null,
      reason: 'city data did not load within 5000 ms',
    })
  })

  it('returns aborted, not an error, when the caller aborts mid-load', async () => {
    const controller = new AbortController()
    const { fn } = fakeFetch(() => new Promise<Response>(() => {}))
    const pending = loadCityData(config, { baseUrl: '/base/', fetchFn: fn, signal: controller.signal })
    controller.abort()
    expect(await pending).toEqual({ kind: 'aborted' })
  })

  it('loads again on a second call after a failure (the retry path)', async () => {
    let fail = true
    const { fn } = fakeFetch((file, signal) =>
      fail ? Promise.resolve(new Response('', { status: 503 })) : serveAll(file, signal),
    )
    expect((await loadCityData(config, { baseUrl: '/base/', fetchFn: fn })).kind).toBe('error')
    fail = false
    expect((await loadCityData(config, { baseUrl: '/base/', fetchFn: fn })).kind).toBe('ready')
  })
})

// City_Data_Loader IO (ghost-map Requirements 2.1, 2.3, 2.6, 2.7). Fetches the four pipeline
// outputs from the Active_City's `dataPath`, then hands the parsed JSON to the pure
// `parseCityData`. No validation rules live here; this file only does fetching, timeouts and
// abort handling, so the React hook stays a thin state wrapper. No React and no `import.meta`,
// so tests can call it directly with an injected `fetch`.

import type { CityConfig } from '../cities/types.ts'
import { parseCityData, type CityData, type CityDataFile, type RawCityFiles } from '../lib/data.ts'

/** How long the whole four-file load may take before it counts as failed. */
export const DATA_TIMEOUT_MS = 15000

export const CITY_DATA_FILES = {
  overlays: 'overlays.json',
  lakes: 'lakes.geojson',
  coverage: 'coverage.geojson',
  stats: 'stats.json',
} as const satisfies Record<keyof RawCityFiles, CityDataFile>

export type LoadCityDataResult =
  | { kind: 'ready'; data: CityData }
  | { kind: 'error'; file: CityDataFile | null; reason: string }
  /** The caller's signal fired (e.g. the component unmounted); nothing to show. */
  | { kind: 'aborted' }

export interface LoadCityDataOptions {
  /** Site base URL ending in `/`, e.g. Vite's `import.meta.env.BASE_URL`. */
  baseUrl: string
  fetchFn?: typeof fetch
  signal?: AbortSignal
  timeoutMs?: number
  /** Called immediately after one file parses, before sibling requests need to finish. */
  onFileLoaded?: (file: CityDataFile, json: unknown) => void
}

/** URL of one city data file: `{baseUrl}{dataPath}/{file}`, tolerant of stray slashes. */
export function cityFileUrl(baseUrl: string, dataPath: string, file: CityDataFile): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  const path = dataPath.replace(/^\/+|\/+$/g, '')
  return `${base}${path}/${file}`
}

class FileLoadError extends Error {
  readonly file: CityDataFile
  constructor(file: CityDataFile, reason: string) {
    super(reason)
    this.file = file
  }
}

export async function loadCityData(
  config: CityConfig,
  { baseUrl, fetchFn = fetch, signal, timeoutMs = DATA_TIMEOUT_MS, onFileLoaded }: LoadCityDataOptions,
): Promise<LoadCityDataResult> {
  if (signal?.aborted) return { kind: 'aborted' }

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const onOuterAbort = () => controller.abort()
  signal?.addEventListener('abort', onOuterAbort, { once: true })

  const fetchJson = async (file: CityDataFile): Promise<unknown> => {
    let response: Response
    try {
      response = await fetchFn(cityFileUrl(baseUrl, config.dataPath, file), {
        signal: controller.signal,
      })
    } catch {
      throw new FileLoadError(file, `${file} could not be fetched`)
    }
    if (!response.ok) throw new FileLoadError(file, `${file} returned HTTP ${response.status}`)
    let json: unknown
    try {
      json = (await response.json()) as unknown
    } catch {
      if (controller.signal.aborted) throw new FileLoadError(file, `${file} could not be fetched`)
      throw new FileLoadError(file, `${file} is not valid JSON`)
    }
    onFileLoaded?.(file, json)
    return json
  }

  try {
    const [overlays, lakes, coverage, stats] = await Promise.all([
      fetchJson(CITY_DATA_FILES.overlays),
      fetchJson(CITY_DATA_FILES.lakes),
      fetchJson(CITY_DATA_FILES.coverage),
      fetchJson(CITY_DATA_FILES.stats),
    ])
    const parsed = parseCityData(config, { overlays, lakes, coverage, stats })
    if (signal?.aborted) return { kind: 'aborted' }
    return parsed.ok
      ? { kind: 'ready', data: parsed.data }
      : { kind: 'error', file: parsed.file, reason: parsed.reason }
  } catch (err) {
    if (signal?.aborted) return { kind: 'aborted' }
    if (timedOut) {
      return { kind: 'error', file: null, reason: `city data did not load within ${timeoutMs} ms` }
    }
    if (err instanceof FileLoadError) return { kind: 'error', file: err.file, reason: err.message }
    throw err
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onOuterAbort)
    // Cancel any sibling request still in flight after the first failure.
    controller.abort()
  }
}

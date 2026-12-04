// React wrapper around `loadCityData` (ghost-map Requirements 2.1, 2.3, 2.6, 2.7).
// Exposes loading | ready | error plus a `retry` that refetches. Holds no business rules:
// which System_State a failure becomes is decided by `selectPanel` from this state and the
// online flag.

import { useCallback, useEffect, useState } from 'react'
import type { CityConfig } from '../cities/types.ts'
import type { CityData, CityDataFile } from '../lib/data.ts'
import { CITY_DATA_FILES, loadCityData } from './loadCityData.ts'
import { preloadOldMapImages } from './preloadOldMaps.ts'

export type CityDataState =
  | { kind: 'loading' }
  | { kind: 'ready'; city: CityData }
  | { kind: 'error'; file: CityDataFile | null; reason: string }

export type CityDataLoad = CityDataState & { retry: () => void }

interface Settled {
  config: CityConfig
  attempt: number
  state: Exclude<CityDataState, { kind: 'loading' }>
}

export function useCityData(config: CityConfig): CityDataLoad {
  const [attempt, setAttempt] = useState(0)
  const [settled, setSettled] = useState<Settled | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    loadCityData(config, {
      baseUrl: import.meta.env.BASE_URL,
      signal: controller.signal,
      onFileLoaded: (file, json) => {
        if (file === CITY_DATA_FILES.overlays) {
          preloadOldMapImages(json, config, import.meta.env.BASE_URL, () => new Image())
        }
      },
    })
      .then((result) => {
        if (result.kind === 'aborted') return
        setSettled({
          config,
          attempt,
          state:
            result.kind === 'ready'
              ? { kind: 'ready', city: result.data }
              : { kind: 'error', file: result.file, reason: result.reason },
        })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setSettled({
          config,
          attempt,
          state: { kind: 'error', file: null, reason: String(err) },
        })
      })
    return () => controller.abort()
  }, [config, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  // A result belongs to one config and one attempt; anything older means a load is in flight.
  const current =
    settled && settled.config === config && settled.attempt === attempt
      ? settled.state
      : ({ kind: 'loading' } as const)
  return { ...current, retry }
}

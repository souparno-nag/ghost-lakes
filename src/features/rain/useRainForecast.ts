import { useEffect, useState } from 'react'
import type { LngLat } from '../../lib/geo.ts'
import {
  isRainDemoMode,
  loadRainForecast,
  rainPlaceKey,
  type RainForecastState,
} from './rainForecast.ts'

interface KeyedState {
  key: string
  forecast: RainForecastState
}

/** Runs only when the selected coordinates change; map camera movement is not an input. */
export function useRainForecast(selected: LngLat | null): RainForecastState {
  const selectedKey = selected ? rainPlaceKey(selected) : null
  const [state, setState] = useState<KeyedState | null>(null)

  useEffect(() => {
    if (!selected || !selectedKey) return
    const controller = new AbortController()
    void loadRainForecast(selected, {
      demo: isRainDemoMode(),
      signal: controller.signal,
    }).then((forecast) => {
      if (!controller.signal.aborted) setState({ key: selectedKey, forecast })
    })
    return () => controller.abort()
  }, [selected, selectedKey])

  if (!selectedKey) return { kind: 'idle' }
  if (state?.key !== selectedKey) return { kind: 'loading' }
  return state.forecast
}

// Thin React wrapper around `createSearchController` (ghost-map Requirements 3.2–3.5, 3.8,
// 3.11, 3.13). Every submit, disable, timeout and retry rule lives in `searchController.ts`.
// The online flag comes from `useOnlineStatus` via the caller, so this hook never reads
// `navigator` itself.
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { LngLat } from '../lib/geo.ts'
import type { Bbox } from '../lib/search.ts'
import {
  canSubmit,
  createSearchController,
  type SearchState,
  type SubmitResult,
} from './searchController.ts'

export interface NominatimSearchOptions {
  bbox: Bbox
  online: boolean
  /** Receives the first result's `[lng, lat]`; the caller sets the Selected_Place (origin 'search'). */
  onResult: (lngLat: LngLat) => void
}

export interface NominatimSearch extends SearchState {
  canSubmit: boolean
  setText: (text: string) => void
  submit: () => SubmitResult
  retry: () => SubmitResult
  clearFailure: () => void
}

export function useNominatimSearch({ bbox, online, onResult }: NominatimSearchOptions): NominatimSearch {
  const [controller] = useState(() =>
    createSearchController({ bbox: () => bbox, isOnline: () => online, onResult }),
  )

  // Hand the controller the latest props; it reads them only at submit time.
  useEffect(() => {
    controller.setOptions({ bbox: () => bbox, isOnline: () => online, onResult })
  }, [controller, bbox, online, onResult])

  // Abort any in-flight request on unmount. The controller survives StrictMode's re-run.
  useEffect(() => () => controller.dispose(), [controller])

  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState)

  return {
    ...state,
    canSubmit: canSubmit(state),
    setText: controller.setText,
    submit: controller.submit,
    retry: controller.retry,
    clearFailure: controller.clearFailure,
  }
}

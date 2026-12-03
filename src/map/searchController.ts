// Address_Search IO and timing (ghost-map Requirements 3.2–3.5, 3.8, 3.11, 3.13), with no React
// and no DOM. `useNominatimSearch` is a thin wrapper around `createSearchController`, the same
// split as `mapController.ts` and `loadCityData.ts`, so tests drive the submit disable, the
// timeout and retry with fake timers and an injected `fetch`.
//
// Rules owned here:
// - A request goes out only from `submit()` or `retry()`, never from `setText()` (no per-keystroke
//   query, Requirement 3.2).
// - Sending a request disables submission for `SUBMIT_COOLDOWN_MS` from the moment it is sent, so
//   at most one request per second leaves (Requirements 3.3, 3.4). Enter and the button both go
//   through `submit()`, so both are blocked.
// - While the online flag is false, `submit()` sends nothing and reports `blocked-offline`
//   (Requirement 3.8). The flag is read through `isOnline`, supplied by the caller from
//   `useOnlineStatus`; this module never reads `navigator`.
// - Network errors and a response slower than `SEARCH_TIMEOUT_MS` are `unreachable`; anything
//   else is classified by the pure `classifyNominatimResponse`.
// - The search text lives only in this object's memory: it is never stored, logged or put in the
//   app's URL (Requirement 3.13). It leaves the browser only as the Nominatim `q` parameter.
import type { SearchFailure } from '../lib/panel.ts'
import type { LngLat } from '../lib/geo.ts'
import { buildNominatimUrl, classifyNominatimResponse, type Bbox } from '../lib/search.ts'

/** Search_Timeout: the longest a Nominatim request may take before it counts as failed. */
export const SEARCH_TIMEOUT_MS = 10000
/** How long submission stays disabled after a request is sent (Nominatim: max 1 request/s). */
export const SUBMIT_COOLDOWN_MS = 1000

export interface SearchState {
  /** The current search box text. */
  text: string
  /** A request is in flight. */
  pending: boolean
  /** Submission is disabled because a request was sent less than 1 s ago. */
  coolingDown: boolean
  /** The latest unresolved search failure, cleared by a result or `clearFailure()`. */
  failure: SearchFailure | null
}

export type SubmitResult =
  /** A request was sent. */
  | 'sent'
  /** Offline: nothing was sent and the failure is `blocked-offline`. */
  | 'blocked-offline'
  /** Refused: inside the 1 s disable, or the text is blank. Nothing changed. */
  | 'ignored'

export interface SearchControllerOptions {
  bbox: () => Bbox
  isOnline: () => boolean
  /** Called with the first result's `[lng, lat]`; the caller sets the Selected_Place. */
  onResult: (lngLat: LngLat) => void
  fetchFn?: typeof fetch
  timeoutMs?: number
  cooldownMs?: number
}

export interface SearchController {
  getState(): SearchState
  /** Subscribe to state changes; returns an unsubscribe function. */
  subscribe(listener: () => void): () => void
  setText(text: string): void
  /** Submit the current text (Enter or the Search_Submit_Control). */
  submit(): SubmitResult
  /** Resubmit the current text under exactly the same rules as `submit()` (Requirement 3.11). */
  retry(): SubmitResult
  /** Replace the `bbox`, `isOnline` and `onResult` callbacks (the hook passes fresh props). */
  setOptions(options: Pick<SearchControllerOptions, 'bbox' | 'isOnline' | 'onResult'>): void
  /** Forget the current failure, e.g. when a preset or map click picks a place. */
  clearFailure(): void
  /** Abort any in-flight request and stop timers. The controller stays usable afterwards. */
  dispose(): void
}

/** Pure: whether submission is currently allowed. */
export function canSubmit(state: SearchState): boolean {
  return !state.coolingDown && state.text.trim() !== ''
}

export function createSearchController({
  bbox: initialBbox,
  isOnline: initialIsOnline,
  onResult: initialOnResult,
  fetchFn,
  timeoutMs = SEARCH_TIMEOUT_MS,
  cooldownMs = SUBMIT_COOLDOWN_MS,
}: SearchControllerOptions): SearchController {
  let bbox = initialBbox
  let isOnline = initialIsOnline
  let onResult = initialOnResult
  let state: SearchState = { text: '', pending: false, coolingDown: false, failure: null }
  const listeners = new Set<() => void>()
  let cooldownTimer: ReturnType<typeof setTimeout> | null = null
  let inFlight: AbortController | null = null
  let requestId = 0

  const update = (patch: Partial<SearchState>) => {
    state = { ...state, ...patch }
    for (const listener of listeners) listener()
  }

  const finish = (id: number, patch: Partial<SearchState>) => {
    // A newer request, or dispose(), superseded this one: drop its outcome.
    if (id !== requestId) return
    inFlight = null
    update({ pending: false, ...patch })
  }

  const send = async (text: string, id: number, controller: AbortController) => {
    const doFetch = fetchFn ?? fetch
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    try {
      const response = await doFetch(buildNominatimUrl(text, bbox()), {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      })
      let body: unknown = null
      if (response.status === 200) {
        try {
          body = (await response.json()) as unknown
        } catch {
          body = null // classified as unreachable below
        }
      }
      if (controller.signal.aborted && !timedOut) return
      if (timedOut) {
        finish(id, { failure: 'unreachable' })
        return
      }
      const outcome = classifyNominatimResponse(response.status, body)
      if (outcome.kind === 'result') {
        if (id !== requestId) return
        finish(id, { failure: null })
        onResult(outcome.lngLat)
      } else {
        finish(id, { failure: outcome.kind })
      }
    } catch {
      // Abort by a newer request or dispose(): finish() drops it. Timeout or network error:
      // the service could not be reached.
      finish(id, { failure: 'unreachable' })
    } finally {
      clearTimeout(timer)
    }
  }

  const submit = (): SubmitResult => {
    if (!canSubmit(state)) return 'ignored'
    if (!isOnline()) {
      update({ failure: 'blocked-offline' })
      return 'blocked-offline'
    }
    const text = state.text
    inFlight?.abort()
    const controller = new AbortController()
    inFlight = controller
    const id = ++requestId
    if (cooldownTimer !== null) clearTimeout(cooldownTimer)
    cooldownTimer = setTimeout(() => {
      cooldownTimer = null
      update({ coolingDown: false })
    }, cooldownMs)
    update({ pending: true, coolingDown: true })
    void send(text, id, controller)
    return 'sent'
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setText(text) {
      if (text !== state.text) update({ text })
    },
    submit,
    retry: submit,
    setOptions(options) {
      bbox = options.bbox
      isOnline = options.isOnline
      onResult = options.onResult
    },
    clearFailure() {
      if (state.failure !== null) update({ failure: null })
    },
    dispose() {
      requestId++
      inFlight?.abort()
      inFlight = null
      if (cooldownTimer !== null) clearTimeout(cooldownTimer)
      cooldownTimer = null
      if (state.pending || state.coolingDown) update({ pending: false, coolingDown: false })
    },
  }
}

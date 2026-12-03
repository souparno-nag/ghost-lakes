// Example tests for the Address_Search submit rules, retry and privacy (ghost-map task 6.4,
// Requirements 3.2, 3.3, 3.4, 3.8, 3.11, 3.12, 3.13, 13.7). `useNominatimSearch` is a thin wrapper
// over `createSearchController`, so the controller is driven directly with vitest fake timers and
// a recording mock `fetch`; no DOM or network is needed. Enter and the Search_Submit_Control both
// call `submit()` (see SearchBox.tsx), so one code path covers both.
import { readFileSync } from 'node:fs'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CityConfig } from '../src/cities/types.ts'
import type { LngLat } from '../src/lib/geo.ts'
import { PresetChips, type Preset } from '../src/features/search/PresetChips.tsx'
import {
  SEARCH_TIMEOUT_MS,
  SUBMIT_COOLDOWN_MS,
  canSubmit,
  createSearchController,
  type SearchController,
} from '../src/map/searchController.ts'

const config = JSON.parse(
  readFileSync(new URL('../src/cities/bangalore.json', import.meta.url), 'utf8'),
) as CityConfig

const ONE_RESULT = [{ lat: '12.9781847', lon: '77.5721851' }]

interface MockFetch {
  fn: typeof fetch
  calls: { url: string; init: RequestInit | undefined }[]
}

/** A fetch that answers every call with `status`/`body` immediately. */
function answeringFetch(status = 200, body: unknown = ONE_RESULT): MockFetch {
  const calls: MockFetch['calls'] = []
  const fn = ((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return Promise.resolve(new Response(JSON.stringify(body), { status }))
  }) as typeof fetch
  return { fn, calls }
}

/** A fetch that never answers, rejecting only when its signal aborts (a hung server). */
function hangingFetch(): MockFetch {
  const calls: MockFetch['calls'] = []
  const fn = ((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    })
  }) as typeof fetch
  return { fn, calls }
}

function setup(fetchMock: MockFetch, online = true) {
  const results: LngLat[] = []
  let isOnline = online
  const controller: SearchController = createSearchController({
    bbox: () => config.bbox,
    isOnline: () => isOnline,
    onResult: (lngLat) => results.push(lngLat),
    fetchFn: fetchMock.fn,
  })
  return {
    controller,
    results,
    setOnline: (value: boolean) => {
      isOnline = value
    },
  }
}

let controllers: SearchController[] = []
beforeEach(() => {
  vi.useFakeTimers()
  controllers = []
})
afterEach(() => {
  for (const c of controllers) c.dispose()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function track<T extends { controller: SearchController }>(s: T): T {
  controllers.push(s.controller)
  return s
}

describe('submit rules', () => {
  it('sends nothing while the visitor types', async () => {
    const f = answeringFetch()
    const { controller } = track(setup(f))
    for (const text of ['M', 'Ma', 'Maj', 'Majestic']) controller.setText(text)
    await vi.advanceTimersByTimeAsync(5000)
    expect(f.calls).toHaveLength(0)
  })

  it('sends exactly one request per submit and passes the result on as [lng, lat]', async () => {
    const f = answeringFetch()
    const { controller, results } = track(setup(f))
    controller.setText('Majestic')
    expect(controller.submit()).toBe('sent')
    await vi.advanceTimersByTimeAsync(0)
    expect(f.calls).toHaveLength(1)
    expect(new URL(f.calls[0].url).searchParams.get('q')).toBe('Majestic')
    expect(results).toEqual([[77.5721851, 12.9781847]])
    expect(controller.getState().failure).toBeNull()
    expect(controller.getState().pending).toBe(false)
  })

  it('blocks a second submit within 1 s of sending and allows it after', async () => {
    const f = answeringFetch()
    const { controller } = track(setup(f))
    controller.setText('Majestic')
    controller.submit()
    expect(controller.getState().coolingDown).toBe(true)
    expect(canSubmit(controller.getState())).toBe(false)

    await vi.advanceTimersByTimeAsync(SUBMIT_COOLDOWN_MS - 1)
    expect(controller.submit()).toBe('ignored')
    expect(f.calls).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(1)
    expect(controller.getState().coolingDown).toBe(false)
    expect(canSubmit(controller.getState())).toBe(true)
    expect(controller.submit()).toBe('sent')
    await vi.advanceTimersByTimeAsync(0)
    expect(f.calls).toHaveLength(2)
  })

  it('applies the same 1 s disable to Enter, which goes through the same submit path', async () => {
    // SearchBox's form onSubmit (fired by Enter and by the button) calls onSubmit only when
    // canSubmit is true, and onSubmit is controller.submit; both guards are checked here.
    const f = answeringFetch()
    const { controller } = track(setup(f))
    controller.setText('Majestic')
    const pressEnter = () => {
      if (canSubmit(controller.getState())) controller.submit()
    }
    pressEnter()
    pressEnter()
    await vi.advanceTimersByTimeAsync(500)
    pressEnter()
    expect(f.calls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(SUBMIT_COOLDOWN_MS)
    pressEnter()
    expect(f.calls).toHaveLength(2)
  })

  it('aborts a request after the 10 s Search_Timeout and reports unreachable', async () => {
    expect(SEARCH_TIMEOUT_MS).toBe(10000)
    const f = hangingFetch()
    const { controller, results } = track(setup(f))
    controller.setText('Majestic')
    controller.submit()

    await vi.advanceTimersByTimeAsync(SEARCH_TIMEOUT_MS - 1)
    expect(controller.getState().pending).toBe(true)
    expect(f.calls[0].init?.signal?.aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    expect(f.calls[0].init?.signal?.aborted).toBe(true)
    expect(controller.getState().pending).toBe(false)
    expect(controller.getState().failure).toBe('unreachable')
    expect(results).toHaveLength(0)
  })

  it('reports a network error as unreachable', async () => {
    const fn = (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch
    const { controller } = track(setup({ fn, calls: [] }))
    controller.setText('Majestic')
    controller.submit()
    await vi.advanceTimersByTimeAsync(0)
    expect(controller.getState().failure).toBe('unreachable')
  })
})

describe('retry', () => {
  it('resubmits the current text under the same rules, including the 1 s disable', async () => {
    const f = answeringFetch(429, [])
    const { controller } = track(setup(f))
    controller.setText('Majestic')
    controller.submit()
    await vi.advanceTimersByTimeAsync(0)
    expect(controller.getState().failure).toBe('rate-limited')

    // Still inside the 1 s disable: retry is refused like a submit.
    expect(controller.retry()).toBe('ignored')
    expect(f.calls).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(SUBMIT_COOLDOWN_MS)
    expect(controller.retry()).toBe('sent')
    expect(controller.getState().coolingDown).toBe(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(f.calls).toHaveLength(2)
    expect(f.calls[1].url).toBe(f.calls[0].url)

    // And the retry itself starts a fresh disable.
    expect(controller.retry()).toBe('ignored')
    expect(f.calls).toHaveLength(2)
  })
})

describe('offline', () => {
  it('sends no request while offline and reports blocked-offline', async () => {
    const f = answeringFetch()
    const { controller } = track(setup(f, false))
    controller.setText('Majestic')
    expect(controller.submit()).toBe('blocked-offline')
    expect(controller.retry()).toBe('blocked-offline')
    await vi.advanceTimersByTimeAsync(SEARCH_TIMEOUT_MS)
    expect(f.calls).toHaveLength(0)
    expect(controller.getState().failure).toBe('blocked-offline')
    expect(controller.getState().pending).toBe(false)
  })

  it('sends again once the connection returns', async () => {
    const f = answeringFetch()
    const { controller, setOnline } = track(setup(f, false))
    controller.setText('Majestic')
    controller.submit()
    setOnline(true)
    expect(controller.retry()).toBe('sent')
    await vi.advanceTimersByTimeAsync(0)
    expect(f.calls).toHaveLength(1)
    expect(controller.getState().failure).toBeNull()
  })
})

describe('privacy', () => {
  it('never writes the search text to storage, the URL or the console', async () => {
    const SECRET = 'Flat 4B, 12 Secret Lane'
    const writes: string[] = []
    const recordingStorage = (): Storage => {
      const data = new Map<string, string>()
      return {
        get length() {
          return data.size
        },
        clear: () => data.clear(),
        getItem: (k) => data.get(k) ?? null,
        key: (i) => [...data.keys()][i] ?? null,
        removeItem: (k) => void data.delete(k),
        setItem: (k, v) => {
          writes.push(`${k}=${v}`)
          data.set(k, v)
        },
      }
    }
    const fakeLocation = { href: 'https://ghost-lakes.example/', hash: '', search: '', pathname: '/' }
    const historyWrites: unknown[] = []
    vi.stubGlobal('localStorage', recordingStorage())
    vi.stubGlobal('sessionStorage', recordingStorage())
    vi.stubGlobal('location', fakeLocation)
    vi.stubGlobal('history', {
      pushState: (...args: unknown[]) => historyWrites.push(args),
      replaceState: (...args: unknown[]) => historyWrites.push(args),
    })
    const consoleCalls: unknown[][] = []
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        consoleCalls.push(args)
      })
    }

    // Exercise every path: success, failure, timeout, retry, offline block.
    for (const f of [answeringFetch(), answeringFetch(200, []), answeringFetch(500, null), hangingFetch()]) {
      const { controller, setOnline } = track(setup(f))
      controller.setText(SECRET)
      controller.submit()
      await vi.advanceTimersByTimeAsync(SEARCH_TIMEOUT_MS)
      controller.retry()
      setOnline(false)
      await vi.advanceTimersByTimeAsync(SUBMIT_COOLDOWN_MS)
      controller.submit()
      await vi.advanceTimersByTimeAsync(SEARCH_TIMEOUT_MS)
      // The text leaves only as Nominatim's q parameter.
      expect(f.calls.length).toBeGreaterThan(0)
      for (const call of f.calls) {
        const url = new URL(call.url)
        expect(url.origin).toBe('https://nominatim.openstreetmap.org')
        expect(url.searchParams.get('q')).toBe(SECRET)
      }
    }

    expect(writes).toEqual([])
    expect(historyWrites).toEqual([])
    expect(fakeLocation).toEqual({ href: 'https://ghost-lakes.example/', hash: '', search: '', pathname: '/' })
    expect(JSON.stringify(consoleCalls)).not.toContain('Secret Lane')
  })
})

describe('preset chips', () => {
  /** Find the chip buttons in PresetChips' element tree without a DOM. */
  function chipButtons(tree: ReactElement): { onClick: () => void }[] {
    const ul = tree as ReactElement<{ children: ReactElement<{ children: ReactElement }>[] }>
    return ul.props.children.map((li) => li.props.children.props as { onClick: () => void })
  }

  it('a preset tap hands its lngLat to the caller and issues no request, even offline', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const f = answeringFetch()
    const { controller } = track(setup(f, false))
    const selected: Preset[] = []
    const tree = PresetChips({ presets: config.presets, onSelect: (p) => selected.push(p) })
    expect(tree).not.toBeNull()
    const buttons = chipButtons(tree as ReactElement)
    expect(buttons).toHaveLength(config.presets.length)

    buttons[0].onClick()
    await vi.advanceTimersByTimeAsync(SEARCH_TIMEOUT_MS)
    expect(selected).toEqual([config.presets[0]])
    expect(selected[0].lngLat).toEqual([77.5721851, 12.9781847])
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(f.calls).toHaveLength(0)
    expect(controller.getState().failure).toBeNull()
  })
})

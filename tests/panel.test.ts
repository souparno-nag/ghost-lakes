// Example tests for `selectPanel` precedence (ghost-map task 5.4).
// Requirements 2.4, 2.5, 3.6, 3.7, 3.9, 3.10, 5.7, 10.3, 10.5, 10.8, 13.7, 14.4.
// PlaceEvaluation objects are built inline; verdicts come from the real `verdictFor`.
import { describe, expect, it } from 'vitest'
import type { Polygon } from 'geojson'
import { selectPanel, type PanelInput, type SearchFailure } from '../src/lib/panel.ts'
import type { PlaceEvaluation } from '../src/lib/evaluate.ts'
import type { DistanceLake } from '../src/lib/geo.ts'
import { verdictFor } from '../src/lib/verdict.ts'
import { TRACE_GUIDE_ACTION, type SystemStateId } from '../src/content/states.ts'

const lakeGeometry: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [77.599, 12.969],
      [77.601, 12.969],
      [77.601, 12.971],
      [77.599, 12.971],
      [77.599, 12.969],
    ],
  ],
}
const lake: DistanceLake = { id: 'lake-a', geometry: lakeGeometry }

function evaluation(opts: {
  inBbox?: boolean
  inCoverage?: boolean
  distanceM?: number | null
}): PlaceEvaluation<DistanceLake> {
  const inBbox = opts.inBbox ?? true
  const inCoverage = opts.inCoverage ?? true
  const distanceM = opts.distanceM === undefined ? 40 : opts.distanceM
  return {
    inBbox,
    inCoverage,
    distanceM,
    nearest: distanceM === null ? null : { lake, distanceM },
    verdict: verdictFor({ inCoverage, distanceM }),
  }
}

const base: PanelInput<DistanceLake> = {
  online: true,
  data: 'ready',
  search: null,
  hasSelection: true,
  evaluation: evaluation({}),
}

function input(overrides: Partial<PanelInput<DistanceLake>>): PanelInput<DistanceLake> {
  return { ...base, ...overrides }
}

function expectState(
  panel: ReturnType<typeof selectPanel>,
  state: SystemStateId,
  retryTarget: 'data' | 'search' | null,
) {
  expect(panel.kind).toBe('state')
  if (panel.kind !== 'state') return
  expect(panel.state).toBe(state)
  expect(panel.retryTarget).toBe(retryTarget)
}

describe('selectPanel: data loading and failure', () => {
  it('loading wins over everything and offers no Next_Action', () => {
    for (const online of [true, false]) {
      const panel = selectPanel(input({ data: 'loading', online, search: 'rate-limited', evaluation: null }))
      expectState(panel, 'loading', null)
      if (panel.kind === 'state') expect(panel.nextActions).toEqual([])
    }
  })

  it('a data failure while online is data-unavailable with a data retry', () => {
    const panel = selectPanel(input({ data: 'failed', evaluation: null }))
    expectState(panel, 'data-unavailable', 'data')
    if (panel.kind === 'state') expect(panel.nextActions).toEqual([{ kind: 'retry' }])
  })

  it('a data failure while offline is offline with a data retry', () => {
    const panel = selectPanel(input({ data: 'failed', online: false, evaluation: null }))
    expectState(panel, 'offline', 'data')
    if (panel.kind === 'state') expect(panel.nextActions).toEqual([{ kind: 'retry' }])
  })

  it('a data failure outranks any search failure', () => {
    for (const search of ['no-results', 'rate-limited', 'unreachable', 'blocked-offline'] as const) {
      expectState(selectPanel(input({ data: 'failed', search })), 'data-unavailable', 'data')
    }
  })
})

describe('selectPanel: each search failure crossed with online status', () => {
  const expected: Record<
    SearchFailure,
    Record<'online' | 'offline', { state: SystemStateId; retry: 'search' | null }>
  > = {
    'rate-limited': {
      online: { state: 'search-rate-limited', retry: 'search' },
      offline: { state: 'search-rate-limited', retry: 'search' },
    },
    'blocked-offline': {
      online: { state: 'offline', retry: 'search' },
      offline: { state: 'offline', retry: 'search' },
    },
    unreachable: {
      online: { state: 'search-unavailable', retry: 'search' },
      offline: { state: 'offline', retry: 'search' },
    },
    'no-results': {
      online: { state: 'no-results', retry: null },
      offline: { state: 'no-results', retry: null },
    },
  }

  for (const [failure, byStatus] of Object.entries(expected) as [
    SearchFailure,
    (typeof expected)[SearchFailure],
  ][]) {
    for (const status of ['online', 'offline'] as const) {
      const { state, retry } = byStatus[status]
      it(`${failure} while ${status} gives ${state}`, () => {
        const panel = selectPanel(input({ search: failure, online: status === 'online' }))
        expectState(panel, state, retry)
      })
    }
  }

  it('search failures outrank the selection and the card', () => {
    expectState(
      selectPanel(input({ search: 'no-results', hasSelection: false, evaluation: null })),
      'no-results',
      null,
    )
  })

  it('search-unavailable offers retry and presets; rate-limited and offline offer retry', () => {
    const unavailable = selectPanel(input({ search: 'unreachable' }))
    const limited = selectPanel(input({ search: 'rate-limited' }))
    const offline = selectPanel(input({ search: 'blocked-offline' }))
    const noResults = selectPanel(input({ search: 'no-results' }))
    if (unavailable.kind === 'state')
      expect(unavailable.nextActions).toEqual([{ kind: 'retry' }, { kind: 'presets' }])
    if (limited.kind === 'state') expect(limited.nextActions).toEqual([{ kind: 'retry' }])
    if (offline.kind === 'state') expect(offline.nextActions).toEqual([{ kind: 'retry' }])
    if (noResults.kind === 'state') expect(noResults.nextActions).toEqual([{ kind: 'presets' }])
    expect([unavailable, limited, offline, noResults].every((p) => p.kind === 'state')).toBe(true)
  })
})

describe('selectPanel: the selected place', () => {
  it('no selection gives welcome with presets', () => {
    const panel = selectPanel(input({ hasSelection: false, evaluation: null }))
    expectState(panel, 'welcome', null)
    if (panel.kind === 'state') expect(panel.nextActions).toEqual([{ kind: 'presets' }])
  })

  it('a selection without an evaluation yet still gives welcome', () => {
    expectState(selectPanel(input({ hasSelection: true, evaluation: null })), 'welcome', null)
  })

  it('outside the bbox gives outside-the-city with presets, even if the verdict is answerable', () => {
    const panel = selectPanel(input({ evaluation: evaluation({ inBbox: false, inCoverage: true }) }))
    expectState(panel, 'outside-the-city', null)
    if (panel.kind === 'state') expect(panel.nextActions).toEqual([{ kind: 'presets' }])
  })

  it('outside the bbox wins over not-traced', () => {
    const panel = selectPanel(input({ evaluation: evaluation({ inBbox: false, inCoverage: false }) }))
    expectState(panel, 'outside-the-city', null)
  })

  it('inside the bbox but outside coverage gives not-traced-yet with the trace guide link', () => {
    const panel = selectPanel(input({ evaluation: evaluation({ inCoverage: false }) }))
    expectState(panel, 'not-traced-yet', null)
    if (panel.kind === 'state') expect(panel.nextActions).toEqual([TRACE_GUIDE_ACTION])
  })

  it.each([
    ['on', 0],
    ['near', 40],
    ['not-near', 450],
    ['not-near (no lakes traced)', null],
  ] as const)('a covered place whose verdict is %s gives the card', (_label, distanceM) => {
    const panel = selectPanel(input({ evaluation: evaluation({ distanceM }) }))
    expect(panel).toEqual({ kind: 'card' })
  })

  it('the card shows regardless of online status', () => {
    expect(selectPanel(input({ online: false }))).toEqual({ kind: 'card' })
  })
})

describe('selectPanel: returned actions are independent copies', () => {
  it('mutating one panel’s actions does not affect the next', () => {
    const first = selectPanel(input({ search: 'unreachable' }))
    if (first.kind === 'state') first.nextActions.length = 0
    const second = selectPanel(input({ search: 'unreachable' }))
    if (second.kind === 'state') expect(second.nextActions).toHaveLength(2)
  })
})

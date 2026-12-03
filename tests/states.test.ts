// Example tests for the exact System_State copy (ghost-map task 13.4, Requirements 10.6,
// 10.9–10.17, 13.7). Copy is compared verbatim against the requirement wording. The loading year
// and the city name come from the real Bengaluru City_Config and overlays, so a changed config
// or a renamed map is caught here. Components are called as plain functions and their element
// trees walked, so no DOM is needed.
import { readFileSync } from 'node:fs'
import type { Polygon } from 'geojson'
import { isValidElement, type ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import type { CityConfig, OverlayResult } from '../src/cities/types.ts'
import {
  LOADING_COPY_NO_YEAR,
  NEER_LABEL,
  SYSTEM_STATE_IDS,
  systemState,
  type StateContext,
} from '../src/content/states.ts'
import { ResultCard } from '../src/features/result-card/ResultCard.tsx'
import { formatResultCard } from '../src/features/result-card/format.ts'
import { NeerMark, NeerStatePanel } from '../src/features/states/NeerStatePanel.tsx'
import { earliestAvailableOverlayYear } from '../src/features/time-slider/steps.ts'
import type { CityLake } from '../src/lib/data.ts'
import { evaluatePlace } from '../src/lib/evaluate.ts'
import { selectPanel } from '../src/lib/panel.ts'

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T
}

const config = readJson<CityConfig>('../src/cities/bangalore.json')
const overlays = readJson<OverlayResult[]>('../public/data/bangalore/overlays.json')

const ctx: StateContext = {
  cityName: config.name,
  oldestOverlayYear: earliestAvailableOverlayYear(overlays, config.oldMaps),
}

const copy = (id: (typeof SYSTEM_STATE_IDS)[number], c: StateContext = ctx) => systemState(id, c).copy

describe('fixed State_Copy, verbatim from the requirements', () => {
  it.each([
    ['welcome', 'Type an address, or tap a place below, to see whether a lake once lay there.'],
    ['search-rate-limited', 'The search service needs a breather. Try again in a few seconds.'],
    ['offline', "You're offline. The ghosts will wait."],
    ['search-unavailable', "I can't reach the search service right now. Try again, or tap a place below."],
    ['data-unavailable', "The old maps didn't load. Let's try that again."],
  ] as const)('%s', (id, text) => {
    expect(copy(id)).toBe(text)
  })
})

describe('copy templated from the City_Config', () => {
  it('the Bengaluru City_Config is named "Bengaluru"', () => {
    expect(config.name).toBe('Bengaluru')
  })

  it('outside-the-city names Bengaluru', () => {
    expect(copy('outside-the-city')).toBe(
      'That spot is beyond the edges of my old maps. I only haunt Bengaluru for now.',
    )
  })

  it('not-traced-yet names Bengaluru', () => {
    expect(copy('not-traced-yet')).toBe(
      "I haven't wandered this far yet. The old maps I've traced only cover part of Bengaluru.",
    )
  })

  it('takes the city name from the context, not a literal', () => {
    const other: StateContext = { ...ctx, cityName: 'Chennai' }
    expect(copy('outside-the-city', other)).toContain('I only haunt Chennai for now.')
    expect(copy('not-traced-yet', other)).toContain('only cover part of Chennai.')
    expect(copy('outside-the-city', other)).not.toContain('Bengaluru')
  })
})

describe('loading copy', () => {
  it('reads "Summoning the 1914 map…" for the Bengaluru overlays', () => {
    expect(ctx.oldestOverlayYear).toBe(1914)
    expect(copy('loading')).toBe('Summoning the 1914 map…')
  })

  it('falls back to a yearless line when no overlay is available', () => {
    const none = overlays.map((o) => ({ ...o, available: false }))
    const year = earliestAvailableOverlayYear(none, config.oldMaps)
    expect(year).toBeNull()
    expect(copy('loading', { ...ctx, oldestOverlayYear: year })).toBe(LOADING_COPY_NO_YEAR)
    expect(LOADING_COPY_NO_YEAR).toBe('Summoning the old map…')
  })
})

describe('Next_Actions', () => {
  it('loading has none', () => {
    expect(systemState('loading', ctx).nextActions).toEqual([])
  })

  it.each(SYSTEM_STATE_IDS.filter((id) => id !== 'loading'))('%s has at least one', (id) => {
    expect(systemState(id, ctx).nextActions.length).toBeGreaterThanOrEqual(1)
  })
})

/** True when the element tree contains an element of the given component type. */
function containsType(node: ReactNode, type: unknown): boolean {
  if (Array.isArray(node)) return node.some((n) => containsType(n, type))
  if (!isValidElement<{ children?: ReactNode }>(node)) return false
  if (node.type === type) return true
  return containsType(node.props.children, type)
}

/** Every string in an element tree, including attribute values such as aria-label. */
function allStrings(node: ReactNode): string[] {
  if (typeof node === 'string' || typeof node === 'number') return [String(node)]
  if (Array.isArray(node)) return node.flatMap(allStrings)
  if (!isValidElement<Record<string, unknown>>(node)) return []
  const props = node.props
  const attrs = Object.entries(props)
    .filter(([key, value]) => key !== 'children' && typeof value === 'string')
    .map(([, value]) => value as string)
  return [...attrs, ...allStrings(props.children as ReactNode)]
}

describe('Neer appears only in system states', () => {
  const square = (lng: number, lat: number, half: number): Polygon => ({
    type: 'Polygon',
    coordinates: [
      [
        [lng - half, lat - half],
        [lng + half, lat - half],
        [lng + half, lat + half],
        [lng - half, lat + half],
        [lng - half, lat - half],
      ],
    ],
  })
  const lake: CityLake = {
    id: 'blr-1914-001',
    name: 'Test Tank',
    sourceMap: 'blr-1914',
    sourceYear: 1914,
    confidence: 'high',
    areaM2: 47000,
    existsToday: false,
    geometry: square(77.6, 12.97, 0.001),
  }
  const data = { lakes: [lake], coverage: [{ geometry: square(77.6, 12.97, 0.02) }], bbox: config.bbox }

  it.each([
    ['on', [77.6, 12.97]],
    ['near', [77.6015, 12.97]],
    ['not-near', [77.605, 12.97]],
  ] as const)('a %s verdict shows the Result_Card with no Neer', (kind, point) => {
    const evaluation = evaluatePlace(point, data)
    expect(evaluation.verdict.kind).toBe(kind)
    const panel = selectPanel({ online: true, data: 'ready', search: null, hasSelection: true, evaluation })
    expect(panel.kind).toBe('card')

    const model = formatResultCard(evaluation, config.oldMaps)
    expect(model).not.toBeNull()
    const tree = ResultCard({ model: model! })
    expect(containsType(tree, NeerMark)).toBe(false)
    expect(allStrings(tree).join(' ')).not.toContain(NEER_LABEL)
  })

  it('a system state panel does show Neer', () => {
    const tree = NeerStatePanel({
      view: systemState('welcome', ctx),
      presets: config.presets,
      onRetry: () => {},
      onPreset: () => {},
    })
    expect(containsType(tree, NeerMark)).toBe(true)
  })
})

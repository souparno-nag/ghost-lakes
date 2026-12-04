// Example tests for `formatResultCard` (ghost-map task 7.2, Requirements 5.1–5.7, 11.2, 13.7).
// Places are evaluated with the real `evaluatePlace` over one small inline lake, so the verdict
// and the "about N m" text come from the same code the app uses.
import type { Polygon } from 'geojson'
import { describe, expect, it } from 'vitest'
import type { OldMapOverlay, OverlayResult } from '../src/cities/types.ts'
import type { CityLake } from '../src/lib/data.ts'
import { evaluatePlace } from '../src/lib/evaluate.ts'
import {
  CONFIDENCE_TEXT,
  TODAY_TEXT,
  UNKNOWN_SOURCE_MAP_TITLE,
  UNNAMED_LAKE,
  formatResultCard,
  mapDistanceLabel,
} from '../src/features/result-card/format.ts'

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

const baseLake: CityLake = {
  id: 'blr-1914-001',
  name: 'Test Tank',
  sourceMap: 'blr-1914',
  sourceYear: 1914,
  confidence: 'high',
  areaM2: 47000,
  existsToday: false,
  geometry: square(77.6, 12.97, 0.001),
}

const oldMaps: OldMapOverlay[] = [
  {
    id: 'blr-1914',
    title: 'Bangalore 1914 (Survey of India)',
    year: 1914,
    scale: '1:63360',
    source: 'https://example.org/1914',
    license: 'Public domain',
    imageFile: 'x.jpg',
    worldFile: 'x.wld',
    controlPointFile: 'x.points',
    lakesFile: 'lakes.geojson',
    coverageFile: 'coverage.geojson',
  },
]

const overlays: OverlayResult[] = [
  {
    id: 'blr-1914',
    available: true,
    image: 'data/bangalore/oldmap.jpg',
    coordinates: [
      [77.58, 12.99],
      [77.62, 12.99],
      [77.62, 12.95],
      [77.58, 12.95],
    ],
    alignmentRmsM: 66,
  },
]
const coverage = [{ geometry: square(77.6, 12.97, 0.02) }]
const bbox = [77.45, 12.83, 77.79, 13.15] as const

const ON: readonly [number, number] = [77.6, 12.97]
const NEAR: readonly [number, number] = [77.6015, 12.97] // about 50 m east of the edge
const NOT_NEAR: readonly [number, number] = [77.605, 12.97] // about 430 m east of the edge
const NOT_TRACED: readonly [number, number] = [77.7, 12.97] // inside the bbox, outside coverage

function card(point: readonly [number, number], lake: Partial<CityLake> = {}, maps = oldMaps) {
  const evaluation = evaluatePlace(point, { lakes: [{ ...baseLake, ...lake }], coverage, bbox })
  return formatResultCard(evaluation, maps, overlays)
}

describe('formatResultCard: confidence and present-day phrases', () => {
  it.each([
    ['high', 'clearly drawn'],
    ['medium', 'partly visible'],
    ['low', 'faint or cut off at the map edge'],
  ] as const)('confidence %s reads "%s"', (confidence, text) => {
    expect(CONFIDENCE_TEXT[confidence]).toBe(text)
    expect(card(NEAR, { confidence })?.lake?.confidenceText).toBe(text)
  })

  it('a lake still on today\'s map reads "Still a lake today"', () => {
    expect(card(ON, { existsToday: true })?.lake?.todayText).toBe('Still a lake today')
    expect(TODAY_TEXT.stillALake).toBe('Still a lake today')
  })

  it('a lost lake reads "No longer a lake on today\'s map" and gives no reason', () => {
    const model = card(ON, { existsToday: false })
    expect(model?.lake?.todayText).toBe("No longer a lake on today's map")
    expect(TODAY_TEXT.gone).toBe("No longer a lake on today's map")
  })
})

describe('formatResultCard: lake name and source', () => {
  it('uses the printed name when there is one', () => {
    expect(card(NEAR)?.lake?.name).toBe('Test Tank')
  })

  it('a null name reads "an unnamed tank"', () => {
    expect(UNNAMED_LAKE).toBe('an unnamed tank')
    expect(card(NEAR, { name: null })?.lake?.name).toBe('an unnamed tank')
  })

  it('looks up the source map title by sourceMap and takes the year from the lake', () => {
    const lake = card(NEAR)?.lake
    expect(lake?.sourceMapTitle).toBe('Bangalore 1914 (Survey of India)')
    expect(lake?.sourceMapText).toBe('Bangalore 1914 (Survey of India)')
    expect(lake?.sourceMapText).not.toContain('(1914) (1914)')
    expect(lake?.sourceYear).toBe(1914)
  })

  it('an unknown sourceMap shows "an old map" and still keeps the lake year', () => {
    const lake = card(NEAR, { sourceMap: 'nope', sourceYear: 1955 })?.lake
    expect(UNKNOWN_SOURCE_MAP_TITLE).toBe('an old map')
    expect(lake?.sourceMapTitle).toBe('an old map')
    expect(lake?.sourceMapText).toBe('an old map (1955)')
    expect(lake?.sourceYear).toBe(1955)
  })

  it('an empty oldMaps list falls back to "an old map" without crashing', () => {
    expect(card(NEAR, {}, [])?.lake?.sourceMapTitle).toBe('an old map')
  })
})

describe('formatResultCard: verdict detail and honest precision', () => {
  it('uses the map margin of error for a point on the traced bed', () => {
    const model = card(ON)
    expect(model?.label).toBe('On a former lake bed')
    expect(model?.detailText).toBe("within the old map's margin of error of Test Tank")
    expect(model?.alignmentNote).toBe(
      'The 1914 map may be off by about 66 m, so treat this as approximate.',
    )
  })

  it('uses the map margin of error when a positive distance is less than the alignment error', () => {
    const model = card(NEAR)
    expect(model?.label).toBe('Near a former lake bed')
    expect(model?.detailText).toBe("within the old map's margin of error of Test Tank")
    expect(model?.detailText).not.toContain('about 50 m')
  })

  it('uses the rounded distance when it exceeds the alignment error', () => {
    const model = card(NOT_NEAR)
    expect(model?.label).toBe('Not near a traced former lake')
    expect(model?.detailText).toMatch(/^about \d*0 m from the edge/)
    expect(model?.alignmentNote).toBe(
      'The 1914 map may be off by about 66 m, so treat this as approximate.',
    )
  })

  it('"not-traced" returns null (the not-traced-yet state shows instead)', () => {
    expect(card(NOT_TRACED)).toBeNull()
  })

  it('"not-near" with no traced lakes has no lake block and no distance', () => {
    const evaluation = evaluatePlace<CityLake>(NEAR, { lakes: [], coverage, bbox })
    expect(formatResultCard(evaluation, oldMaps)).toEqual({
      label: 'Not near a traced former lake',
      detailText: null,
      alignmentNote: null,
      lake: null,
    })
  })
})

describe('mapDistanceLabel', () => {
  it('uses the lake name with a short margin label', () => {
    const model = card(NEAR)
    const distanceText = evaluatePlace(NEAR, { lakes: [baseLake], coverage, bbox }).verdict.distanceText
    expect(mapDistanceLabel(model, distanceText)).toBe('Test Tank · within margin')
  })

  it('uses the lake name with only the rounded distance', () => {
    const model = card(NOT_NEAR)
    const distanceText = evaluatePlace(NOT_NEAR, { lakes: [baseLake], coverage, bbox }).verdict.distanceText
    expect(mapDistanceLabel(model, distanceText)).toBe(`Test Tank · ${distanceText}`)
  })
})

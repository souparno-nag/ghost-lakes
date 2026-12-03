// Unit tests for `parseCityData` (ghost-map task 3.2, Requirements 2.1 and 2.2).
// City data comes from tests/fixtures/city/: trimmed copies of public/data/bangalore/ (4 of the
// 11 lakes, covering every confidence level, a null name and the one lake that exists today) and
// two stats.json variants, with and without the traced-data credit. The City_Config is the
// bundled src/cities/bangalore.json, which the app also imports directly.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { CityConfig } from '../src/cities/types.ts'
import { parseCityData, type CityDataFile, type RawCityFiles } from '../src/lib/data.ts'

const read = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as unknown
const fixture = (name: string): unknown => read(`./fixtures/city/${name}`)

const config = read('../src/cities/bangalore.json') as CityConfig

/** Fresh deep copies on every call, so a test can mutate its files freely. */
function files(overrides: Partial<RawCityFiles> = {}): RawCityFiles {
  return {
    overlays: fixture('overlays.json'),
    lakes: fixture('lakes.geojson'),
    coverage: fixture('coverage.geojson'),
    stats: fixture('stats.json'),
    ...overrides,
  }
}

type Json = Record<string, unknown>
const asJson = (v: unknown): Json => v as Json
const features = (fc: unknown): Json[] => asJson(fc).features as Json[]
const props = (f: Json): Json => f.properties as Json

function expectFailure(raw: RawCityFiles, file: CityDataFile): string {
  const result = parseCityData(config, raw)
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error('unreachable')
  expect(result.file).toBe(file)
  expect(result.reason.startsWith(file)).toBe(true)
  return result.reason
}

describe('parseCityData: valid fixture', () => {
  it('parses the four fixture files into typed CityData', () => {
    const result = parseCityData(config, files())
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const { data } = result

    expect(data.config).toBe(config)
    expect(data.bbox).toEqual(config.bbox)

    expect(data.overlays).toHaveLength(1)
    expect(data.overlays[0]).toMatchObject({
      id: 'blr-1914',
      available: true,
      image: 'data/bangalore/oldmap-blr-1914.jpg',
      alignmentRmsM: 66,
    })
    expect(data.overlays[0].coordinates?.[0]).toEqual([77.5612264, 12.9995215])

    expect(data.lakes.map((l) => l.id)).toEqual([
      'bangalore-blr-1914-003',
      'bangalore-blr-1914-005',
      'bangalore-blr-1914-007',
      'bangalore-blr-1914-011',
    ])
    expect(data.lakes[0]).toMatchObject({
      name: 'Ulsoor Tank',
      sourceMap: 'blr-1914',
      sourceYear: 1914,
      confidence: 'high',
      existsToday: true,
    })
    expect(data.lakes.map((l) => l.confidence)).toEqual(['high', 'high', 'medium', 'low'])
    for (const lake of data.lakes) {
      expect(lake.geometry.type).toBe('Polygon')
      expect(typeof lake.areaM2).toBe('number')
      // Flattened: no GeoJSON wrapper or extra fields.
      expect(Object.keys(lake).sort()).toEqual(
        ['areaM2', 'confidence', 'existsToday', 'geometry', 'id', 'name', 'sourceMap', 'sourceYear'],
      )
    }

    expect(data.coverage).toHaveLength(1)
    expect(data.coverage[0]).toMatchObject({ sourceMap: 'blr-1914', sourceYear: 1914 })
    expect(data.coverage[0].geometry.type).toBe('Polygon')

    expect(data.stats.lakesTraced).toBe(4)
    expect(data.stats.headlineAvailable).toBe(false)
    expect(data.stats.shareWithin100m).toBeNull()
  })

  it('keeps a null lake name as null', () => {
    const result = parseCityData(config, files())
    if (!result.ok) throw new Error(result.reason)
    const unnamed = result.data.lakes.find((l) => l.id === 'bangalore-blr-1914-007')
    expect(unnamed?.name).toBeNull()
  })

  it('parses both stats.json variants, with and without the traced-data credit', () => {
    const withCredit = parseCityData(config, files())
    const without = parseCityData(config, files({ stats: fixture('stats-no-traced-credit.json') }))
    if (!withCredit.ok) throw new Error(withCredit.reason)
    if (!without.ok) throw new Error(without.reason)

    expect(withCredit.data.stats.sources).toContainEqual({
      title: 'Traced lakes and coverage',
      source: 'https://github.com/souparno-nag/ghost-lakes/blob/main/data/LICENSE',
      license: 'CC BY 4.0',
      year: 1914,
    })
    expect(without.data.stats.sources).toHaveLength(withCredit.data.stats.sources.length - 1)
    expect(without.data.stats.sources.some((s) => s.title === 'Traced lakes and coverage')).toBe(
      false,
    )
  })
})

describe('parseCityData: load failures name the file', () => {
  it.each([
    ['overlays', 'overlays.json'],
    ['lakes', 'lakes.geojson'],
    ['coverage', 'coverage.geojson'],
    ['stats', 'stats.json'],
  ] as const)('a missing %s file fails as %s', (key, file) => {
    expectFailure(files({ [key]: undefined }), file)
    expectFailure(files({ [key]: null }), file)
  })

  it('a lake missing a required property fails naming lakes.geojson', () => {
    const lakes = fixture('lakes.geojson')
    delete props(features(lakes)[1]).sourceMap
    const reason = expectFailure(files({ lakes }), 'lakes.geojson')
    expect(reason).toContain('sourceMap')
  })

  it('a coverage feature missing sourceYear fails naming coverage.geojson', () => {
    const coverage = fixture('coverage.geojson')
    delete props(features(coverage)[0]).sourceYear
    const reason = expectFailure(files({ coverage }), 'coverage.geojson')
    expect(reason).toContain('sourceYear')
  })

  it('a property of the wrong type fails naming the file', () => {
    const lakes = fixture('lakes.geojson')
    props(features(lakes)[0]).existsToday = 'yes'
    expect(expectFailure(files({ lakes }), 'lakes.geojson')).toContain('existsToday')

    const overlays = fixture('overlays.json') as Json[]
    overlays[0].alignmentRmsM = '66'
    expect(expectFailure(files({ overlays }), 'overlays.json')).toContain('alignmentRmsM')
  })

  it('a non-polygon lake geometry fails naming lakes.geojson', () => {
    const lakes = fixture('lakes.geojson')
    features(lakes)[2].geometry = { type: 'Point', coordinates: [77.6, 12.97] }
    const reason = expectFailure(files({ lakes }), 'lakes.geojson')
    expect(reason).toContain('Polygon or MultiPolygon')
  })

  it.each([
    ['an array instead of an object', []],
    ['a string', 'not json'],
    ['sources not an array', { ...asJson(fixture('stats.json')), sources: {} }],
    ['lakesTraced not a number', { ...asJson(fixture('stats.json')), lakesTraced: '4' }],
    [
      'a source without a year',
      {
        ...asJson(fixture('stats.json')),
        sources: [{ title: 't', source: 'https://example.org', license: 'CC0' }],
      },
    ],
  ])('a malformed stats.json (%s) fails naming stats.json', (_label, stats) => {
    expectFailure(files({ stats }), 'stats.json')
  })
})

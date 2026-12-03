// Unit tests for city config loading and validation (task 1.4).
// Inline config objects only: no reads from src/cities/, data/traced/ or data/raw/.
// Positions are [lng, lat]; bbox is [west, south, east, north].

import { describe, expect, it } from 'vitest'
import { loadCityIds, parseCityArg, TEMPLATE_FILE_NAME, validateCityConfig } from '../scripts/lib/config.ts'
import type { Issue } from '../scripts/lib/result.ts'

type Obj = Record<string, unknown>

const FILE = 'src/cities/testville.json'

function makeOverlay(overrides: Obj = {}): Obj {
  return {
    id: 'tv-1914',
    title: 'Testville city map, 1914',
    year: 1914,
    scale: '1:50,000',
    source: 'https://example.org/testville-1914',
    license: 'Public domain',
    imageFile: 'data/raw/testville/testville-1914.jpg',
    worldFile: 'data/raw/testville/testville-1914.wld',
    controlPointFile: 'data/raw/testville/testville-1914.jpg.points',
    lakesFile: 'data/traced/testville/lakes-1914.geojson',
    coverageFile: 'data/traced/testville/coverage-1914.geojson',
    ...overrides,
  }
}

function makeSource(overrides: Obj = {}): Obj {
  return {
    file: 'data/raw/testville/flood-points.kml',
    title: 'Testville flood-prone points',
    source: 'https://example.org/flood-points',
    license: 'CC BY 4.0',
    ...overrides,
  }
}

function makeConfig(overrides: Obj = {}): Obj {
  return {
    id: 'testville',
    name: 'Testville',
    center: [77.6, 12.97],
    zoom: 13,
    bbox: [77.45, 12.83, 77.79, 13.15],
    oldMaps: [makeOverlay()],
    presets: [{ name: 'Old Market', lngLat: [77.57, 12.98] }],
    dataPath: 'data/testville',
    ...overrides,
  }
}

/** A copy of `obj` with `key` removed, to model a field that is absent from the JSON. */
function without(obj: Obj, key: string): Obj {
  const copy = { ...obj }
  delete copy[key]
  return copy
}

const rules = (issues: Issue[]): string[] => issues.map((i) => i.rule)

describe('loadCityIds', () => {
  it('skips the template and non-JSON files, and sorts the ids (1.3)', () => {
    expect(loadCityIds(['types.ts', TEMPLATE_FILE_NAME, 'mumbai.json', 'bangalore.json'])).toEqual([
      'bangalore',
      'mumbai',
    ])
  })

  it('skips the template when given full paths (1.3)', () => {
    expect(loadCityIds(['src/cities/_template.json', 'src/cities/bangalore.json'])).toEqual(['bangalore'])
  })

  it('returns no ids when only the template exists', () => {
    expect(loadCityIds([TEMPLATE_FILE_NAME])).toEqual([])
  })
})

describe('validateCityConfig: valid input', () => {
  it('accepts a valid config with no issues and returns its fields', () => {
    const cfg = makeConfig()
    const result = validateCityConfig(cfg, FILE)
    expect(result.issues).toEqual([])
    expect(result.value).toEqual(cfg)
  })

  it('accepts declared flood-point and drain sources', () => {
    const floodPointSource = makeSource()
    const drainSource = makeSource({ file: 'data/raw/testville/drains.kml', title: 'Testville drains' })
    const result = validateCityConfig(makeConfig({ floodPointSource, drainSource }), FILE)
    expect(result.issues).toEqual([])
    expect(result.value?.floodPointSource).toEqual(floodPointSource)
    expect(result.value?.drainSource).toEqual(drainSource)
  })
})

describe('validateCityConfig: id and file name (1.4)', () => {
  it('reports an error when the id differs from the file name', () => {
    const result = validateCityConfig(makeConfig({ id: 'mumbai' }), FILE)
    expect(result.value).toBeNull()
    expect(rules(result.issues)).toEqual(['1.4'])
    const [issue] = result.issues
    expect(issue.severity).toBe('error')
    expect(issue.cityId).toBe('testville')
    expect(issue.file).toBe(FILE)
    expect(issue.message).toContain('mumbai')
    expect(issue.message).toContain('testville')
  })
})

describe('validateCityConfig: bbox ordering (1.6)', () => {
  it.each([
    ['west > east', [77.79, 12.83, 77.45, 13.15]],
    ['west = east', [77.6, 12.83, 77.6, 13.15]],
    ['south > north', [77.45, 13.15, 77.79, 12.83]],
    ['south = north', [77.45, 12.97, 77.79, 12.97]],
  ])('reports an error when %s', (_label, bbox) => {
    const result = validateCityConfig(makeConfig({ bbox }), FILE)
    expect(result.value).toBeNull()
    expect(rules(result.issues)).toEqual(['1.6'])
    expect(result.issues[0].severity).toBe('error')
  })

  it('reports both axes when both are reversed', () => {
    const result = validateCityConfig(makeConfig({ bbox: [77.79, 13.15, 77.45, 12.83] }), FILE)
    expect(rules(result.issues)).toEqual(['1.6', '1.6'])
  })
})

describe('validateCityConfig: positions inside bbox (1.5)', () => {
  it('reports an error when the centre lies outside the bbox', () => {
    const result = validateCityConfig(makeConfig({ center: [78.5, 12.97] }), FILE)
    expect(result.value).toBeNull()
    expect(rules(result.issues)).toEqual(['1.5'])
    expect(result.issues[0].message).toContain('center')
  })

  it('notes a possible [lat, lng] swap when the swapped centre would fit', () => {
    const result = validateCityConfig(makeConfig({ center: [12.97, 77.6] }), FILE)
    expect(rules(result.issues)).toEqual(['1.5'])
    expect(result.issues[0].message).toContain('[lat, lng]')
  })

  it('reports an error naming the preset that lies outside the bbox', () => {
    const presets = [
      { name: 'Old Market', lngLat: [77.57, 12.98] },
      { name: 'Far Village', lngLat: [77.2, 12.98] },
    ]
    const result = validateCityConfig(makeConfig({ presets }), FILE)
    expect(result.value).toBeNull()
    expect(rules(result.issues)).toEqual(['1.5'])
    expect(result.issues[0].message).toContain('Far Village')
  })
})

describe('validateCityConfig: source and license (12.1)', () => {
  it.each([
    ['overlay without source', { oldMaps: [without(makeOverlay(), 'source')] }],
    ['overlay without license', { oldMaps: [without(makeOverlay(), 'license')] }],
    ['overlay with an empty source', { oldMaps: [makeOverlay({ source: '' })] }],
    ['overlay with a blank license', { oldMaps: [makeOverlay({ license: '   ' })] }],
    ['floodPointSource without source', { floodPointSource: without(makeSource(), 'source') }],
    ['floodPointSource with an empty license', { floodPointSource: makeSource({ license: '' }) }],
    ['drainSource without license', { drainSource: without(makeSource(), 'license') }],
    ['drainSource with a blank source', { drainSource: makeSource({ source: ' ' }) }],
  ])('reports an error: %s', (_label, overrides) => {
    const result = validateCityConfig(makeConfig(overrides), FILE)
    expect(result.value).toBeNull()
    expect(rules(result.issues)).toEqual(['12.1'])
    expect(result.issues[0].severity).toBe('error')
  })

  it('reports a wrong-typed source under the field-type rule, not 12.1', () => {
    const result = validateCityConfig(makeConfig({ oldMaps: [makeOverlay({ source: 42 })] }), FILE)
    expect(rules(result.issues)).toEqual(['1.2'])
  })
})

describe('parseCityArg (13.3)', () => {
  const known = ['mumbai', 'bangalore']

  it('returns the city id from "--city <id>"', () => {
    expect(parseCityArg(['--city', 'bangalore'], known)).toEqual({ value: 'bangalore', issues: [] })
  })

  it('returns the city id from "--city=<id>"', () => {
    expect(parseCityArg(['--city=mumbai'], known)).toEqual({ value: 'mumbai', issues: [] })
  })

  it.each([
    ['no arguments', []],
    ['--city with no value', ['--city']],
    ['--city followed by another flag', ['--city', '--verbose']],
    ['--city= with no value', ['--city=']],
  ])('reports an error listing the known ids for %s', (_label, argv) => {
    const result = parseCityArg(argv, known)
    expect(result.value).toBeNull()
    expect(rules(result.issues)).toEqual(['13.3'])
    expect(result.issues[0].severity).toBe('error')
    expect(result.issues[0].message).toContain('bangalore, mumbai')
  })

  it('reports an error naming the unknown city and listing the known ids', () => {
    const result = parseCityArg(['--city', 'paris'], known)
    expect(result.value).toBeNull()
    expect(rules(result.issues)).toEqual(['13.3'])
    expect(result.issues[0].message).toContain('paris')
    expect(result.issues[0].message).toContain('bangalore, mumbai')
  })
})

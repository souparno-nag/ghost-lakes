// Unit tests for the lakes.geojson order (Requirement 3.11) and the lakes and coverage output
// converters (Requirements 7.1, 11.1). Inline objects only: no reads from data/traced/ or data/raw/.

import { describe, expect, it } from 'vitest'
import { coverageToFeatureCollection, lakesToFeatureCollection, sortLakes } from '../scripts/lib/lakes.ts'
import type { CleanCoverage, CleanLake } from '../scripts/lib/types.ts'
import type { MultiPolygon, Polygon } from 'geojson'

const square: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [77.58, 12.97],
      [77.59, 12.97],
      [77.59, 12.98],
      [77.58, 12.98],
      [77.58, 12.97],
    ],
  ],
}

const twoSquares: MultiPolygon = {
  type: 'MultiPolygon',
  coordinates: [square.coordinates, square.coordinates.map((ring) => ring.map(([lng, lat]) => [lng + 0.02, lat]))],
}

function lake(overrides: Partial<CleanLake> = {}): CleanLake {
  return {
    id: 'bangalore-blr-1914-001',
    name: 'Dharmambudhi Tank',
    sourceMap: 'blr-1914',
    sourceYear: 1914,
    confidence: 'high',
    areaM2: 1_177_000,
    existsToday: false,
    geometry: square,
    ...overrides,
  }
}

const LAKE_KEYS = ['id', 'name', 'sourceMap', 'sourceYear', 'confidence', 'areaM2', 'existsToday']

describe('sortLakes', () => {
  const ids = (lakes: { id: string }[]): string[] => lakes.map((l) => l.id)

  it('orders by ascending sourceYear, then id', () => {
    const sorted = sortLakes([
      { id: 'bangalore-blr-1955-001', sourceYear: 1955 },
      { id: 'bangalore-blr-1914-002', sourceYear: 1914 },
      { id: 'bangalore-blr-1914-001', sourceYear: 1914 },
    ])
    expect(ids(sorted)).toEqual(['bangalore-blr-1914-001', 'bangalore-blr-1914-002', 'bangalore-blr-1955-001'])
  })

  it('sorts by year before id, even when the ids sort the other way', () => {
    const sorted = sortLakes([
      { id: 'a-1955-001', sourceYear: 1955 },
      { id: 'z-1914-001', sourceYear: 1914 },
    ])
    expect(ids(sorted)).toEqual(['z-1914-001', 'a-1955-001'])
  })

  it('compares ids by code unit, not locale', () => {
    const sorted = sortLakes([
      { id: 'a-001', sourceYear: 1914 },
      { id: 'B-001', sourceYear: 1914 },
    ])
    expect(ids(sorted)).toEqual(['B-001', 'a-001'])
  })

  it('returns a new array and leaves the input order untouched', () => {
    const input = [
      { id: 'b', sourceYear: 1914 },
      { id: 'a', sourceYear: 1914 },
    ]
    const sorted = sortLakes(input)
    expect(sorted).not.toBe(input)
    expect(ids(input)).toEqual(['b', 'a'])
  })
})

describe('lakesToFeatureCollection', () => {
  it('writes one Feature per lake with the Requirement 11.1 properties in a fixed order', () => {
    const fc = lakesToFeatureCollection([lake()])
    expect(fc.type).toBe('FeatureCollection')
    expect(fc.features).toHaveLength(1)
    const [feature] = fc.features
    expect(Object.keys(feature)).toEqual(['type', 'properties', 'geometry'])
    expect(Object.keys(feature.properties)).toEqual(LAKE_KEYS)
    expect(feature.properties).toEqual({
      id: 'bangalore-blr-1914-001',
      name: 'Dharmambudhi Tank',
      sourceMap: 'blr-1914',
      sourceYear: 1914,
      confidence: 'high',
      areaM2: 1_177_000,
      existsToday: false,
    })
    expect(feature.geometry).toEqual(square)
  })

  it('keeps the same key order whatever order the input object was built in', () => {
    const shuffled = {
      geometry: square,
      existsToday: true,
      areaM2: 5,
      confidence: 'low',
      sourceYear: 1914,
      sourceMap: 'blr-1914',
      name: null,
      id: 'bangalore-blr-1914-011',
    } satisfies CleanLake
    const [feature] = lakesToFeatureCollection([shuffled]).features
    expect(Object.keys(feature.properties)).toEqual(LAKE_KEYS)
    expect(feature.properties.name).toBeNull()
    expect(feature.properties.existsToday).toBe(true)
  })

  it('writes the geometry as type then coordinates only, and drops extra members such as bbox', () => {
    const withBbox = { bbox: [77.58, 12.97, 77.59, 12.98], coordinates: square.coordinates, type: 'Polygon' } as Polygon
    const [feature] = lakesToFeatureCollection([lake({ geometry: withBbox })]).features
    expect(Object.keys(feature.geometry)).toEqual(['type', 'coordinates'])
    expect(feature.geometry).toEqual(square)
  })

  it('keeps MultiPolygon geometry and the input order of lakes', () => {
    const fc = lakesToFeatureCollection([
      lake({ id: 'bangalore-blr-1914-002', geometry: twoSquares }),
      lake({ id: 'bangalore-blr-1914-001' }),
    ])
    expect(fc.features.map((f) => f.properties.id)).toEqual(['bangalore-blr-1914-002', 'bangalore-blr-1914-001'])
    expect(fc.features[0].geometry).toEqual(twoSquares)
  })

  it('writes an empty FeatureCollection for no lakes', () => {
    expect(lakesToFeatureCollection([])).toEqual({ type: 'FeatureCollection', features: [] })
  })

  it('does not change its input', () => {
    const input = [lake()]
    const before = structuredClone(input)
    lakesToFeatureCollection(input)
    expect(input).toEqual(before)
  })
})

describe('coverageToFeatureCollection', () => {
  const area = (overrides: Partial<CleanCoverage> = {}): CleanCoverage => ({
    sourceMap: 'blr-1914',
    sourceYear: 1914,
    geometry: square,
    ...overrides,
  })

  it('writes one Feature per coverage polygon with sourceMap then sourceYear (Requirement 7.1)', () => {
    const fc = coverageToFeatureCollection([area()])
    expect(fc.type).toBe('FeatureCollection')
    const [feature] = fc.features
    expect(Object.keys(feature)).toEqual(['type', 'properties', 'geometry'])
    expect(Object.keys(feature.properties)).toEqual(['sourceMap', 'sourceYear'])
    expect(feature.properties).toEqual({ sourceMap: 'blr-1914', sourceYear: 1914 })
    expect(feature.geometry).toEqual(square)
  })

  it('keeps the input order and MultiPolygon geometry', () => {
    const fc = coverageToFeatureCollection([
      area({ sourceMap: 'blr-1914' }),
      area({ sourceMap: 'blr-1955', sourceYear: 1955, geometry: twoSquares }),
    ])
    expect(fc.features.map((f) => f.properties.sourceMap)).toEqual(['blr-1914', 'blr-1955'])
    expect(fc.features[1].geometry).toEqual(twoSquares)
  })

  it('writes an empty FeatureCollection for no coverage', () => {
    expect(coverageToFeatureCollection([])).toEqual({ type: 'FeatureCollection', features: [] })
  })
})

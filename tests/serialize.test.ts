import { describe, expect, it } from 'vitest'
import {
  COORDINATE_DECIMALS,
  FEATURE_SORT_KEYS,
  KEY_ORDERS,
  roundNumber,
  sortFeatures,
  stableStringify,
  type KeyOrder,
} from '../scripts/lib/serialize.ts'

// Inline data only (Requirements 11.5 to 11.7).

const SOURCE = { title: 'Bangalore 1914', source: 'Baedeker', license: 'PD', year: 1914 }

function stats(): Record<string, unknown> {
  return {
    lakesTraced: 3,
    floodPoints: 10,
    floodPointsWithin100m: 4,
    shareWithin100m: 0.4,
    headlineAvailable: true,
    method: 'Share of flood points within 100 m of a traced lake.',
    sources: [SOURCE],
  }
}

describe('roundNumber', () => {
  it('rounds the shortest decimal string half away from zero', () => {
    expect(roundNumber(0.285, 2)).toBe(0.29)
    expect(roundNumber(1.005, 2)).toBe(1.01)
    expect(roundNumber(-0.285, 2)).toBe(-0.29)
    expect(roundNumber(77.59463219, COORDINATE_DECIMALS)).toBe(77.5946322)
    expect(roundNumber(5, 0)).toBe(5)
  })

  it('never returns -0', () => {
    expect(Object.is(roundNumber(-0.001, 2), 0)).toBe(true)
    expect(Object.is(roundNumber(-0, 2), 0)).toBe(true)
  })

  it('throws a RangeError for non-finite input or bad decimals', () => {
    expect(() => roundNumber(Number.NaN, 2)).toThrow(RangeError)
    expect(() => roundNumber(Number.POSITIVE_INFINITY, 2)).toThrow(RangeError)
    expect(() => roundNumber(1, -1)).toThrow(RangeError)
    expect(() => roundNumber(1, 1.5)).toThrow(RangeError)
    expect(() => roundNumber(1, 16)).toThrow(RangeError)
  })
})

describe('stableStringify', () => {
  it('writes keys in the declared order whatever the input key order', () => {
    const a = stats()
    const b = Object.fromEntries(Object.entries(stats()).reverse())
    b.sources = [{ year: 1914, license: 'PD', source: 'Baedeker', title: 'Bangalore 1914' }]
    const textA = stableStringify(a, KEY_ORDERS.stats)
    expect(stableStringify(b, KEY_ORDERS.stats)).toBe(textA)
    const keys = Object.keys(JSON.parse(textA) as Record<string, unknown>)
    expect(keys).toEqual(KEY_ORDERS.stats.object.map(([k]) => k))
  })

  it('uses a 2-space indent and one trailing newline', () => {
    const text = stableStringify({ type: 'Point', coordinates: [1, 2] }, { object: [['type', 'scalar'], ['coordinates', 'coordinates']] })
    expect(text).toBe('{\n  "type": "Point",\n  "coordinates": [\n    1,\n    2\n  ]\n}\n')
    expect(text.endsWith('}\n')).toBe(true)
    expect(text.endsWith('\n\n')).toBe(false)
  })

  it('writes -0 as 0 in scalars and coordinates', () => {
    const value = { ...stats(), shareWithin100m: -0 }
    expect(stableStringify(value, KEY_ORDERS.stats)).toContain('"shareWithin100m": 0,')
    const fc = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { sourceMap: 'blr-1914', sourceYear: 1914 }, geometry: { type: 'Point', coordinates: [-0, -0.00000001] } }],
    }
    const text = stableStringify(fc, KEY_ORDERS.coverage)
    expect(text).not.toContain('-0')
    expect(JSON.parse(text).features[0].geometry.coordinates).toEqual([0, 0])
  })

  it('rounds every coordinate to 7 dp at any depth', () => {
    const fc = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { sourceMap: 'blr-1914', sourceYear: 1914 },
          geometry: { type: 'Polygon', coordinates: [[[77.123456789, 12.98765432], [77.2, 12.9], [77.123456789, 12.98765432]]] },
        },
      ],
    }
    const parsed = JSON.parse(stableStringify(fc, KEY_ORDERS.coverage))
    expect(parsed.features[0].geometry.coordinates[0][0]).toEqual([77.1234568, 12.9876543])
  })

  it('writes null coordinates for a pending overlay and rounds an available one', () => {
    const overlays = [
      { id: 'blr-1914', available: true, image: 'data/bangalore/oldmap-blr-1914.jpg', coordinates: [[77.512345678, 13.1], [77.7, 13.1], [77.7, 12.9], [77.5, 12.9]], alignmentRmsM: 12.5 },
      { alignmentRmsM: null, coordinates: null, image: null, available: false, id: 'ams-1955' },
    ]
    const parsed = JSON.parse(stableStringify(overlays, KEY_ORDERS.overlays))
    expect(parsed[0].coordinates[0]).toEqual([77.5123457, 13.1])
    expect(parsed[1]).toEqual({ id: 'ams-1955', available: false, image: null, coordinates: null, alignmentRmsM: null })
    expect(Object.keys(parsed[1])).toEqual(['id', 'available', 'image', 'coordinates', 'alignmentRmsM'])
  })

  it('throws a TypeError naming the path for an undeclared key', () => {
    const value = { ...stats(), generatedAt: '2026-12-03' }
    expect(() => stableStringify(value, KEY_ORDERS.stats)).toThrow(TypeError)
    expect(() => stableStringify(value, KEY_ORDERS.stats)).toThrow(/\$ has the undeclared key "generatedAt"/)
  })

  it('throws a TypeError naming the path for a missing or undefined key', () => {
    const missing = stats()
    delete missing.method
    expect(() => stableStringify(missing, KEY_ORDERS.stats)).toThrow(/\$ is missing the key "method"/)
    const nested = { ...stats(), sources: [{ ...SOURCE, license: undefined }] }
    expect(() => stableStringify(nested, KEY_ORDERS.stats)).toThrow(/\$\.sources\[0\] is missing the key "license"/)
  })

  it('throws a TypeError for non-finite numbers and wrong kinds', () => {
    expect(() => stableStringify({ ...stats(), shareWithin100m: Number.NaN }, KEY_ORDERS.stats)).toThrow(/\$\.shareWithin100m must be a finite number/)
    const badCoord = [{ id: 'x', available: true, image: 'i', coordinates: [[Number.POSITIVE_INFINITY, 0]], alignmentRmsM: 1 }]
    expect(() => stableStringify(badCoord, KEY_ORDERS.overlays)).toThrow(TypeError)
    expect(() => stableStringify({ ...stats(), sources: 'none' }, KEY_ORDERS.stats)).toThrow(/\$\.sources must be a list/)
    expect(() => stableStringify({ ...stats(), lakesTraced: { n: 3 } }, KEY_ORDERS.stats)).toThrow(TypeError)
  })

  it('accepts null for a nullable shape', () => {
    const shape: KeyOrder = { object: [['note', { nullable: { object: [['text', 'scalar']] } }]] }
    expect(stableStringify({ note: null }, shape)).toBe('{\n  "note": null\n}\n')
    expect(JSON.parse(stableStringify({ note: { text: 'hi' } }, shape))).toEqual({ note: { text: 'hi' } })
  })

  it('does not change its input', () => {
    const value = { ...stats(), shareWithin100m: -0 }
    const before = structuredClone(value)
    stableStringify(value, KEY_ORDERS.stats)
    expect(value).toEqual(before)
    expect(Object.is(value.shareWithin100m, -0)).toBe(true)
  })
})

describe('sortFeatures', () => {
  const lake = (id: string, sourceYear: number) => ({ properties: { id, sourceYear } })

  it('sorts lakes by sourceYear, then id', () => {
    const input = [lake('b', 1955), lake('z', 1914), lake('a', 1955), lake('c', 1914)]
    const sorted = sortFeatures(input, FEATURE_SORT_KEYS.lakes)
    expect(sorted.map((f) => `${f.properties.sourceYear}-${f.properties.id}`)).toEqual(['1914-c', '1914-z', '1955-a', '1955-b'])
  })

  it('compares numbers numerically, not as text', () => {
    const sorted = sortFeatures([lake('a', 1955), lake('a', 914)], FEATURE_SORT_KEYS.lakes)
    expect(sorted.map((f) => f.properties.sourceYear)).toEqual([914, 1955])
  })

  it('compares strings by UTF-16 code unit, not by locale', () => {
    const ids = ['b', 'B', 'a', 'é', 'Z', '10', '9']
    const sorted = sortFeatures(ids.map((id) => ({ properties: { id } })), FEATURE_SORT_KEYS.floodPoints)
    // Code-unit order: digits, then upper case, then lower case, then accented letters.
    expect(sorted.map((f) => f.properties.id)).toEqual(['10', '9', 'B', 'Z', 'a', 'b', 'é'])
  })

  it('returns a copy and leaves the input unchanged', () => {
    const input = [lake('b', 1914), lake('a', 1914)]
    const before = input.slice()
    const sorted = sortFeatures(input, FEATURE_SORT_KEYS.lakes)
    expect(sorted).not.toBe(input)
    expect(input).toEqual(before)
    expect(input[0]).toBe(before[0])
  })

  it('throws a RangeError when two features share a sort key', () => {
    const input = [lake('a', 1914), lake('b', 1914), lake('a', 1914)]
    expect(() => sortFeatures(input, FEATURE_SORT_KEYS.lakes)).toThrow(RangeError)
    expect(() => sortFeatures(input, FEATURE_SORT_KEYS.lakes)).toThrow(/\[1914,"a"\]/)
  })
})

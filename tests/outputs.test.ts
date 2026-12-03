// Unit tests for `buildOutputFiles` (Requirements 11.2, 11.5 to 11.7). Inline objects only:
// no reads from data/traced/ or data/raw/.

import { describe, expect, it } from 'vitest'
import type { Polygon } from 'geojson'
import { buildOutputFiles, type CityOutputs, OUTPUT_FILE_NAMES } from '../scripts/lib/outputs.ts'
import type { CleanLake } from '../scripts/lib/types.ts'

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

function lake(id: string, sourceYear = 1914): CleanLake {
  return {
    id,
    name: null,
    sourceMap: 'blr-1914',
    sourceYear,
    confidence: 'medium',
    areaM2: 1000,
    existsToday: false,
    geometry: square,
  }
}

function outputs(overrides: Partial<CityOutputs> = {}): CityOutputs {
  return {
    overlays: [
      {
        id: 'blr-1914',
        available: true,
        image: null,
        coordinates: [
          [77.56122637412345, 12.99952149876543],
          [77.6275012, 13.0097908],
          [77.6363758, 12.9525168],
          [77.5701009, 12.9422476],
        ],
        alignmentRmsM: 66,
      },
    ],
    lakes: [lake('bangalore-blr-1914-002'), lake('bangalore-blr-1914-001')],
    coverage: [{ sourceMap: 'blr-1914', sourceYear: 1914, geometry: square }],
    floodPoints: [],
    drains: [],
    stats: {
      lakesTraced: 2,
      floodPoints: 0,
      floodPointsWithin100m: 0,
      shareWithin100m: null,
      headlineAvailable: false,
      method: 'No flood-point data has been added yet.',
      sources: [],
    },
    ...overrides,
  }
}

const byName = (files: { name: string; content: string }[]): Record<string, string> =>
  Object.fromEntries(files.map((f) => [f.name, f.content]))

describe('buildOutputFiles', () => {
  it('returns the six JSON Output_Files in a fixed order, each ending in one newline', () => {
    const files = buildOutputFiles(outputs())
    expect(files.map((f) => f.name)).toEqual([...OUTPUT_FILE_NAMES])
    for (const f of files) {
      expect(f.content.endsWith('}\n') || f.content.endsWith(']\n')).toBe(true)
      expect(() => JSON.parse(f.content) as unknown).not.toThrow()
    }
  })

  it('gives byte-identical files for the same input', () => {
    expect(buildOutputFiles(outputs())).toEqual(buildOutputFiles(outputs()))
  })

  it('sorts lakes by sourceYear then id, whatever the input order', () => {
    const lakes = JSON.parse(byName(buildOutputFiles(outputs()))['lakes.geojson']) as {
      features: { properties: { id: string } }[]
    }
    expect(lakes.features.map((f) => f.properties.id)).toEqual(['bangalore-blr-1914-001', 'bangalore-blr-1914-002'])
    const reversed = buildOutputFiles(outputs({ lakes: [lake('bangalore-blr-1914-001'), lake('bangalore-blr-1914-002')] }))
    expect(byName(reversed)['lakes.geojson']).toBe(byName(buildOutputFiles(outputs()))['lakes.geojson'])
  })

  it('rounds overlay corners to 7 dp', () => {
    const overlays = JSON.parse(byName(buildOutputFiles(outputs()))['overlays.json']) as {
      coordinates: number[][]
    }[]
    expect(overlays[0].coordinates[0]).toEqual([77.5612264, 12.9995215])
  })

  it('writes empty flood-point and drain FeatureCollections (11.2)', () => {
    const files = byName(buildOutputFiles(outputs()))
    for (const name of ['flood-points.geojson', 'drains.geojson']) {
      expect(JSON.parse(files[name])).toEqual({ type: 'FeatureCollection', features: [] })
    }
  })

  it('throws on duplicate lake ids instead of picking an order', () => {
    expect(() => buildOutputFiles(outputs({ lakes: [lake('x'), lake('x')] }))).toThrow(RangeError)
  })
})

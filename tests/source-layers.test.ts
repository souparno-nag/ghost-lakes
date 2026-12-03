// Unit tests for the flood-point and drain output converters (Requirements 9.1, 9.2, 15.1, 16.1).
// Inline objects only: no reads from data/traced/ or data/raw/.

import { describe, expect, it } from 'vitest'
import { drainsToFeatureCollection, floodPointsToFeatureCollection } from '../scripts/lib/source-layers.ts'
import type { Drain, FloodPoint } from '../scripts/lib/types.ts'

const EMPTY = { type: 'FeatureCollection', features: [] }

describe('floodPointsToFeatureCollection', () => {
  it('writes an empty FeatureCollection for no flood points (9.1)', () => {
    expect(floodPointsToFeatureCollection([])).toEqual(EMPTY)
  })

  it('writes one Feature per flood point with the 15.1 properties in a fixed order', () => {
    const shuffled = {
      geometry: { coordinates: [77.5722, 12.9782], type: 'Point' },
      distanceToLakeM: 42,
      nearestLakeId: 'bangalore-blr-1914-003',
      sourceYear: 2022,
      source: 'https://example.org/flood-points.kml',
      label: 'Majestic underpass',
      id: 'bangalore-flood-001',
    } satisfies FloodPoint
    const fc = floodPointsToFeatureCollection([shuffled])
    expect(fc.features).toHaveLength(1)
    const [feature] = fc.features
    expect(Object.keys(feature)).toEqual(['type', 'properties', 'geometry'])
    expect(Object.keys(feature.properties)).toEqual([
      'id',
      'label',
      'source',
      'sourceYear',
      'nearestLakeId',
      'distanceToLakeM',
    ])
    expect(feature.geometry).toEqual({ type: 'Point', coordinates: [77.5722, 12.9782] })
    expect(Object.keys(feature.geometry)).toEqual(['type', 'coordinates'])
  })
})

describe('drainsToFeatureCollection', () => {
  it('writes an empty FeatureCollection for no drains (9.2)', () => {
    expect(drainsToFeatureCollection([])).toEqual(EMPTY)
  })

  it('writes one Feature per drain with id, kind, source in that order', () => {
    const drain: Drain = {
      source: 'https://example.org/drains.kml',
      kind: 'unknown',
      id: 'bangalore-drain-001',
      geometry: {
        type: 'LineString',
        coordinates: [
          [77.58, 12.97],
          [77.59, 12.98],
        ],
      },
    }
    const [feature] = drainsToFeatureCollection([drain]).features
    expect(Object.keys(feature)).toEqual(['type', 'properties', 'geometry'])
    expect(feature.properties).toEqual({ id: 'bangalore-drain-001', kind: 'unknown', source: 'https://example.org/drains.kml' })
    expect(Object.keys(feature.properties)).toEqual(['id', 'kind', 'source'])
    expect(feature.geometry).toEqual(drain.geometry)
  })
})

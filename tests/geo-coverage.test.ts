// Example tests for the two point tests in src/lib/geo.ts: `inCoverage` (Covered_Point,
// ghost-map Requirement 4.2) and the inclusive `inBbox` behind the outside-the-city state
// (Requirements 10.5, 14.4). Positions are [lng, lat].

import { describe, expect, it } from 'vitest'
import type { MultiPolygon, Polygon } from 'geojson'
import { inBbox, inCoverage } from '../src/lib/geo.ts'

/** An axis-aligned square ring in [lng, lat], closed, counter-clockwise. */
function square(west: number, south: number, east: number, north: number): number[][] {
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ]
}

function polygon(...rings: number[][][]): { geometry: Polygon } {
  return { geometry: { type: 'Polygon', coordinates: rings } }
}

// A coverage square around central Bengaluru.
const central = polygon(square(77.56, 12.94, 77.62, 13.0))

describe('inCoverage', () => {
  it('is true for a point inside a coverage polygon', () => {
    expect(inCoverage([77.59, 12.97], [central])).toBe(true)
  })

  it('counts a point on the edge as inside', () => {
    expect(inCoverage([77.56, 12.97], [central])).toBe(true) // west edge
    expect(inCoverage([77.59, 12.94], [central])).toBe(true) // south edge
    expect(inCoverage([77.62, 13.0], [central])).toBe(true) // north-east vertex
  })

  it('is false for a point outside every coverage polygon', () => {
    expect(inCoverage([77.65, 12.97], [central])).toBe(false)
    expect(inCoverage([77.59, 13.05], [central])).toBe(false)
  })

  it('is true for a point inside only one of several polygons', () => {
    const north = polygon(square(77.6, 13.05, 77.65, 13.1))
    const south = polygon(square(77.5, 12.85, 77.55, 12.9))
    expect(inCoverage([77.52, 12.87], [north, central, south])).toBe(true)
    expect(inCoverage([77.52, 12.87], [north, central])).toBe(false)
  })

  it('accepts a MultiPolygon coverage feature', () => {
    const multi: { geometry: MultiPolygon } = {
      geometry: {
        type: 'MultiPolygon',
        coordinates: [[square(77.5, 12.85, 77.55, 12.9)], [square(77.6, 13.05, 77.65, 13.1)]],
      },
    }
    expect(inCoverage([77.62, 13.07], [multi])).toBe(true)
    expect(inCoverage([77.58, 12.97], [multi])).toBe(false)
  })

  it('does not cover a point inside a hole', () => {
    const holed = polygon(square(77.56, 12.94, 77.62, 13.0), square(77.58, 12.96, 77.6, 12.98).reverse())
    expect(inCoverage([77.59, 12.97], [holed])).toBe(false)
    expect(inCoverage([77.57, 12.95], [holed])).toBe(true)
  })

  it('is false for an empty coverage list', () => {
    expect(inCoverage([77.59, 12.97], [])).toBe(false)
  })
})

describe('inBbox', () => {
  // The Bengaluru City_Config bbox: [west, south, east, north].
  const bbox = [77.45, 12.83, 77.79, 13.15] as const
  const eps = 1e-7

  it('is true for a point inside', () => {
    expect(inBbox([77.5986, 12.9766], bbox)).toBe(true)
  })

  it('counts every edge as inside', () => {
    expect(inBbox([77.45, 13.0], bbox)).toBe(true) // west
    expect(inBbox([77.79, 13.0], bbox)).toBe(true) // east
    expect(inBbox([77.6, 12.83], bbox)).toBe(true) // south
    expect(inBbox([77.6, 13.15], bbox)).toBe(true) // north
  })

  it('counts every corner as inside', () => {
    expect(inBbox([77.45, 12.83], bbox)).toBe(true) // SW
    expect(inBbox([77.79, 12.83], bbox)).toBe(true) // SE
    expect(inBbox([77.79, 13.15], bbox)).toBe(true) // NE
    expect(inBbox([77.45, 13.15], bbox)).toBe(true) // NW
  })

  it('is false for a point 1e-7° past any edge', () => {
    expect(inBbox([77.45 - eps, 13.0], bbox)).toBe(false)
    expect(inBbox([77.79 + eps, 13.0], bbox)).toBe(false)
    expect(inBbox([77.6, 12.83 - eps], bbox)).toBe(false)
    expect(inBbox([77.6, 13.15 + eps], bbox)).toBe(false)
  })

  it('is false for a point 1e-7° past a corner', () => {
    expect(inBbox([77.79 + eps, 13.15 + eps], bbox)).toBe(false)
    expect(inBbox([77.45 - eps, 12.83 - eps], bbox)).toBe(false)
  })
})

// Unit tests for the nearest-lake rules of the shared Lake_Distance (task 7.4, Requirements 8.3
// and 8.4). Inline geometries only: no reads from data/raw/ or data/traced/.
//
// Positions are [lng, lat]; distances are metres. Every ring is written with literal coordinates
// (no arithmetic), so a test point placed on a vertex or edge is exactly on it in floating point.
// The shapes sit in central Bangalore, where 0.001° of longitude is about 108 m.
//
// `toBe(0)` compares with Object.is, so it fails for -0 as well as for any tiny residue: it is the
// "+0 exactly" check.
import { booleanPointInPolygon, distance, lineString, pointToLineDistance, pointToPolygonDistance } from '@turf/turf'
import type { MultiPolygon, Polygon, Position } from 'geojson'
import { describe, expect, it } from 'vitest'
import {
  lakeDistanceM,
  nearestLake,
  nearestLakeWithDistance,
  type DistanceLake,
  type LngLat,
} from '../scripts/lib/distance.ts'

const GEODESIC_M = { method: 'geodesic', units: 'meters' } as const

/** Counter-clockwise rectangle ring (RFC 7946 exterior winding). */
function ring(west: number, south: number, east: number, north: number): Position[] {
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ]
}

/** Clockwise rectangle ring (RFC 7946 hole winding). */
function holeRing(west: number, south: number, east: number, north: number): Position[] {
  return ring(west, south, east, north).reverse()
}

const polygon = (...rings: Position[][]): Polygon => ({ type: 'Polygon', coordinates: rings })
const lake = (id: string, geometry: Polygon | MultiPolygon): DistanceLake => ({ id, geometry })

/** A 0.02° square tank: 77.60–77.62 E, 12.90–12.92 N. */
const BIG = polygon(ring(77.6, 12.9, 77.62, 12.92))

/** The hole used below: 77.605–77.615 E, 12.905–12.915 N, inside BIG. */
const HOLE = holeRing(77.605, 12.905, 77.615, 12.915)

/** BIG with HOLE cut out of it. */
const BIG_WITH_HOLE = polygon(ring(77.6, 12.9, 77.62, 12.92), HOLE)

describe('a point inside one lake but closer to another lake edge (8.3, 8.4)', () => {
  // Lake A is the big square. Lake B is a small square inside A's area (lakes traced from two
  // maps can overlap) that does not contain the point. B has the smaller id, so a tie-break on id
  // would favour B: A has to win on distance.
  const A = lake('blr-1914-002', BIG)
  const B = lake('blr-1914-001', polygon(ring(77.611, 12.909, 77.613, 12.911)))
  const P: LngLat = [77.61, 12.91]

  it('the setup is right: P is in A only, and closer to B edge than to A own edge', () => {
    const rawA = pointToPolygonDistance([...P], A.geometry, GEODESIC_M)
    const rawB = pointToPolygonDistance([...P], B.geometry, GEODESIC_M)
    expect(booleanPointInPolygon([...P], A.geometry)).toBe(true)
    expect(booleanPointInPolygon([...P], B.geometry)).toBe(false)
    expect(rawB).toBeGreaterThan(0)
    expect(Math.abs(rawA)).toBeGreaterThan(rawB * 5) // about 1084 m against about 108 m
  })

  it.each([
    { order: 'A first', lakes: [A, B] },
    { order: 'B first', lakes: [B, A] },
  ])('returns lake A at +0 m ($order)', ({ lakes }) => {
    const result = nearestLakeWithDistance(P, lakes)
    expect(result?.lake).toBe(A)
    expect(result?.distanceM).toBe(0)
    expect(nearestLake(P, lakes)).toBe(A)
    expect(lakeDistanceM(P, lakes)).toBe(0)
  })
})

describe('a point inside two overlapping lakes (8.3, 8.4)', () => {
  // The point is about 108 m inside SHALLOW and about 650 m inside DEEP. Ranking by the signed
  // turf value would pick DEEP; both clamp to 0, so the tie goes to the smaller id. The ids are
  // chosen so that comparing whole ids ("1914" < "1950") and comparing fids (001 < 007) disagree.
  const SHALLOW = lake('blr-1914-007', polygon(ring(77.605, 12.905, 77.615, 12.915)))
  const DEEP = lake('blr-1950-001', BIG)
  const P: LngLat = [77.606, 12.91]

  it('the setup is right: P is inside both lakes and deeper inside DEEP', () => {
    expect(booleanPointInPolygon([...P], SHALLOW.geometry)).toBe(true)
    expect(booleanPointInPolygon([...P], DEEP.geometry)).toBe(true)
    expect(pointToPolygonDistance([...P], DEEP.geometry, GEODESIC_M)).toBeLessThan(
      pointToPolygonDistance([...P], SHALLOW.geometry, GEODESIC_M),
    )
  })

  it.each([
    { order: 'smaller id first', lakes: [SHALLOW, DEEP] },
    { order: 'smaller id last', lakes: [DEEP, SHALLOW] },
  ])('returns the lake with the lexicographically smaller id at +0 m ($order)', ({ lakes }) => {
    const result = nearestLakeWithDistance(P, lakes)
    expect(result?.lake.id).toBe('blr-1914-007')
    expect(result?.distanceM).toBe(0)
    expect(nearestLake(P, lakes)?.id).toBe('blr-1914-007')
  })
})

describe('a point inside a hole (8.3)', () => {
  const HOLED = lake('blr-1914-001', BIG_WITH_HOLE)

  it.each<{ label: string; point: LngLat }>([
    { label: 'hole centre', point: [77.61, 12.91] },
    { label: 'off-centre, nearest the north hole edge', point: [77.607, 12.912] },
  ])('returns a positive distance to the hole edge ($label)', ({ point }) => {
    expect(booleanPointInPolygon([...point], HOLED.geometry)).toBe(false)
    const expected = pointToLineDistance([...point], lineString(HOLE), GEODESIC_M)
    const d = lakeDistanceM(point, [HOLED])
    expect(d).toBeGreaterThan(0)
    expect(Math.abs((d ?? Number.NaN) - expected)).toBeLessThan(0.01)
  })

  it('measures the hole centre at about 542 m, half the 0.01° hole width in longitude', () => {
    const d = lakeDistanceM([77.61, 12.91], [HOLED])
    const halfWidth = distance([77.605, 12.91], [77.61, 12.91], { units: 'meters' })
    expect(Math.abs((d ?? Number.NaN) - halfWidth)).toBeLessThan(0.1)
    expect(Math.round(d ?? Number.NaN)).toBe(542)
  })
})

describe('a point on a lake edge or vertex (8.3)', () => {
  // The same shape as a Polygon and as a MultiPolygon must give the same answer: +0, never -0
  // and never a sub-millimetre residue from the geodesic edge maths.
  const shapes: [string, Polygon | MultiPolygon][] = [
    ['Polygon', BIG_WITH_HOLE],
    ['MultiPolygon', { type: 'MultiPolygon', coordinates: [BIG_WITH_HOLE.coordinates] }],
  ]
  const points: [string, LngLat][] = [
    ['outer south-west vertex', [77.6, 12.9]],
    ['outer north-east vertex', [77.62, 12.92]],
    ['outer west edge, on a meridian', [77.6, 12.91]],
    ['outer south edge, on a parallel', [77.61, 12.9]],
    ['hole south-west vertex', [77.605, 12.905]],
    ['hole north-east vertex', [77.615, 12.915]],
    ['hole west edge, on a meridian', [77.605, 12.91]],
    ['hole south edge, on a parallel', [77.61, 12.905]],
  ]
  const cases = shapes.flatMap(([shape, geometry]) =>
    points.map(([where, point]) => ({ label: `${shape}: ${where}`, geometry, point })),
  )

  it.each(cases)('returns +0 m ($label)', ({ geometry, point }) => {
    const lakes = [lake('blr-1914-001', geometry)]
    const result = nearestLakeWithDistance(point, lakes)
    expect(result?.distanceM).toBe(0)
    expect(lakeDistanceM(point, lakes)).toBe(0)
  })
})

describe('a point outside every lake', () => {
  const A = lake('blr-1914-001', BIG)

  it('returns about 1112 m for a point 0.01° due north of the north edge', () => {
    const d = lakeDistanceM([77.61, 12.93], [A])
    const expected = distance([77.61, 12.92], [77.61, 12.93], { units: 'meters' })
    expect(d).toBeGreaterThan(0)
    expect(Math.abs((d ?? Number.NaN) - expected)).toBeLessThan(0.1)
    expect(Math.round(d ?? Number.NaN)).toBe(1112)
  })

  it('returns about 1084 m for a point 0.01° due east of the east edge', () => {
    const d = lakeDistanceM([77.63, 12.91], [A])
    const expected = distance([77.62, 12.91], [77.63, 12.91], { units: 'meters' })
    expect(Math.abs((d ?? Number.NaN) - expected)).toBeLessThan(0.1)
    expect(Math.round(d ?? Number.NaN)).toBe(1084)
  })

  it('picks the nearer lake even when it has the larger id', () => {
    const near = lake('blr-1914-009', polygon(ring(77.64, 12.9, 77.65, 12.92)))
    const point: LngLat = [77.635, 12.91] // about 542 m from `near`, about 1626 m from A
    for (const lakes of [
      [A, near],
      [near, A],
    ]) {
      expect(nearestLake(point, lakes)).toBe(near)
      expect(Math.round(lakeDistanceM(point, lakes) ?? Number.NaN)).toBe(542)
    }
  })
})

describe('MultiPolygon lakes', () => {
  // One lake in two parts 0.02° apart, and a Polygon lake with a smaller id farther away.
  const M = lake('blr-1914-002', {
    type: 'MultiPolygon',
    coordinates: [[ring(77.6, 12.9, 77.61, 12.91)], [ring(77.63, 12.9, 77.64, 12.91)]],
  })
  const FAR = lake('blr-1914-001', polygon(ring(77.6, 12.93, 77.61, 12.94)))
  const lakes = [FAR, M]

  it('returns +0 m and the MultiPolygon lake for a point inside its second part', () => {
    const result = nearestLakeWithDistance([77.635, 12.905], lakes)
    expect(result?.lake).toBe(M)
    expect(result?.distanceM).toBe(0)
  })

  it('measures a point between the parts to the nearer part', () => {
    const point: LngLat = [77.625, 12.905] // 0.005° west of part 2, 0.015° east of part 1
    const result = nearestLakeWithDistance(point, lakes)
    const expected = distance([77.625, 12.905], [77.63, 12.905], { units: 'meters' })
    expect(result?.lake).toBe(M)
    expect(Math.abs((result?.distanceM ?? Number.NaN) - expected)).toBeLessThan(0.1)
  })
})

describe('an empty lake list', () => {
  it('returns null from all three functions', () => {
    expect(nearestLakeWithDistance([77.61, 12.91], [])).toBeNull()
    expect(lakeDistanceM([77.61, 12.91], [])).toBeNull()
    expect(nearestLake([77.61, 12.91], [])).toBeNull()
  })
})

describe('invalid points', () => {
  const lakes = [lake('blr-1914-001', BIG)]
  const fns: [string, (point: LngLat, lakes: readonly DistanceLake[]) => unknown][] = [
    ['nearestLakeWithDistance', nearestLakeWithDistance],
    ['lakeDistanceM', lakeDistanceM],
    ['nearestLake', nearestLake],
  ]
  const badPoints: [string, LngLat][] = [
    ['NaN longitude', [Number.NaN, 1]],
    ['longitude above 180', [200, 0]],
    ['latitude below -90', [0, -91]],
  ]
  const cases = fns.flatMap(([name, fn]) => badPoints.map(([what, point]) => ({ label: `${name}, ${what}`, fn, point })))

  it.each(cases)('throws a RangeError, with or without lakes ($label)', ({ fn, point }) => {
    expect(() => fn(point, lakes)).toThrow(RangeError)
    expect(() => fn(point, [])).toThrow(RangeError)
  })
})

describe('the wrappers agree with nearestLakeWithDistance', () => {
  const lakes = [
    lake('blr-1914-003', BIG_WITH_HOLE),
    lake('blr-1914-001', polygon(ring(77.611, 12.909, 77.613, 12.911))),
    lake('blr-1950-002', {
      type: 'MultiPolygon',
      coordinates: [[ring(77.63, 12.9, 77.64, 12.91)], [ring(77.63, 12.92, 77.64, 12.93)]],
    }),
  ]
  const points: { label: string; point: LngLat }[] = [
    { label: 'in the hole, near the small lake', point: [77.61, 12.91] },
    { label: 'inside the small lake, which sits in the hole', point: [77.612, 12.91] },
    { label: 'inside the holed lake', point: [77.602, 12.91] },
    { label: 'on the hole edge', point: [77.605, 12.91] },
    { label: 'between the MultiPolygon parts', point: [77.635, 12.915] },
    { label: 'far from every lake', point: [77.7, 13.0] },
  ]

  it.each(points)('for a point $label', ({ point }) => {
    const result = nearestLakeWithDistance(point, lakes)
    expect(result).not.toBeNull()
    expect(lakeDistanceM(point, lakes)).toBe(result?.distanceM)
    expect(nearestLake(point, lakes)).toBe(result?.lake)
  })
})

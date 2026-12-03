// Unit tests for geometry validation and normalisation (task 4.2).
// Inline geometries only: no reads from data/raw/ or data/traced/.
// Positions are [lng, lat]; bbox is [west, south, east, north]. The shapes sit inside a
// Bangalore-sized bbox so the bbox check passes unless a test moves them out on purpose.
import { booleanClockwise } from '@turf/turf'
import type { Feature, Geometry, GeometryCollection, MultiPolygon, Polygon, Position } from 'geojson'
import { describe, expect, it } from 'vitest'
import {
  COORD_DECIMALS,
  lakeWithinCoverage,
  orientRings,
  roundCoords,
  validateGeometry,
} from '../scripts/lib/geometry.ts'
import type { Issue, IssueContext } from '../scripts/lib/result.ts'
import type { BBox } from '../scripts/lib/types.ts'

const BBOX: BBox = [77.4, 12.8, 77.8, 13.2]
const FILE = 'data/traced/testcity/lakes-1914.geojson'
const CTX: IssueContext = { cityId: 'testcity', file: FILE }
const FID = 7

/** Counter-clockwise square ring (RFC 7946 exterior winding) with its south-west corner at (west, south). */
function ccwSquare(west: number, south: number, size: number): Position[] {
  return [
    [west, south],
    [west + size, south],
    [west + size, south + size],
    [west, south + size],
    [west, south],
  ]
}

/** Clockwise square ring (RFC 7946 hole winding). */
function cwSquare(west: number, south: number, size: number): Position[] {
  return ccwSquare(west, south, size).reverse()
}

const polygon = (...rings: Position[][]): Polygon => ({ type: 'Polygon', coordinates: rings })

/** A small lake near the centre of BBOX. */
const LAKE = polygon(ccwSquare(77.6, 12.9, 0.01))

/** The same lake with a hole in the middle. */
const LAKE_WITH_HOLE = polygon(ccwSquare(77.6, 12.9, 0.02), cwSquare(77.605, 12.905, 0.01))

/**
 * Wrap a geometry in a Feature. Bad inputs (wrong types, NaN, strings) are passed through a
 * cast, because validateGeometry exists to catch what the GeoJSON types cannot.
 */
function feature(geometry: unknown, properties: Record<string, unknown> | null = { fid: FID }): Feature<Geometry | null> {
  return { type: 'Feature', properties, geometry: geometry as Geometry | null }
}

const validate = (geometry: unknown, featureIndex?: number): Issue[] =>
  validateGeometry(feature(geometry), BBOX, CTX, featureIndex)

/** Expect exactly one error for `rule`, carrying the city, file and fid, and return its message. */
function singleError(issues: Issue[], rule: string): string {
  expect(issues).toEqual([{ severity: 'error', cityId: 'testcity', file: FILE, fid: FID, rule, message: expect.any(String) }])
  return issues[0].message
}

describe('validateGeometry: usable shapes give no issues', () => {
  it('accepts a counter-clockwise square', () => {
    expect(validate(LAKE)).toEqual([])
  })

  it('accepts a polygon with a hole', () => {
    expect(validate(LAKE_WITH_HOLE)).toEqual([])
  })

  it('accepts a MultiPolygon with two separate parts, one with a hole', () => {
    const multi: MultiPolygon = {
      type: 'MultiPolygon',
      coordinates: [LAKE_WITH_HOLE.coordinates, [ccwSquare(77.65, 12.95, 0.01)]],
    }
    expect(validate(multi)).toEqual([])
  })

  it('accepts a clockwise exterior ring, since orientRings fixes the winding later', () => {
    expect(validate(polygon(cwSquare(77.6, 12.9, 0.01)))).toEqual([])
  })

  it('does not report a repeated consecutive vertex as a crossing', () => {
    const ring = ccwSquare(77.6, 12.9, 0.01)
    ring.splice(2, 0, [...ring[2]])
    expect(validate(polygon(ring))).toEqual([])
  })

  it('accepts positions with an altitude', () => {
    expect(validate(polygon(ccwSquare(77.6, 12.9, 0.01).map(([lng, lat]) => [lng, lat, 900])))).toEqual([])
  })

  it('counts positions on the bbox edge as inside', () => {
    const [west, south, east, north] = BBOX
    const edge = [
      [west, south],
      [east, south],
      [east, north],
      [west, north],
      [west, south],
    ]
    expect(validate(polygon(edge))).toEqual([])
  })
})

describe('validateGeometry: geometry type (4.1)', () => {
  it.each<[string, Geometry]>([
    ['Point', { type: 'Point', coordinates: [77.6, 12.9] }],
    ['LineString', { type: 'LineString', coordinates: ccwSquare(77.6, 12.9, 0.01) }],
    ['MultiLineString', { type: 'MultiLineString', coordinates: [ccwSquare(77.6, 12.9, 0.01)] }],
    ['GeometryCollection', { type: 'GeometryCollection', geometries: [LAKE] }],
  ])('rejects a %s with one 4.1 error and no further checks', (type, geometry) => {
    const message = singleError(validate(geometry), '4.1')
    expect(message).toContain(`"${type}"`)
    expect(message).toContain('must be Polygon or MultiPolygon')
  })

  it('rejects a feature with no geometry', () => {
    expect(singleError(validate(null), '4.1')).toContain('has no geometry')
  })
})

describe('validateGeometry: ring length and closure (4.2)', () => {
  it('rejects a ring with only 3 positions', () => {
    const ring = [
      [77.6, 12.9],
      [77.61, 12.9],
      [77.6, 12.9],
    ]
    const message = singleError(validate(polygon(ring)), '4.2')
    expect(message).toContain('exterior ring has 3 positions')
    expect(message).toContain('at least 4')
  })

  it('rejects an unclosed ring, quoting its first and last positions', () => {
    const ring = ccwSquare(77.6, 12.9, 0.01).slice(0, 4)
    ring.push([77.6, 12.905])
    const message = singleError(validate(polygon(ring)), '4.2')
    expect(message).toContain('exterior ring is not closed')
    expect(message).toContain('[77.6, 12.9]')
    expect(message).toContain('[77.6, 12.905]')
  })

  it('rejects a Polygon with no rings', () => {
    expect(singleError(validate(polygon()), '4.2')).toContain('has no rings')
  })

  it('rejects a MultiPolygon part with no rings, naming the part', () => {
    const multi = { type: 'MultiPolygon', coordinates: [[ccwSquare(77.6, 12.9, 0.01)], []] }
    expect(singleError(validate(multi), '4.2')).toContain('part 2 of the MultiPolygon has no rings')
  })

  it('reports each broken ring once, naming the hole', () => {
    const shortHole = [
      [77.603, 12.903],
      [77.603, 12.905],
      [77.603, 12.903],
    ]
    const openHole = cwSquare(77.61, 12.91, 0.002).slice(0, 4)
    const issues = validate(polygon(ccwSquare(77.6, 12.9, 0.02), shortHole, openHole))
    expect(issues.map((i) => i.rule)).toEqual(['4.2', '4.2'])
    expect(issues[0].message).toContain('hole 1 has 3 positions')
    expect(issues[1].message).toContain('hole 2 is not closed')
  })

  it('reports a ring that is both too short and unclosed in one error', () => {
    const ring = [
      [77.6, 12.9],
      [77.61, 12.9],
      [77.61, 12.91],
    ]
    const message = singleError(validate(polygon(ring)), '4.2')
    expect(message).toContain('exterior ring has 3 positions')
    expect(message).toContain(', and it is not closed: the first position [77.6, 12.9] differs from the last [77.61, 12.91]')
  })

  it('skips the self-intersection check on an unclosed ring', () => {
    const openBowTie = [
      [77.6, 12.9],
      [77.61, 12.91],
      [77.61, 12.9],
      [77.6, 12.91],
    ]
    expect(validate(polygon(openBowTie)).map((i) => i.rule)).toEqual(['4.2'])
  })
})

describe('validateGeometry: self-intersection (4.3)', () => {
  const BOW_TIE = [
    [77.6, 12.9],
    [77.61, 12.91],
    [77.61, 12.9],
    [77.6, 12.91],
    [77.6, 12.9],
  ]

  it('rejects a bow-tie, naming the fid and the crossing point', () => {
    const message = singleError(validate(polygon(BOW_TIE)), '4.3')
    expect(message).toContain('crosses or touches itself at 1 point ([77.605, 12.905])')
  })

  it('rejects a hole that crosses its exterior ring', () => {
    const issues = validate(polygon(ccwSquare(77.6, 12.9, 0.01), cwSquare(77.605, 12.905, 0.01)))
    singleError(issues, '4.3')
  })

  it('rejects two MultiPolygon parts that cross each other', () => {
    const multi: MultiPolygon = {
      type: 'MultiPolygon',
      coordinates: [[ccwSquare(77.6, 12.9, 0.02)], [ccwSquare(77.61, 12.91, 0.02)]],
    }
    singleError(validate(multi), '4.3')
  })
})

describe('validateGeometry: finite, in-range degrees (4.4)', () => {
  it.each<[string, unknown]>([
    ['NaN', [Number.NaN, 12.905]],
    ['Infinity', [77.605, Number.POSITIVE_INFINITY]],
    ['latitude 95', [77.605, 95]],
    ['longitude 181', [181, 12.905]],
    ['a string', ['77.605', 12.905]],
    ['a single number', [77.605]],
  ])('rejects a position holding %s with one 4.4 error', (_label, bad) => {
    const ring: unknown[] = ccwSquare(77.6, 12.9, 0.01)
    ring.splice(2, 0, bad)
    const message = singleError(validate(polygon(ring as Position[])), '4.4')
    expect(message).toContain('1 position is not valid [lng, lat] degrees')
    expect(message).toContain('position 3 of the exterior ring')
  })

  it('reports every bad position in one error, with a CRS hint for projected metres', () => {
    // UTM zone 43N metres for a square near Bangalore, exported without reprojecting.
    const utm = [
      [775000, 1435000],
      [776000, 1435000],
      [776000, 1436000],
      [775000, 1436000],
      [775000, 1435000],
    ]
    const message = singleError(validate(polygon(utm)), '4.4')
    expect(message).toContain('5 positions are not valid')
    expect(message).toContain('the first is position 1 of the exterior ring: [775000,1435000]')
    expect(message).toContain('projected CRS instead of EPSG:4326')
  })

  it('gives no CRS hint for a NaN', () => {
    const ring: unknown[] = ccwSquare(77.6, 12.9, 0.01)
    ring.splice(2, 0, [Number.NaN, 12.905])
    expect(singleError(validate(polygon(ring as Position[])), '4.4')).not.toContain('CRS')
  })
})

describe('validateGeometry: city bbox (4.5)', () => {
  it('rejects a lake traced as [lat, lng] and says the coordinates are probably swapped', () => {
    const swapped = ccwSquare(77.6, 12.9, 0.01).map(([lng, lat]) => [lat, lng])
    const message = singleError(validate(polygon(swapped)), '4.5')
    expect(message).toContain('5 of 5 positions lie outside the city bbox [77.4, 12.8, 77.8, 13.2]')
    expect(message).toContain('the first is [12.9, 77.6] (position 1 of the exterior ring)')
    expect(message).toContain('probably swapped; GeoJSON order is [lng, lat]')
  })

  it('names the possible causes when the swap would not bring the lake inside', () => {
    const message = singleError(validate(polygon(ccwSquare(78.5, 12.9, 0.01))), '4.5')
    expect(message).toContain('5 of 5 positions lie outside the city bbox')
    expect(message).toContain('Possible causes: a [lat, lng] swap')
  })

  it('reports a position 1e-7° past the bbox edge', () => {
    const [west] = BBOX
    const ring = ccwSquare(west, 12.9, 0.01)
    ring[3] = [west - 1e-7, 12.91]
    expect(singleError(validate(polygon(ring)), '4.5')).toContain('1 of 5 positions lies outside the city bbox')
  })
})

describe('validateGeometry: naming the feature', () => {
  it('names a feature with no fid by its 1-based position in the file', () => {
    const issues = validateGeometry(feature(null, { name: 'Old tank' }), BBOX, CTX, 2)
    expect(issues).toEqual([{ severity: 'error', cityId: 'testcity', file: FILE, rule: '4.1', message: expect.any(String) }])
    expect(issues[0].message).toMatch(/^feature 3 in file order \(no integer fid\): /)
  })

  it('treats a non-integer fid as missing', () => {
    const [issue] = validateGeometry(feature(null, { fid: 2.5 }), BBOX, CTX)
    expect(issue).not.toHaveProperty('fid')
    expect(issue.message).toMatch(/^a feature with no integer fid: /)
  })

  it('handles a feature with null properties', () => {
    const [issue] = validateGeometry(feature(null, null), BBOX, CTX, 0)
    expect(issue.message).toMatch(/^feature 1 in file order/)
  })
})

describe('lakeWithinCoverage (4.6)', () => {
  // Written out, not built with ccwSquare, so the east edge is exactly 77.7 for the touch test.
  const COVERAGE = polygon([
    [77.5, 12.8],
    [77.7, 12.8],
    [77.7, 13.0],
    [77.5, 13.0],
    [77.5, 12.8],
  ])

  it('is true for a lake inside the coverage polygon', () => {
    expect(lakeWithinCoverage(LAKE, [COVERAGE])).toBe(true)
  })

  it('is true for a lake that only partly overlaps the coverage polygon', () => {
    expect(lakeWithinCoverage(polygon(ccwSquare(77.695, 12.9, 0.01)), [COVERAGE])).toBe(true)
  })

  it('is true for a lake that only touches the coverage edge', () => {
    expect(lakeWithinCoverage(polygon(ccwSquare(77.7, 12.9, 0.01)), [COVERAGE])).toBe(true)
  })

  it('is false for a lake entirely outside the coverage polygon', () => {
    expect(lakeWithinCoverage(polygon(ccwSquare(77.75, 12.9, 0.01)), [COVERAGE])).toBe(false)
  })

  it('is false when there are no coverage polygons', () => {
    expect(lakeWithinCoverage(LAKE, [])).toBe(false)
  })

  it('checks every coverage polygon and accepts Features and MultiPolygons', () => {
    const far: Feature<Polygon> = { type: 'Feature', properties: {}, geometry: polygon(ccwSquare(77.4, 13.1, 0.05)) }
    const multi: MultiPolygon = { type: 'MultiPolygon', coordinates: [LAKE.coordinates] }
    expect(lakeWithinCoverage({ type: 'Feature', properties: {}, geometry: multi }, [far, COVERAGE])).toBe(true)
    expect(lakeWithinCoverage(multi, [far])).toBe(false)
  })
})

describe('roundCoords (4.7)', () => {
  it('keeps 7 decimal places', () => {
    expect(COORD_DECIMALS).toBe(7)
    const ring = [
      [77.594604183, 12.971655449],
      [77.60000004, 12.97000006],
      [77.6, 12.98],
      [77.594604183, 12.971655449],
    ]
    expect(roundCoords(polygon(ring)).coordinates[0]).toEqual([
      [77.5946042, 12.9716554],
      [77.6, 12.9700001],
      [77.6, 12.98],
      [77.5946042, 12.9716554],
    ])
  })

  it('never returns -0', () => {
    const rounded = roundCoords({ type: 'LineString', coordinates: [[-0.00000004, -0], [0.00000004, -1e-9]] })
    for (const value of rounded.coordinates.flat()) expect(Object.is(value, 0)).toBe(true)
    expect(JSON.stringify(rounded)).not.toContain('-0')
  })

  it('drops the altitude and the bbox member', () => {
    const input: Polygon = {
      type: 'Polygon',
      bbox: [77.6, 12.9, 77.61, 12.91],
      coordinates: [
        [
          [77.6, 12.9, 912.3],
          [77.61, 12.9, 912.3],
          [77.61, 12.91, 912.3],
          [77.6, 12.9, 912.3],
        ],
      ],
    }
    expect(roundCoords(input)).toEqual({
      type: 'Polygon',
      coordinates: [
        [
          [77.6, 12.9],
          [77.61, 12.9],
          [77.61, 12.91],
          [77.6, 12.9],
        ],
      ],
    })
  })

  it('does not change its input', () => {
    const input = polygon([
      [77.594604183, 12.971655449, 900],
      [77.6, 12.97],
      [77.6, 12.98],
      [77.594604183, 12.971655449, 900],
    ])
    const before = structuredClone(input)
    const rounded = roundCoords(input)
    expect(input).toEqual(before)
    expect(rounded).not.toBe(input)
    expect(rounded.coordinates[0]).not.toBe(input.coordinates[0])
  })

  it('rounds every geometry type, including a GeometryCollection', () => {
    const p = 77.123456789
    const q = 12.987654321
    const r = [77.1234568, 12.9876543]
    const collection: GeometryCollection = {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Point', coordinates: [p, q] },
        { type: 'MultiPoint', coordinates: [[p, q]] },
        { type: 'LineString', coordinates: [[p, q]] },
        { type: 'MultiLineString', coordinates: [[[p, q]]] },
        { type: 'MultiPolygon', coordinates: [[[[p, q]]]] },
      ],
    }
    expect(roundCoords(collection)).toEqual({
      type: 'GeometryCollection',
      geometries: [
        { type: 'Point', coordinates: r },
        { type: 'MultiPoint', coordinates: [r] },
        { type: 'LineString', coordinates: [r] },
        { type: 'MultiLineString', coordinates: [[r]] },
        { type: 'MultiPolygon', coordinates: [[[r]]] },
      ],
    })
  })

  it.each<[string, Position]>([
    ['a non-finite coordinate', [Number.NaN, 12.9]],
    ['a position with one value', [77.6]],
  ])('throws a RangeError for %s', (_label, position) => {
    expect(() => roundCoords({ type: 'Point', coordinates: position })).toThrow(RangeError)
  })
})

describe('orientRings (4.8)', () => {
  /** A lake drawn the wrong way round: clockwise exterior, counter-clockwise hole. */
  const WRONG_WAY = polygon(cwSquare(77.6, 12.9, 0.02), ccwSquare(77.605, 12.905, 0.01))

  it('makes the exterior ring counter-clockwise and holes clockwise', () => {
    const oriented = orientRings(WRONG_WAY)
    expect(booleanClockwise(oriented.coordinates[0])).toBe(false)
    expect(booleanClockwise(oriented.coordinates[1])).toBe(true)
    // Same positions, only the direction changes.
    expect(oriented.coordinates[0]).toEqual([...WRONG_WAY.coordinates[0]].reverse())
    expect(oriented.coordinates[1]).toEqual([...WRONG_WAY.coordinates[1]].reverse())
  })

  it('orients every part of a MultiPolygon', () => {
    const multi: MultiPolygon = {
      type: 'MultiPolygon',
      coordinates: [WRONG_WAY.coordinates, [ccwSquare(77.65, 12.95, 0.01)]],
    }
    const oriented = orientRings(multi)
    const winding = oriented.coordinates.map((part) => part.map((ring) => booleanClockwise(ring)))
    expect(winding).toEqual([[false, true], [false]])
  })

  it('leaves correctly wound rings as they are', () => {
    expect(orientRings(LAKE_WITH_HOLE)).toEqual(LAKE_WITH_HOLE)
  })

  it('does not change its input', () => {
    const before = structuredClone(WRONG_WAY)
    const oriented = orientRings(WRONG_WAY)
    expect(WRONG_WAY).toEqual(before)
    expect(oriented).not.toBe(WRONG_WAY)
  })

  it('keeps 7 dp positions when applied after roundCoords', () => {
    const ring = cwSquare(77.594604183, 12.971655449, 0.01)
    const oriented = orientRings(roundCoords(polygon(ring)))
    expect(booleanClockwise(oriented.coordinates[0])).toBe(false)
    for (const value of oriented.coordinates.flat(2)) {
      expect(Number(value.toFixed(COORD_DECIMALS))).toBe(value)
    }
  })

  it('throws a TypeError for a LineString, which must keep its drawn direction', () => {
    const line = { type: 'LineString', coordinates: cwSquare(77.6, 12.9, 0.01) } as unknown as Polygon
    expect(() => orientRings(line)).toThrow(TypeError)
  })
})

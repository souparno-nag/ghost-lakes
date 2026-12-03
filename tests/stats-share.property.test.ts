// Property test for the headline share in `stats.json` (task 7.8).
// Inputs are generated in memory: no reads from data/raw/ or data/traced/.
// Positions are [lng, lat] (GeoJSON order) in EPSG:4326 degrees; distances are metres.
//
// Each case builds 1 to 4 small convex lakes (rectangles and regular 3- to 12-gons with
// half-sizes of about 55 m to 330 m) clustered around one spot in a Bangalore-sized area, and 1
// to 30 flood points. A point is inside a lake (on the segment from its centre towards a vertex),
// in a band 0 to 250 m out from a lake vertex, or anywhere in the area (usually kilometres from
// every lake). The points of one case are all inside, all anywhere, or a mix of the three (half
// of it band points), so `floodPointsWithin100m` ranges from 0 to every point. About one case in
// five places the points against the lakes and then drops the lakes, so no point has a distance
// and the share must be 0.
//
// The test counts the points within 100 m itself, from `turf.pointToPolygonDistance` clamped at
// 0 for each lake, and checks the share both with `roundNumber` (as the requirement states it)
// and with an exact integer rounding that does not use `roundNumber`.
//
// Points whose independently computed distance is within 0.5 m of 100 m are dropped before the
// statistics are computed. The count is compared exactly, so a point a hair either side of the
// threshold would make the check depend on two distance computations agreeing to the last bit
// instead of on the counting rule. Today they agree, because `lakeDistanceM` calls the same turf
// function on the same numbers, but it is free to reach the distance another way (it already adds
// a `booleanPointInPolygon` step for points on a hole edge). Half a metre is far below the tens of
// metres an old map can be out by. In a 5000-case check 48 of about 75,000 points were dropped,
// and the band still put points within 25 m of 100 m on both sides in about one case in five,
// which the test checks after the run.

import { bearing, destination, pointToPolygonDistance } from '@turf/turf'
import fc from 'fast-check'
import type { Polygon, Position } from 'geojson'
import { describe, expect, it } from 'vitest'
import type { DistanceLake } from '../scripts/lib/distance.ts'
import { roundNumber } from '../scripts/lib/serialize.ts'
import { computeStats, type StatsFloodPoint, type StatsOverlay } from '../scripts/lib/stats.ts'
import type { SourceSpec } from '../scripts/lib/types.ts'

/** The Bangalore-sized area, [west, south, east, north]. */
const AREA = [77.45, 12.83, 77.79, 13.15] as const

/** The headline threshold, written out here so the independent count does not import it. */
const THRESHOLD_M = 100
/** Points whose independent distance is closer than this to the threshold are dropped (see top). */
const THRESHOLD_MARGIN_M = 0.5

/** Lake centres lie within this many degrees (about 1.1 km) of the cluster centre. */
const CLUSTER_SPREAD_DEG = 0.01
/** Shape half-sizes in degrees: about 55 m to 330 m. */
const MIN_HALF_SIZE_DEG = 5e-4
const MAX_HALF_SIZE_DEG = 3e-3
/** Band points lie up to this many metres out from a lake vertex. */
const MAX_BAND_M = 250
/**
 * Margin between the cluster centre and the area edge, so every generated point stays in the
 * area: CLUSTER_SPREAD_DEG + MAX_HALF_SIZE_DEG + 250 m (about 0.0023°) is under 0.016°.
 */
const CLUSTER_MARGIN_DEG = 0.02

const MAX_LAKES = 4
const MAX_POINTS = 30

/** Every flood point carries this year; the share does not depend on it. */
const SOURCE_YEAR = 2023

const OVERLAY: StatsOverlay = {
  id: 'blr-1914',
  title: 'Bangalore city map, 1914',
  year: 1914,
  source: 'https://commons.wikimedia.org/wiki/File:Bangalore_1914.jpg',
  license: 'Public domain',
}

/** Named in the method sentence only; the file is never read. */
const FLOOD_POINT_SOURCE: SourceSpec = {
  file: 'flood-points.kml',
  title: 'Test flood-prone locations',
  source: 'https://example.org/flood-points',
  license: 'CC BY 4.0',
}

type LngLatPoint = [lng: number, lat: number]

/** The type of the values an arbitrary generates. */
type ValueOf<A> = A extends fc.Arbitrary<infer T> ? T : never

interface Shape {
  geometry: Polygon
  /** The centre the shape was built around; inside it. */
  center: LngLatPoint
  /** The exterior ring without its closing position. */
  vertices: Position[]
}

// ---------------------------------------------------------------------------
// Geometry builders. Rings are closed and counter-clockwise (RFC 7946), as cleanLakes outputs
// them. Every shape is convex, so every point between its centre and a vertex is inside it.

/** A closed axis-aligned rectangle ring, counter-clockwise. */
function rectRing(lng: number, lat: number, hw: number, hh: number): Position[] {
  return [
    [lng - hw, lat - hh],
    [lng + hw, lat - hh],
    [lng + hw, lat + hh],
    [lng - hw, lat + hh],
    [lng - hw, lat - hh],
  ]
}

/** A closed regular polygon ring with `corners` corners, counter-clockwise. */
function regularRing(lng: number, lat: number, radius: number, corners: number, rotation: number): Position[] {
  const ring: Position[] = []
  for (let k = 0; k < corners; k++) {
    const angle = rotation + (2 * Math.PI * k) / corners
    ring.push([lng + radius * Math.cos(angle), lat + radius * Math.sin(angle)])
  }
  ring.push([ring[0][0], ring[0][1]])
  return ring
}

/**
 * A value spread evenly over min..max in 1,000,000 steps. `fc.double` picks evenly among the
 * doubles in the range, not among the values, so most of what it gives for 0..250 is close to 0,
 * and a biased `fc.integer` favours both ends; a band point would then rarely land near 100 m
 * from a lake.
 */
function uniform(min: number, max: number): fc.Arbitrary<number> {
  const steps = 1_000_000
  return fc.noBias(fc.integer({ min: 0, max: steps })).map((k) => min + ((max - min) * k) / steps)
}

const halfSize = uniform(MIN_HALF_SIZE_DEG, MAX_HALF_SIZE_DEG)
const clusterOffset = uniform(-CLUSTER_SPREAD_DEG, CLUSTER_SPREAD_DEG)

/** The parameters of one lake shape, relative to the cluster centre. */
const shapeSpec = fc.record({
  kind: fc.constantFrom('rectangle', 'convex'),
  dLng: clusterOffset,
  dLat: clusterOffset,
  hw: halfSize,
  hh: halfSize,
  corners: fc.integer({ min: 3, max: 12 }),
  rotation: fc.double({ min: 0, max: 2 * Math.PI, noNaN: true, maxExcluded: true }),
})
type ShapeSpec = ValueOf<typeof shapeSpec>

function buildShape(cluster: LngLatPoint, s: ShapeSpec): Shape {
  const lng = cluster[0] + s.dLng
  const lat = cluster[1] + s.dLat
  const ring = s.kind === 'rectangle' ? rectRing(lng, lat, s.hw, s.hh) : regularRing(lng, lat, s.hw, s.corners, s.rotation)
  return { geometry: { type: 'Polygon', coordinates: [ring] }, center: [lng, lat], vertices: ring.slice(0, -1) }
}

// ---------------------------------------------------------------------------
// Point specs, resolved against the generated shapes. `lake` and `vertex` are taken modulo the
// number of shapes and vertices.

/** Inside a lake: `t` of the way from its centre to one of its vertices. Within 100 m. */
const insideSpec = fc.record({
  kind: fc.constant('inside' as const),
  lake: fc.nat(),
  vertex: fc.nat(),
  t: uniform(0, 0.95),
})

/** `metres` out from a lake vertex, away from the lake centre: within 100 m or just beyond. */
const bandSpec = fc.record({
  kind: fc.constant('band' as const),
  lake: fc.nat(),
  vertex: fc.nat(),
  metres: uniform(0, MAX_BAND_M),
})

/** Anywhere in the area: usually kilometres from every lake. */
const anywhereSpec = fc.record({
  kind: fc.constant('anywhere' as const),
  lng: fc.double({ min: AREA[0], max: AREA[2], noNaN: true }),
  lat: fc.double({ min: AREA[1], max: AREA[3], noNaN: true }),
})

type PointSpec = ValueOf<typeof insideSpec> | ValueOf<typeof bandSpec> | ValueOf<typeof anywhereSpec>

/** `size: 'max'` spreads lengths over 1..30; fast-check's default keeps most arrays short. */
const pointCount = { minLength: 1, maxLength: MAX_POINTS, size: 'max' } as const

/**
 * A mix, half of it band points (half the cases); all inside (every point within 100 m); or all
 * anywhere (usually none within).
 */
const pointSpecs: fc.Arbitrary<PointSpec[]> = fc.oneof(
  {
    arbitrary: fc.array(
      fc.oneof({ arbitrary: insideSpec, weight: 1 }, { arbitrary: bandSpec, weight: 2 }, { arbitrary: anywhereSpec, weight: 1 }),
      pointCount,
    ),
    weight: 2,
  },
  { arbitrary: fc.array(insideSpec, pointCount), weight: 1 },
  { arbitrary: fc.array(anywhereSpec, pointCount), weight: 1 },
)

function resolvePoint(spec: PointSpec, shapes: readonly Shape[]): LngLatPoint {
  if (spec.kind === 'anywhere') return [spec.lng, spec.lat]
  const shape = shapes[spec.lake % shapes.length]
  const v = shape.vertices[spec.vertex % shape.vertices.length]
  const c = shape.center
  if (spec.kind === 'inside') return [c[0] + spec.t * (v[0] - c[0]), c[1] + spec.t * (v[1] - c[1])]
  const moved = destination(v, spec.metres, bearing(c, v), { units: 'meters' }).geometry.coordinates
  return [moved[0], moved[1]]
}

// ---------------------------------------------------------------------------
// The independent count.

/** The smallest clamped distance from `point` to any lake, or null with no lakes. */
function independentDistanceM(point: LngLatPoint, lakes: readonly DistanceLake[]): number | null {
  if (lakes.length === 0) return null
  return Math.min(
    ...lakes.map((lake) =>
      Math.max(0, pointToPolygonDistance([point[0], point[1]], lake.geometry, { method: 'geodesic', units: 'meters' })),
    ),
  )
}

function isNearThreshold(point: LngLatPoint, lakes: readonly DistanceLake[]): boolean {
  const d = independentDistanceM(point, lakes)
  return d !== null && Math.abs(d - THRESHOLD_M) < THRESHOLD_MARGIN_M
}

interface Scenario {
  lakes: DistanceLake[]
  points: LngLatPoint[]
}

const scenario: fc.Arbitrary<Scenario> = fc
  .record({
    cluster: fc.record({
      lng: fc.double({ min: AREA[0] + CLUSTER_MARGIN_DEG, max: AREA[2] - CLUSTER_MARGIN_DEG, noNaN: true }),
      lat: fc.double({ min: AREA[1] + CLUSTER_MARGIN_DEG, max: AREA[3] - CLUSTER_MARGIN_DEG, noNaN: true }),
    }),
    shapes: fc.array(shapeSpec, { minLength: 1, maxLength: MAX_LAKES }),
    // false: the points are placed against the shapes, then the city gets no lakes at all.
    keepLakes: fc.oneof({ arbitrary: fc.constant(true), weight: 4 }, { arbitrary: fc.constant(false), weight: 1 }),
    pointSpecs,
  })
  .map(({ cluster, shapes, keepLakes, pointSpecs: specs }) => {
    const built = shapes.map((s) => buildShape([cluster.lng, cluster.lat], s))
    const lakes: DistanceLake[] = keepLakes
      ? built.map((shape, k) => ({ id: `bangalore-blr-1914-${String(k + 1).padStart(3, '0')}`, geometry: shape.geometry }))
      : []
    const points = specs.map((spec) => resolvePoint(spec, built)).filter((p) => !isNearThreshold(p, lakes))
    return { lakes, points }
  })
  // A case needs at least one flood point; only a case whose every point was dropped fails this.
  .filter((s) => s.points.length > 0)

function toFloodPoint(point: LngLatPoint): StatsFloodPoint {
  return { sourceYear: SOURCE_YEAR, geometry: { type: 'Point', coordinates: [point[0], point[1]] } }
}

describe('computeStats share', () => {
  // Feature: data-pipeline, Property 6: Share is a valid proportion
  // **Validates: Requirements 10.7**
  it('is within 0..1 and equals floodPointsWithin100m / floodPoints rounded to 2 decimal places', () => {
    // How often the generator hits the interesting cases; checked after the run.
    const seen = {
      zeroLakes: 0,
      noneWithin: 0,
      someWithin: 0,
      allWithin: 0,
      /** Points 75 m to 100 m from a lake, and 100 m to 125 m from one. */
      justWithin: 0,
      justBeyond: 0,
    }

    fc.assert(
      fc.property(scenario, ({ lakes, points }) => {
        const stats = computeStats({
          lakes,
          floodPoints: points.map(toFloodPoint),
          drains: [],
          overlays: [OVERLAY],
          floodPointSource: FLOOD_POINT_SOURCE,
        })
        const total = points.length
        const within = stats.floodPointsWithin100m
        const share = stats.shareWithin100m

        // The denominator is the number of flood points, and there is a headline number.
        expect(stats.floodPoints).toBe(total)
        expect(stats.headlineAvailable).toBe(true)
        expect(share).not.toBeNull()
        if (share === null) return

        // The count is a whole number of the flood points, and the share a proportion.
        expect(Number.isInteger(within)).toBe(true)
        expect(within).toBeGreaterThanOrEqual(0)
        expect(within).toBeLessThanOrEqual(total)
        expect(share).toBeGreaterThanOrEqual(0)
        expect(share).toBeLessThanOrEqual(1)

        // The share is within / total rounded to 2 dp, as Requirement 10.7 states it.
        expect(share).toBe(roundNumber(within / total, 2))
        // The same, without roundNumber: 100·within/total rounded half up is
        // floor((200·within + total) / (2·total)), all small integers. With total ≤ 30 the quotient
        // is either a whole number or at least 1/60 below one, so the float division cannot round
        // across it, and n / 100 is the double nearest n hundredths, as roundNumber returns.
        expect(share).toBe(Math.floor((200 * within + total) / (2 * total)) / 100)

        // The count agrees with one made here from turf directly: clamped distance ≤ 100 m.
        const distances = points.map((p) => independentDistanceM(p, lakes))
        const expectedWithin = distances.filter((d) => d !== null && d <= THRESHOLD_M).length
        expect(within).toBe(expectedWithin)

        // With no lakes no point has a distance, so none is counted and the share is 0 (not -0).
        if (lakes.length === 0) {
          expect(within).toBe(0)
          expect(share).toBe(0)
          seen.zeroLakes++
        } else if (within === 0) seen.noneWithin++
        else if (within === total) seen.allWithin++
        else seen.someWithin++
        for (const d of distances) {
          if (d !== null && d <= THRESHOLD_M && d > THRESHOLD_M - 25) seen.justWithin++
          if (d !== null && d > THRESHOLD_M && d <= THRESHOLD_M + 25) seen.justBeyond++
        }
      }),
      { numRuns: 100 },
    )

    // Guard against a generator change that stops covering these cases. In a 5000-case check about
    // 20 % of cases had no lakes, 22 % had lakes and none within, 37 % some within and 21 % all
    // within, and 19 % had a point 75 m to 100 m away (19 % for 100 m to 125 m), so a miss in 100
    // cases is vanishingly unlikely (0.81^100 is under 1e-9).
    expect(seen.zeroLakes).toBeGreaterThan(0)
    expect(seen.noneWithin).toBeGreaterThan(0)
    expect(seen.someWithin).toBeGreaterThan(0)
    expect(seen.allWithin).toBeGreaterThan(0)
    expect(seen.justWithin).toBeGreaterThan(0)
    expect(seen.justBeyond).toBeGreaterThan(0)
  })
})

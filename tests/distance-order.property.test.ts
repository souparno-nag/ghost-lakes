// Property test for reorder invariance of the lake distance (task 7.3).
// Inputs are generated in memory: no reads from data/raw/ or data/traced/.
// Positions are [lng, lat] (GeoJSON order) in EPSG:4326 degrees; distances are metres.
//
// Each case builds a small set of lakes clustered around one spot inside a Bangalore-sized area,
// so lakes often overlap, and adds exact copies of some lakes under different ids, so the
// nearest distance is often shared by two or more lakes and the id tie-break decides. The point
// is a lake vertex, a lake centre (inside the lake, or inside the hole for a lake with a hole),
// a spot near the cluster, or anywhere in the area. The lake array is then reordered with a
// generated permutation.
//
// Distances are compared with exact equality (`toBe`, which is `Object.is`, so -0 and +0 also
// differ). That is safe because every comparison calls turf on the same point values and the
// same geometry coordinates: turf is deterministic, so the same inputs give the same bits. No
// tolerance is needed. Duplicates are exact deep copies; a copy with reversed rings or a shifted
// start vertex could change the last bits of the result and would no longer make an exact tie.

import { pointToPolygonDistance } from '@turf/turf'
import fc from 'fast-check'
import type { MultiPolygon, Polygon, Position } from 'geojson'
import { describe, expect, it } from 'vitest'
import { type DistanceLake, lakeDistanceM, nearestLake, nearestLakeWithDistance } from '../scripts/lib/distance.ts'

/** The Bangalore-sized area, [west, south, east, north]. */
const AREA = [77.45, 12.83, 77.79, 13.15] as const

/** Lake centres lie within this many degrees (about 1.1 km) of the cluster centre. */
const CLUSTER_SPREAD_DEG = 0.01
/** Points "near the cluster" lie within this many degrees (about 3.3 km) of its centre. */
const NEARBY_SPREAD_DEG = 0.03
/** Shape half-sizes in degrees: about 55 m to 660 m, so neighbouring lakes often overlap. */
const MIN_HALF_SIZE_DEG = 5e-4
const MAX_HALF_SIZE_DEG = 6e-3
/**
 * Margin between the cluster centre and the area edge. The widest shape (the two-part
 * MultiPolygon) reaches 4 × MAX_HALF_SIZE_DEG past its centre, which lies up to
 * CLUSTER_SPREAD_DEG from the cluster centre: 0.034°. The margin also covers NEARBY_SPREAD_DEG.
 */
const CLUSTER_MARGIN_DEG = 0.04

const MAX_SHAPES = 6
const MAX_DUPLICATES = 3
const MAX_LAKES = MAX_SHAPES + MAX_DUPLICATES

type LngLatPoint = [lng: number, lat: number]

interface Shape {
  geometry: Polygon | MultiPolygon
  /** The centre the shape was built around: inside it, except in the hole of a holed rectangle. */
  center: LngLatPoint
}

// ---------------------------------------------------------------------------
// Geometry builders. Rings follow RFC 7946 (exterior counter-clockwise, holes clockwise), as
// cleanLakes outputs them. Every shape is simple and closed.

/** A closed axis-aligned rectangle ring, counter-clockwise unless `clockwise`. */
function rectRing(lng: number, lat: number, hw: number, hh: number, clockwise = false): Position[] {
  const ring: Position[] = [
    [lng - hw, lat - hh],
    [lng + hw, lat - hh],
    [lng + hw, lat + hh],
    [lng - hw, lat + hh],
    [lng - hw, lat - hh],
  ]
  return clockwise ? ring.reverse() : ring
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

const halfSize = fc.double({ min: MIN_HALF_SIZE_DEG, max: MAX_HALF_SIZE_DEG, noNaN: true })
const clusterOffset = fc.double({ min: -CLUSTER_SPREAD_DEG, max: CLUSTER_SPREAD_DEG, noNaN: true })

/** The parameters of one shape, relative to the cluster centre. */
const shapeSpec = fc.record({
  kind: fc.constantFrom('rectangle', 'rectangleWithHole', 'convex', 'twoPart'),
  dLng: clusterOffset,
  dLat: clusterOffset,
  hw: halfSize,
  hh: halfSize,
  holeScale: fc.double({ min: 0.2, max: 0.8, noNaN: true }),
  corners: fc.integer({ min: 3, max: 12 }),
  rotation: fc.double({ min: 0, max: 2 * Math.PI, noNaN: true, maxExcluded: true }),
  gap: halfSize,
})
type ShapeSpec = typeof shapeSpec extends fc.Arbitrary<infer T> ? T : never

function buildShape(cluster: LngLatPoint, s: ShapeSpec): Shape {
  const lng = cluster[0] + s.dLng
  const lat = cluster[1] + s.dLat
  const center: LngLatPoint = [lng, lat]
  switch (s.kind) {
    case 'rectangle':
      return { center, geometry: { type: 'Polygon', coordinates: [rectRing(lng, lat, s.hw, s.hh)] } }
    case 'rectangleWithHole':
      return {
        center,
        geometry: {
          type: 'Polygon',
          coordinates: [rectRing(lng, lat, s.hw, s.hh), rectRing(lng, lat, s.hw * s.holeScale, s.hh * s.holeScale, true)],
        },
      }
    case 'convex':
      return { center, geometry: { type: 'Polygon', coordinates: [regularRing(lng, lat, s.hw, s.corners, s.rotation)] } }
    case 'twoPart':
      // Two rectangles side by side with a gap of `gap` degrees between them.
      return {
        center,
        geometry: {
          type: 'MultiPolygon',
          coordinates: [[rectRing(lng, lat, s.hw, s.hh)], [rectRing(lng + 2 * s.hw + s.gap, lat, s.hw, s.hh)]],
        },
      }
  }
}

/** The exterior ring of the first polygon of a lake geometry. */
function firstExteriorRing(geometry: Polygon | MultiPolygon): Position[] {
  return geometry.type === 'Polygon' ? geometry.coordinates[0] : geometry.coordinates[0][0]
}

// ---------------------------------------------------------------------------
// Point specs, resolved against the generated lakes.

const pointSpec = fc.oneof(
  // Exactly on a lake vertex: distance 0 to that lake, so ties with any lake containing it.
  fc.record({ kind: fc.constant('vertex' as const), lake: fc.nat(), vertex: fc.nat() }),
  // A lake's centre: inside the lake, or inside the hole of a holed rectangle.
  fc.record({ kind: fc.constant('center' as const), lake: fc.nat() }),
  // Near the cluster: inside some lakes, between lakes, or just outside all of them.
  fc.record({
    kind: fc.constant('nearby' as const),
    dLng: fc.double({ min: -NEARBY_SPREAD_DEG, max: NEARBY_SPREAD_DEG, noNaN: true }),
    dLat: fc.double({ min: -NEARBY_SPREAD_DEG, max: NEARBY_SPREAD_DEG, noNaN: true }),
  }),
  // Anywhere in the area: usually kilometres from every lake.
  fc.record({
    kind: fc.constant('anywhere' as const),
    lng: fc.double({ min: AREA[0], max: AREA[2], noNaN: true }),
    lat: fc.double({ min: AREA[1], max: AREA[3], noNaN: true }),
  }),
)
type PointSpec = typeof pointSpec extends fc.Arbitrary<infer T> ? T : never

function resolvePoint(spec: PointSpec, cluster: LngLatPoint, shapes: readonly Shape[]): LngLatPoint {
  switch (spec.kind) {
    case 'vertex': {
      const ring = firstExteriorRing(shapes[spec.lake % shapes.length].geometry)
      const v = ring[spec.vertex % (ring.length - 1)]
      return [v[0], v[1]]
    }
    case 'center': {
      const c = shapes[spec.lake % shapes.length].center
      return [c[0], c[1]]
    }
    case 'nearby':
      return [cluster[0] + spec.dLng, cluster[1] + spec.dLat]
    case 'anywhere':
      return [spec.lng, spec.lat]
  }
}

// ---------------------------------------------------------------------------
// Ids: realistic pipeline ids mixed with arbitrary UTF-16 strings (lone surrogates included),
// so the code-unit `<` tie-break is exercised beyond plain ASCII.

const lakeIdArb = fc.oneof(
  fc.integer({ min: 0, max: 999 }).map((n) => `bangalore-blr-1914-${String(n).padStart(3, '0')}`),
  fc.string({ unit: 'binary', maxLength: 4 }),
)

interface Scenario {
  point: LngLatPoint
  lakes: DistanceLake[]
  /** `permutation[k]` is the index in `lakes` of the lake placed at position k of the reordered array. */
  permutation: number[]
}

/**
 * One case. Ids and sort keys are drawn at the fixed maximum length and sliced to the lake count,
 * so the arbitrary needs no `chain` and shrinks well; equal sort keys keep the original order, so
 * shrinking the keys moves towards the identity permutation.
 */
const scenario: fc.Arbitrary<Scenario> = fc
  .record({
    cluster: fc.record({
      lng: fc.double({ min: AREA[0] + CLUSTER_MARGIN_DEG, max: AREA[2] - CLUSTER_MARGIN_DEG, noNaN: true }),
      lat: fc.double({ min: AREA[1] + CLUSTER_MARGIN_DEG, max: AREA[3] - CLUSTER_MARGIN_DEG, noNaN: true }),
    }),
    shapes: fc.array(shapeSpec, { minLength: 1, maxLength: MAX_SHAPES }),
    duplicateOf: fc.array(fc.nat(), { maxLength: MAX_DUPLICATES }),
    ids: fc.uniqueArray(lakeIdArb, { minLength: MAX_LAKES, maxLength: MAX_LAKES }),
    sortKeys: fc.array(fc.integer(), { minLength: MAX_LAKES, maxLength: MAX_LAKES }),
    pointSpec,
  })
  .map(({ cluster, shapes, duplicateOf, ids, sortKeys, pointSpec: spec }) => {
    const clusterCenter: LngLatPoint = [cluster.lng, cluster.lat]
    const built = shapes.map((s) => buildShape(clusterCenter, s))
    // Exact deep copies of some lakes; they get their own ids below.
    const all = [...built, ...duplicateOf.map((i) => structuredClone(built[i % built.length]))]
    const lakes = all.map((shape, k) => ({ id: ids[k], geometry: shape.geometry }))
    const permutation = lakes
      .map((_, k) => k)
      .sort((a, b) => (sortKeys[a] !== sortKeys[b] ? sortKeys[a] - sortKeys[b] : a - b))
    return { point: resolvePoint(spec, clusterCenter, built), lakes, permutation }
  })

/** The clamped Lake_Distance to one lake, computed here independently of `distance.ts`. */
function clampedDistanceM(point: LngLatPoint, lake: DistanceLake): number {
  // Math.max(0, -0) is +0, so an edge point also gives +0 here.
  return Math.max(0, pointToPolygonDistance([point[0], point[1]], lake.geometry, { method: 'geodesic', units: 'meters' }))
}

describe('lake distance', () => {
  // Feature: data-pipeline, Property 4: Lake distance is invariant under reordering
  // **Validates: Requirements 8.4**
  it('gives the same distance and nearest lake for every order of the lakes', () => {
    // How often the generator hits the interesting cases; checked after the run.
    // `tieOutside` is a tie at a positive distance, which only an exact duplicate can produce.
    const seen = { inside: 0, outside: 0, tie: 0, tieOutside: 0, reordered: 0 }

    fc.assert(
      fc.property(scenario, ({ point, lakes, permutation }) => {
        const reordered = permutation.map((k) => lakes[k])

        const original = nearestLakeWithDistance(point, lakes)
        const shuffled = nearestLakeWithDistance(point, reordered)
        expect(original).not.toBeNull()
        expect(shuffled).not.toBeNull()
        if (original === null || shuffled === null) return

        // Reordering changes neither the nearest lake nor its distance.
        expect(shuffled.lake.id).toBe(original.lake.id)
        expect(shuffled.distanceM).toBe(original.distanceM)
        expect(nearestLake(point, reordered)?.id).toBe(original.lake.id)
        expect(nearestLake(point, lakes)?.id).toBe(original.lake.id)

        // Reordering does not change the Lake_Distance, which equals the nearest lake's distance.
        const distance = lakeDistanceM(point, lakes)
        expect(lakeDistanceM(point, reordered)).toBe(distance)
        expect(original.distanceM).toBe(distance)

        // The nearest lake's clamped distance, computed independently, equals the Lake_Distance.
        expect(clampedDistanceM(point, original.lake)).toBe(distance)

        // Order-free check of the result: the minimum clamped distance over all lakes, and the
        // smallest id (UTF-16 code-unit order) among the lakes at that minimum.
        const clamped = lakes.map((lake) => clampedDistanceM(point, lake))
        const minimum = Math.min(...clamped)
        const tied = lakes.filter((_, k) => clamped[k] === minimum).map((lake) => lake.id)
        const smallestTiedId = tied.reduce((a, b) => (b < a ? b : a))
        expect(distance).toBe(minimum)
        expect(original.lake.id).toBe(smallestTiedId)

        if (minimum === 0) seen.inside++
        else seen.outside++
        if (tied.length > 1) seen.tie++
        if (tied.length > 1 && minimum > 0) seen.tieOutside++
        if (permutation.some((k, position) => k !== position)) seen.reordered++
      }),
      { numRuns: 100 },
    )

    // Guard against a generator change that stops covering these cases. In a 3000-case check the
    // rates were about 68 % inside, 32 % outside, 69 % ties, 13 % ties outside and 88 % reordered,
    // so a miss in 100 cases is vanishingly unlikely (0.87^100 is under 1e-6).
    expect(seen.inside).toBeGreaterThan(0)
    expect(seen.outside).toBeGreaterThan(0)
    expect(seen.tie).toBeGreaterThan(0)
    expect(seen.tieOutside).toBeGreaterThan(0)
    expect(seen.reordered).toBeGreaterThan(0)
  })
})

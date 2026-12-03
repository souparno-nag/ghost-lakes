// Property test for the lake distance zero-inside rule (task 7.2).
// Inputs are generated in memory: no reads from data/raw/ or data/traced/.
// Positions are [lng, lat] (GeoJSON order) in EPSG:4326 degrees; distances are metres.
//
// Reference for "inside": `turf.booleanPointInPolygon` on each lake geometry, with its default
// boundary rule (`ignoreBoundary: false`). It counts a point on an exterior edge or on a hole
// edge as inside, so "inside a lake polygon and outside its holes" means the closed lake area,
// edges included. The matching Lake_Distance convention is 0 m on an edge.
//
// Points on or near an edge are left out. A random double lands exactly on an edge with
// probability 0; exact edge and vertex points are covered by examples in tests/distance.test.ts.
// Near an edge, `lakeDistanceM` decides inside or outside with the planar point-in-polygon test
// on [lng, lat], but measures the distance to great-circle edges. A great-circle edge bows away
// from the straight [lng, lat] edge by up to L²·tan(lat)/(8R): about 5.5 mm for the longest
// generated edge (about 1.1 km) at lat 13.15°, and 0.85 mm for a 430 m east-west edge at
// lat 12.9° (checked with turf 7.4.0). Inside that band the two edge models can disagree, for
// example a point just outside the straight edge can lie on the great-circle edge. So the
// property discards every point within EDGE_MARGIN_M (0.1 m) of any ring, more than 15 times
// the largest bow. A margin of 1e-9° (about 0.1 mm) would be smaller than the bow.

import { booleanPointInPolygon, lineString, pointToLineDistance, polygon } from '@turf/turf'
import fc from 'fast-check'
import type { MultiPolygon, Polygon, Position } from 'geojson'
import { describe, expect, it } from 'vitest'
import { lakeDistanceM, type DistanceLake, type LngLat } from '../scripts/lib/distance.ts'

/** The Bangalore-sized area, [west, south, east, north]. */
const AREA = [77.45, 12.83, 77.79, 13.15] as const

/** Lake centres sit within this many degrees of one cluster centre, so lakes often overlap. */
const CLUSTER_SPREAD_DEG = 0.01

/** Uniform points fall within this many degrees of the cluster centre (beyond every lake). */
const POINT_SPREAD_DEG = 0.035

/** Cluster centres stay this far inside the area, so every lake and point is inside it. */
const AREA_MARGIN_DEG = 0.05

/** Part radii in degrees: about 11 m to 550 m. */
const MIN_RADIUS_DEG = 1e-4
const MAX_RADIUS_DEG = 5e-3

/** Points closer than this to any lake ring are discarded (see the header comment). */
const EDGE_MARGIN_M = 0.1

// ---------------------------------------------------------------------------
// Lake generators. Every part is a convex polygon: an axis-aligned rectangle, or a regular
// 3- to 12-gon stretched by independent x and y radii, at a random rotation. A hole is the same
// shape scaled by 0.2 to 0.8 about the part centre, so it sits strictly inside the outer ring.
// Rings use random winding, as QGIS exports either way.

interface PartSpec {
  centre: [number, number]
  rx: number
  ry: number
  corners: number
  rotation: number
  holeScale: number | null
  reverseOuter: boolean
  reverseHole: boolean
}

interface LakeSpec {
  parts: PartSpec[]
  /** Write a single part as a one-part MultiPolygon instead of a Polygon. */
  asMulti: boolean
}

const radius = fc.double({ min: MIN_RADIUS_DEG, max: MAX_RADIUS_DEG, noNaN: true })
const offset = fc.double({ min: -CLUSTER_SPREAD_DEG, max: CLUSTER_SPREAD_DEG, noNaN: true })

/** A part shape at offset (0, 0) from the cluster centre; `lakeSpec` moves it. */
const partShape = fc.record({
  rx: radius,
  ry: radius,
  // Rotation π/4 with 4 corners gives an axis-aligned rectangle, with east-west edges (which
  // bow the most) and north-south edges (which do not bow).
  shape: fc.oneof(
    fc.constant({ corners: 4, rotation: Math.PI / 4 }),
    fc.record({
      corners: fc.integer({ min: 3, max: 12 }),
      rotation: fc.double({ min: 0, max: 2 * Math.PI, maxExcluded: true, noNaN: true }),
    }),
  ),
  holeScale: fc.option(fc.double({ min: 0.2, max: 0.8, noNaN: true }), { nil: null }),
  reverseOuter: fc.boolean(),
  reverseHole: fc.boolean(),
})

/** A part whose `centre` is an offset from the cluster centre, placed by `placeLake`. */
type RelativeLakeSpec = LakeSpec

/**
 * One lake: a single part, or two parts side by side with a gap, so the parts of a
 * MultiPolygon never overlap. Each part fits in the box `centre ± (rx, ry)`.
 */
const lakeSpec: fc.Arbitrary<RelativeLakeSpec> = fc
  .record({
    dx: offset,
    dy: offset,
    first: partShape,
    second: fc.option(fc.record({ shape: partShape, gap: radius }), { nil: null }),
    asMulti: fc.boolean(),
  })
  .map(({ dx, dy, first, second, asMulti }) => {
    const part = (p: typeof first, centre: [number, number]): PartSpec => ({
      centre,
      rx: p.rx,
      ry: p.ry,
      corners: p.shape.corners,
      rotation: p.shape.rotation,
      holeScale: p.holeScale,
      reverseOuter: p.reverseOuter,
      reverseHole: p.reverseHole,
    })
    const parts = [part(first, [dx, dy])]
    if (second !== null) parts.push(part(second.shape, [dx + first.rx + second.gap + second.shape.rx, dy]))
    return { parts, asMulti }
  })

/** The lake with every part centre moved from a cluster offset to a position. */
function placeLake(spec: RelativeLakeSpec, cluster: { lng: number; lat: number }): LakeSpec {
  return {
    asMulti: spec.asMulti,
    parts: spec.parts.map((p) => ({ ...p, centre: [cluster.lng + p.centre[0], cluster.lat + p.centre[1]] })),
  }
}

/** Where the test point comes from. Biased points pick a part and a region relative to it. */
type PointSpec =
  | { kind: 'uniform'; dx: number; dy: number }
  | {
      kind: 'biased'
      lake: number
      part: number
      edge: number
      /** Position along the chosen outer edge, 0..1. */
      along: number
      /** In the hole, in the solid ring between hole and outer edge, or just outside the part. */
      region: 'hole' | 'solid' | 'outside'
      /** Position within the region, 0.05..0.95. */
      depth: number
    }

const pointSpread = fc.double({ min: -POINT_SPREAD_DEG, max: POINT_SPREAD_DEG, noNaN: true })
const unit = fc.double({ min: 0, max: 1, noNaN: true })

/**
 * Depth within a region, kept off 0 and 1. fast-check favours range ends, and a depth of 0 or 1
 * puts the point on an edge, where the margin filter would discard it.
 */
const depth = fc.double({ min: 0.05, max: 0.95, noNaN: true })

const pointSpec: fc.Arbitrary<PointSpec> = fc.oneof(
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('uniform' as const), dx: pointSpread, dy: pointSpread }) },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant('biased' as const),
      lake: fc.nat(),
      part: fc.nat(),
      edge: fc.nat(),
      along: unit,
      region: fc.constantFrom('hole' as const, 'solid' as const, 'outside' as const),
      depth,
    }),
  },
)

/** A non-empty lake set, a test point, and the cluster centre they are placed around. */
const scenario = fc.record({
  cluster: fc.record({
    lng: fc.double({ min: AREA[0] + AREA_MARGIN_DEG, max: AREA[2] - AREA_MARGIN_DEG, noNaN: true }),
    lat: fc.double({ min: AREA[1] + AREA_MARGIN_DEG, max: AREA[3] - AREA_MARGIN_DEG, noNaN: true }),
  }),
  lakes: fc.array(lakeSpec, { minLength: 1, maxLength: 4 }),
  point: pointSpec,
})

// ---------------------------------------------------------------------------
// Building geometry from the specs.

/** The outer-ring corners of a part, not closed, in counter-clockwise order. */
function outerCorners(p: PartSpec): Position[] {
  const corners: Position[] = []
  for (let k = 0; k < p.corners; k++) {
    const angle = p.rotation + (2 * Math.PI * k) / p.corners
    corners.push([p.centre[0] + p.rx * Math.cos(angle), p.centre[1] + p.ry * Math.sin(angle)])
  }
  return corners
}

/** `centre + t · (v − centre)`: the position `v` scaled by `t` about `centre`. */
function scaleAbout(centre: [number, number], v: Position, t: number): [number, number] {
  return [centre[0] + t * (v[0] - centre[0]), centre[1] + t * (v[1] - centre[1])]
}

function closedRing(corners: Position[], reverse: boolean): Position[] {
  const ring = reverse ? [...corners].reverse() : [...corners]
  ring.push([ring[0][0], ring[0][1]])
  return ring
}

function partRings(p: PartSpec): Position[][] {
  const corners = outerCorners(p)
  const rings = [closedRing(corners, p.reverseOuter)]
  if (p.holeScale !== null) {
    const s = p.holeScale
    rings.push(closedRing(corners.map((v) => scaleAbout(p.centre, v, s)), p.reverseHole))
  }
  return rings
}

function lakeGeometry(spec: LakeSpec): Polygon | MultiPolygon {
  const polygons = spec.parts.map(partRings)
  return polygons.length === 1 && !spec.asMulti
    ? { type: 'Polygon', coordinates: polygons[0] }
    : { type: 'MultiPolygon', coordinates: polygons }
}

/**
 * The test point. A biased point lies on the ray from a part centre through a point on one of
 * its outer edges, at a fraction `t` of the way out: `t < holeScale` is in the hole,
 * `holeScale < t < 1` is in the solid ring, and `1 < t < 1.6` is outside the part. Convexity
 * makes this exact for the part itself; other lakes may still cover the point. For a part with
 * no hole, the "hole" region is the part centre.
 */
function testPoint(spec: PointSpec, cluster: { lng: number; lat: number }, lakes: LakeSpec[]): [number, number] {
  if (spec.kind === 'uniform') return [cluster.lng + spec.dx, cluster.lat + spec.dy]
  const lake = lakes[spec.lake % lakes.length]
  const part = lake.parts[spec.part % lake.parts.length]
  const corners = outerCorners(part)
  const k = spec.edge % corners.length
  const a = corners[k]
  const b = corners[(k + 1) % corners.length]
  const onEdge: Position = [a[0] + spec.along * (b[0] - a[0]), a[1] + spec.along * (b[1] - a[1])]
  const s = part.holeScale ?? 0
  const t =
    spec.region === 'hole' ? spec.depth * s : spec.region === 'solid' ? s + spec.depth * (1 - s) : 1 + 0.6 * spec.depth
  return scaleAbout(part.centre, onEdge, t)
}

function allRings(geometry: Polygon | MultiPolygon): Position[][] {
  return geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat()
}

function outerRings(geometry: Polygon | MultiPolygon): Position[][] {
  return geometry.type === 'Polygon' ? [geometry.coordinates[0]] : geometry.coordinates.map((part) => part[0])
}

/** Metres from `point` to the nearest straight [lng, lat] edge of any lake ring (turf, planar). */
function distanceToNearestRingM(point: LngLat, lakes: readonly DistanceLake[]): number {
  let min = Infinity
  for (const lake of lakes) {
    for (const ring of allRings(lake.geometry)) {
      min = Math.min(min, pointToLineDistance([...point], lineString(ring), { method: 'planar', units: 'meters' }))
    }
  }
  return min
}

describe('lakeDistanceM', () => {
  // Feature: data-pipeline, Property 3: Lake distance is non-negative and zero exactly inside
  // **Validates: Requirements 8.2, 8.3**
  it('is never negative and is 0 exactly when the point is inside a lake and outside its holes', () => {
    let insideRuns = 0
    let outsideRuns = 0
    let holeOnlyRuns = 0

    fc.assert(
      fc.property(scenario, ({ cluster, lakes: specs, point: pointSpecValue }) => {
        const placed = specs.map((spec) => placeLake(spec, cluster))
        const lakes: DistanceLake[] = placed.map((spec, i) => ({ id: `lake-${i}`, geometry: lakeGeometry(spec) }))
        const point = testPoint(pointSpecValue, cluster, placed)

        fc.pre(distanceToNearestRingM(point, lakes) > EDGE_MARGIN_M)

        const distance = lakeDistanceM(point, lakes)
        const inside = lakes.some((lake) => booleanPointInPolygon(point, lake.geometry))

        expect(distance).not.toBeNull()
        expect(Number.isFinite(distance)).toBe(true)
        expect(distance as number).toBeGreaterThanOrEqual(0)
        expect(Object.is(distance, -0)).toBe(false)
        expect(distance === 0).toBe(inside)

        if (inside) {
          insideRuns++
        } else {
          outsideRuns++
          const inSomeOuterRing = lakes.some((lake) =>
            outerRings(lake.geometry).some((ring) => booleanPointInPolygon(point, polygon([ring]))),
          )
          if (inSomeOuterRing) holeOnlyRuns++
        }
      }),
      { numRuns: 100 },
    )

    // The generator must exercise both sides of the "if and only if", including points that
    // are inside a lake's outer ring but in its hole. Each count is zero with probability
    // below 1e-6 for 100 runs.
    expect(insideRuns).toBeGreaterThan(0)
    expect(outsideRuns).toBeGreaterThan(0)
    expect(holeOnlyRuns).toBeGreaterThan(0)
  })
})

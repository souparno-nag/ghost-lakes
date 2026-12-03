// Property test for lake-distance monotonicity (task 7.5).
// Pure geometry only: no reads from data/raw/ or data/traced/.
// Positions are [lng, lat] (GeoJSON order); distances are metres.
//
// How the cases are built. Each lake is a convex polygon (a regular n-gon or a rectangle)
// drawn in a local east/north frame in metres around a centre inside a Bangalore-sized area,
// then mapped to [lng, lat] with a linear scale (degrees per metre east and north, measured at
// the centre with turf.destination). A linear map keeps straight lines straight and convex
// shapes convex, so the polygon is convex in [lng, lat], and the vertex mean that
// turf.centroid returns is the image of the local origin.
//
// The ray. The ray from the centroid is straight in [lng, lat] space, while lakeDistanceM is
// geodesic. At city scale the two agree closely, so the ray parameter t is close to ground
// metres. Rays stay under about 12 km (2 km polygon radius + 5 km + 5 km), inside the
// "under ~20 km" limit where a straight [lng, lat] line and a geodesic barely differ.
//
// Edge length cap (Requirement 8.5 precondition). turf 7.4.0's geodesic
// pointToPolygonDistance measures to each edge as a great-circle arc, while
// booleanPointInPolygon and GeoJSON (RFC 7946) treat an edge as a straight [lng, lat] line. On
// an edge that faces the pole the arc bows outward by about L² · tan(lat) / (8 · 6371 km). A
// point in that thin gap counts as outside, and its distance (to the arc) shrinks as it moves
// outward until it crosses the arc. So the property only holds within 0.01 m when that bow is
// under 0.01 m. A 4 km square at [77.6, 13.0] breaks it: 1 mm past the north edge the distance
// is 0.0716 m, 7 cm farther out it is 0.0016 m. Edges here are capped at 1.4 km, where the
// bow is at most 9 mm at lat 13.15°. The longest edge in the real 1914 tracing is 711 m (bow
// about 2.3 mm). Random cases almost never land in a gap that thin, so the fixed examples
// below put a point 1 mm past the edge of the worst allowed shape.
//
// Math.cos and Math.sin below only lay out polygon vertices and ray directions in the flat
// local frame. Every distance and every metres-to-degrees conversion goes through turf.

import { booleanPointInPolygon, centroid, destination, polygon } from '@turf/turf'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { lakeDistanceM, type DistanceLake, type LngLat } from '../scripts/lib/distance.ts'

/** Requirement 8.5: moving outward may not shrink the distance by more than this. */
const TOLERANCE_M = 0.01

/** Longest polygon edge generated, in metres (see "Edge length cap" above). */
const MAX_EDGE_M = 1400

/** A 2D vector in the local frame: x metres east, y metres north. */
type Vec = readonly [x: number, y: number]

/**
 * A convex polygon in the local frame, as counter-clockwise vertices whose mean is the origin.
 * Both shapes below are symmetric about the origin, so the vertex mean is exactly (0, 0).
 */
type LocalShape = readonly Vec[]

/** Log-uniform double between 10^minExp and 10^maxExp, so small and large values both appear. */
function logUniform(minExp: number, maxExp: number): fc.Arbitrary<number> {
  return fc.double({ min: minExp, max: maxExp, noNaN: true }).map((e) => 10 ** e)
}

const angle = fc.double({ min: 0, max: 2 * Math.PI, noNaN: true, maxExcluded: true })

/**
 * Regular n-gon, n = 3..12, circumradius 20 m to 2 km (small pond to a large tank), with the
 * radius also capped so the edge 2 · r · sin(π / n) is at most MAX_EDGE_M.
 */
const regularPolygon: fc.Arbitrary<LocalShape> = fc
  .integer({ min: 3, max: 12 })
  .chain((n) => {
    const maxRadiusM = Math.min(2000, MAX_EDGE_M / (2 * Math.sin(Math.PI / n)))
    return fc.record({ n: fc.constant(n), radiusM: logUniform(Math.log10(20), Math.log10(maxRadiusM)), rotation: angle })
  })
  .map(({ n, radiusM, rotation }) =>
    Array.from({ length: n }, (_, k): Vec => {
      const a = rotation + (2 * Math.PI * k) / n
      return [radiusM * Math.cos(a), radiusM * Math.sin(a)]
    }),
  )

/** Rotated rectangle, long side 20 m to MAX_EDGE_M, aspect ratio 1:1 to 10:1. */
const rectangle: fc.Arbitrary<LocalShape> = fc
  .record({ halfLongM: logUniform(1, Math.log10(MAX_EDGE_M / 2)), aspect: logUniform(0, 1), rotation: angle })
  .map(({ halfLongM, aspect, rotation }) => rotatedRectangle(halfLongM, halfLongM / aspect, rotation))

function rotatedRectangle(halfLongM: number, halfShortM: number, rotation: number): LocalShape {
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  const corners: Vec[] = [
    [halfLongM, halfShortM],
    [-halfLongM, halfShortM],
    [-halfLongM, -halfShortM],
    [halfLongM, -halfShortM],
  ]
  return corners.map(([x, y]): Vec => [x * cos - y * sin, x * sin + y * cos])
}

/**
 * Lake centre. The polygon reaches at most 2 km (about 0.0185°) from its centre, so a centre in
 * lng 77.48–77.76, lat 12.86–13.12 keeps every vertex inside lng 77.45–77.79, lat 12.83–13.15.
 */
const centre: fc.Arbitrary<LngLat> = fc.tuple(
  fc.double({ min: 77.48, max: 77.76, noNaN: true }),
  fc.double({ min: 12.86, max: 13.12, noNaN: true }),
)

/** How far beyond the polygon edge the first point sits, along the ray: 1 mm to 5 km. */
const gapOutside = logUniform(-3, Math.log10(5000))

/** How much farther out the second point is: 1 mm to 5 km. */
const step = logUniform(-3, Math.log10(5000))

/**
 * Worst cases inside the allowed range: a square with MAX_EDGE_M sides and one edge facing due
 * north, near the north end of the area, the first point 1 mm past the middle of the north edge
 * and the second point a few millimetres farther, where the arc gap shrinks the distance most.
 * With turf 7.4.0 the distance there falls from about 0.0080 m to 0.0000 m over 8 mm, which
 * is inside the 0.01 m tolerance.
 */
const worstSquare = rotatedRectangle(MAX_EDGE_M / 2, MAX_EDGE_M / 2, 0)
const worstCases: [LocalShape, LngLat, number, number, number][] = [
  [worstSquare, [77.6, 13.12], Math.PI / 2, 0.001, 0.008],
  [worstSquare, [77.6, 13.12], Math.PI / 2, 0.001, 0.004],
]

/**
 * Distance along the ray from the local origin to where it leaves the convex polygon, in
 * metres. For each edge with outward normal n and offset h (n · v = h on the edge, h > 0
 * because the origin is inside), the ray x = t · u meets the edge line at t = h / (n · u) when
 * n · u > 0. The exit is the smallest such t.
 */
function exitDistanceM(shape: LocalShape, u: Vec): number {
  let exit = Number.POSITIVE_INFINITY
  for (let k = 0; k < shape.length; k++) {
    const [x0, y0] = shape[k]
    const [x1, y1] = shape[(k + 1) % shape.length]
    const length = Math.hypot(x1 - x0, y1 - y0)
    // Outward normal of a counter-clockwise ring: the edge direction turned clockwise.
    const nx = (y1 - y0) / length
    const ny = -(x1 - x0) / length
    const h = nx * x0 + ny * y0
    const towards = nx * u[0] + ny * u[1]
    if (towards > 0) exit = Math.min(exit, h / towards)
  }
  return exit
}

/** Longest edge of a local shape, in metres. */
function longestEdgeM(shape: LocalShape): number {
  let longest = 0
  for (let k = 0; k < shape.length; k++) {
    const [x0, y0] = shape[k]
    const [x1, y1] = shape[(k + 1) % shape.length]
    longest = Math.max(longest, Math.hypot(x1 - x0, y1 - y0))
  }
  return longest
}

/** Degrees of longitude and latitude per metre east and north at `at`, measured with turf. */
function degreesPerMetre(at: LngLat): Vec {
  const probeM = 1000
  const [eastLng] = destination([at[0], at[1]], probeM, 90, { units: 'meters' }).geometry.coordinates
  const [, northLat] = destination([at[0], at[1]], probeM, 0, { units: 'meters' }).geometry.coordinates
  return [(eastLng - at[0]) / probeM, (northLat - at[1]) / probeM]
}

describe('lakeDistanceM', () => {
  // Feature: data-pipeline, Property 5: Lake distance is monotonic moving away from a convex lake
  // **Validates: Requirements 8.5**
  it('never shrinks by more than 0.01 m when a point outside a convex lake moves farther along the ray from its centroid', () => {
    fc.assert(
      fc.property(
        fc.oneof(regularPolygon, rectangle),
        centre,
        angle,
        gapOutside,
        step,
        (shape, origin, direction, gapOutsideM, stepM) => {
          // Generator guard: edges respect the cap (1e-9 m allows for floating-point noise).
          expect(longestEdgeM(shape)).toBeLessThanOrEqual(MAX_EDGE_M + 1e-9)

          const [lngPerM, latPerM] = degreesPerMetre(origin)
          const ring: [number, number][] = shape.map(([x, y]) => [origin[0] + x * lngPerM, origin[1] + y * latPerM])
          ring.push([ring[0][0], ring[0][1]])
          const lakeGeometry = polygon([ring]).geometry
          const lake: DistanceLake = { id: 'convex-lake', geometry: lakeGeometry }

          const [cLng, cLat] = centroid(lakeGeometry).geometry.coordinates
          const u: Vec = [Math.cos(direction), Math.sin(direction)]
          const at = (tM: number): LngLat => [cLng + tM * u[0] * lngPerM, cLat + tM * u[1] * latPerM]

          const t1 = exitDistanceM(shape, u) + gapOutsideM
          const t2 = t1 + stepM
          const p1 = at(t1)
          const p2 = at(t2)

          // Generator guard: the first point really is outside the lake.
          expect(booleanPointInPolygon([p1[0], p1[1]], lakeGeometry)).toBe(false)

          const d1 = lakeDistanceM(p1, [lake])
          const d2 = lakeDistanceM(p2, [lake])
          if (d1 === null || d2 === null) throw new Error('lakeDistanceM returned null for a non-empty lake set')
          expect(
            d2 >= d1 - TOLERANCE_M,
            `distance fell from ${d1} m at t=${t1} m to ${d2} m at t=${t2} m (p1 ${p1}, p2 ${p2})`,
          ).toBe(true)
        },
      ),
      // fast-check counts examples inside numRuns, so add them on top of 100 random cases.
      { numRuns: 100 + worstCases.length, examples: worstCases },
    )
  })
})

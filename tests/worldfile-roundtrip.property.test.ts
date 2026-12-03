// Property test for the world-file transform round trip (task 2.2).
// Pure maths only: no reads from data/raw/ or data/traced/.
// Positions are [lng, lat]; pixel positions are (col, row) with pixel centres at whole numbers.

import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { determinant, lngLatToPixel, pixelToLngLat } from '../scripts/lib/worldfile.ts'
import type { WorldFileTransform } from '../scripts/lib/types.ts'

/** Round-trip tolerance from Requirement 5.12. */
const TOLERANCE_PX = 1e-6

/** Pixel size range in degrees: about 0.1 m to 110 m per pixel. The 1914 scan is about 2.4e-5. */
const PIXEL_SIZE_MIN = 1e-6
const PIXEL_SIZE_MAX = 1e-3

/** Pixel positions from the top-left outer corner (−0.5) to a 10 000 px wide scan. */
const PIXEL_MIN = -0.5
const PIXEL_MAX = 10_000

/**
 * "Determinant near 0" threshold, stated scale-free.
 *
 * The pixel column axis lands on the map as u = (A, D) and the row axis as v = (B, E), and
 * det = A·E − B·D = |u|·|v|·sin φ, where φ is the angle between the two axes on the map.
 * An absolute cut-off on det would not work, because det scales with pixel area (1e-12 to
 * 1e-6 here). So a transform counts as near-degenerate when |sin φ| < 0.5, i.e. its pixel
 * axes are within 30° of parallel. Real georeferenced scans sit near 90°: the 1914 Bangalore
 * world file has |sin φ| ≈ 1.
 *
 * Why 0.5 keeps the 1e-6 px tolerance meaningful: forward-transformed values are at most about
 * 200° in size, so rounding leaves an error of about 2e-14° in (lng − C, lat − F). The inverse
 * divides that by det, giving a pixel error of at most about √2 · 2e-14 / (|u| · sin φ). With
 * |u| ≥ 1e-6 and sin φ ≥ 0.5 that is under 6e-8 px, well inside 1e-6 px. As sin φ goes to 0
 * the bound grows without limit, which is the ill-conditioning the filter excludes.
 */
const MIN_AXIS_SINE = 0.5

/** Pixel size with either sign, so flipped axes (E > 0, A < 0) are covered too. */
const signedPixelSize = fc
  .tuple(fc.double({ min: PIXEL_SIZE_MIN, max: PIXEL_SIZE_MAX, noNaN: true }), fc.boolean())
  .map(([size, negative]) => (negative ? -size : size))

/** Rotation/shear term as a fraction of the pixel size on the same axis: up to 45° rotation. */
const rotationRatio = fc.double({ min: -1, max: 1, noNaN: true })

function isWellConditioned(t: WorldFileTransform): boolean {
  return Math.abs(determinant(t)) >= MIN_AXIS_SINE * Math.hypot(t.a, t.d) * Math.hypot(t.b, t.e)
}

const transformArb: fc.Arbitrary<WorldFileTransform> = fc
  .record({
    a: signedPixelSize,
    e: signedPixelSize,
    dRatio: rotationRatio,
    bRatio: rotationRatio,
    c: fc.double({ min: -180, max: 180, noNaN: true }),
    f: fc.double({ min: -90, max: 90, noNaN: true }),
  })
  .map(({ a, e, dRatio, bRatio, c, f }) => ({
    a,
    d: dRatio * Math.abs(a),
    b: bRatio * Math.abs(e),
    e,
    c,
    f,
  }))
  .filter(isWellConditioned)

const pixelArb = fc.double({ min: PIXEL_MIN, max: PIXEL_MAX, noNaN: true })

describe('world-file transform', () => {
  // Feature: data-pipeline, Property 1: World-file transform round-trip
  // **Validates: Requirements 5.12**
  it('pixel -> [lng, lat] -> pixel returns the original pixel within 1e-6 px', () => {
    fc.assert(
      fc.property(transformArb, pixelArb, pixelArb, (t, col, row) => {
        const [lng, lat] = pixelToLngLat(t, col, row)
        const [colBack, rowBack] = lngLatToPixel(t, lng, lat)
        expect(Math.abs(colBack - col)).toBeLessThanOrEqual(TOLERANCE_PX)
        expect(Math.abs(rowBack - row)).toBeLessThanOrEqual(TOLERANCE_PX)
      }),
      { numRuns: 1000 },
    )
  })
})

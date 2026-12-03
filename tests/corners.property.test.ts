// Property test for old-map corner ordering (task 2.3).
// Pure maths only: no reads from data/raw/ or data/traced/.
// Positions are [lng, lat] (GeoJSON order); the map is viewed north up, so lat increases upward.

import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { computeCorners, type LngLat } from '../scripts/lib/worldfile.ts'
import type { WorldFileTransform } from '../scripts/lib/types.ts'

/**
 * Largest rotation generated, in degrees. The requirement covers rotations strictly under 45°.
 * Stopping at 44.99° keeps the "top edge heads mostly east" check clear of floating-point
 * noise: at 44.99° the margin is still about 2.5e-4 of the edge length.
 */
const MAX_ROTATION_DEG = 44.99

/**
 * Tolerance for comparing TL with the world-file formula, in degrees (about 0.1 µm on the
 * ground). Both sides evaluate the same affine sum, so any difference is a few ulps.
 */
const TL_TOLERANCE_DEG = 1e-12

/**
 * A north-up world file built from a pixel size, an aspect and a rotation, so the generator
 * encodes the requirement's preconditions directly:
 *
 *   column axis (one pixel right) = s     · ( cos θ,  sin θ)
 *   row axis    (one pixel down)  = s · r · ( sin θ, −cos θ)
 *
 * which gives A = s·cos θ > 0, D = s·sin θ, B = s·r·sin θ, E = −s·r·cos θ < 0 for |θ| < 45°,
 * and det = A·E − B·D = −s²·r, never 0.
 *
 * Ranges: pixel size s is 1e-6..1e-3 degrees (log-uniform), aspect r is 0.5..2 (log-uniform;
 * real scans in degree space have r ≈ cos(lat) and slightly non-square pixels), and the
 * top-left pixel centre (C, F) is kept far enough from the poles and the antimeridian that a
 * 10000 px image stays inside valid [lng, lat] ranges.
 */
const northUpTransform = fc
  .record({
    log10PixelSize: fc.double({ min: -6, max: -3, noNaN: true }),
    log2Aspect: fc.double({ min: -1, max: 1, noNaN: true }),
    rotationDeg: fc.double({ min: -MAX_ROTATION_DEG, max: MAX_ROTATION_DEG, noNaN: true }),
    c: fc.double({ min: -150, max: 150, noNaN: true }),
    f: fc.double({ min: -60, max: 60, noNaN: true }),
  })
  .map(({ log10PixelSize, log2Aspect, rotationDeg, c, f }) => {
    const s = 10 ** log10PixelSize
    const r = 2 ** log2Aspect
    const theta = (rotationDeg * Math.PI) / 180
    const transform: WorldFileTransform = {
      a: s * Math.cos(theta),
      d: s * Math.sin(theta),
      b: s * r * Math.sin(theta),
      e: -s * r * Math.cos(theta),
      c,
      f,
    }
    return transform
  })

/** Original image size in whole pixels, at least 1 × 1 (Requirement 5.13). */
const pixelCount = fc.integer({ min: 1, max: 10000 })

/** The documented world-file formula, written out here as an independent oracle. */
function worldFile(t: WorldFileTransform, col: number, row: number): LngLat {
  return [t.a * col + t.b * row + t.c, t.d * col + t.e * row + t.f]
}

/** `p − origin`, so area and turn sums work on small numbers instead of values near 150°. */
function relative(p: LngLat, origin: LngLat): LngLat {
  return [p[0] - origin[0], p[1] - origin[1]]
}

/** z-component of (b − a) × (c − b). Negative means a right (clockwise) turn at b. */
function turn(a: LngLat, b: LngLat, c: LngLat): number {
  return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
}

/** Twice the shoelace signed area. Negative means clockwise with lat up. */
function signedArea2(ring: LngLat[]): number {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i]
    const [x1, y1] = ring[(i + 1) % ring.length]
    sum += x0 * y1 - x1 * y0
  }
  return sum
}

describe('computeCorners', () => {
  // Feature: data-pipeline, Property 2: Corners are a distinct, correctly ordered quadrilateral
  // **Validates: Requirements 5.13**
  it('returns four distinct corners forming a clockwise quadrilateral in TL, TR, BR, BL order', () => {
    fc.assert(
      fc.property(northUpTransform, pixelCount, pixelCount, (t, widthPx, heightPx) => {
        // Generator guard: the transform really is north up and non-degenerate.
        expect(t.a).toBeGreaterThan(0)
        expect(t.e).toBeLessThan(0)
        expect(t.a * t.e - t.b * t.d).not.toBe(0)

        const corners = computeCorners(t, widthPx, heightPx)
        expect(corners).toHaveLength(4)
        const [tl, tr, , bl] = corners

        // TL is the transform of pixel (−0.5, −0.5), the outer corner of the top-left pixel.
        const [tlLng, tlLat] = worldFile(t, -0.5, -0.5)
        expect(Math.abs(tl[0] - tlLng)).toBeLessThanOrEqual(TL_TOLERANCE_DEG)
        expect(Math.abs(tl[1] - tlLat)).toBeLessThanOrEqual(TL_TOLERANCE_DEG)

        // Every coordinate is finite, and no two corners coincide.
        for (const p of corners) {
          expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true)
        }
        for (let i = 0; i < 4; i++) {
          for (let j = i + 1; j < 4; j++) {
            const same = corners[i][0] === corners[j][0] && corners[i][1] === corners[j][1]
            expect(same, `corners ${i} and ${j} coincide`).toBe(false)
          }
        }

        // Clockwise with lat up: negative shoelace area, and a right turn at every corner,
        // so the ring is also convex and not self-intersecting.
        const ring = corners.map((p) => relative(p, tl))
        expect(signedArea2(ring)).toBeLessThan(0)
        for (let i = 0; i < 4; i++) {
          expect(turn(ring[i], ring[(i + 1) % 4], ring[(i + 2) % 4]), `turn at corner ${(i + 1) % 4}`).toBeLessThan(0)
        }

        // TL really is top-left on the map: the top edge TL→TR heads mostly east and the left
        // edge TL→BL heads mostly south. Together with clockwise order this fixes TR, BR, BL.
        const [topDx, topDy] = relative(tr, tl)
        expect(topDx).toBeGreaterThan(Math.abs(topDy))
        const [leftDx, leftDy] = relative(bl, tl)
        expect(-leftDy).toBeGreaterThan(Math.abs(leftDx))
        // BR is the remaining corner, fixed by the clockwise turns above. It is not checked for
        // "south-east of TL": a very wide image rotated near 45° can put BR north of TL.
      }),
      { numRuns: 100 },
    )
  })
})

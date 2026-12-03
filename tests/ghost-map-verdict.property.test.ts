// Feature: ghost-map, Property 1: The verdict is well-formed and honest
//
// For any selected place, any set of traced lakes (including none) and any set of coverage
// polygons (including none), `evaluatePlace` returns exactly one Verdict kind; a place outside
// every coverage polygon is never `not-near`; and any shown distance is a multiple of 10 m within
// 5 m of the unrounded Lake_Distance.
//
// One documented exception to "within 5 m": `distanceText` never shows "about 0 m" for a positive
// distance, because 0 would read as "on" (see src/lib/verdict.ts). A distance under 5 m therefore
// shows as "about 10 m". The property asserts that floor explicitly instead of the ±5 m bound for
// those distances, and the point generator deliberately places points within a few metres of lake
// vertices so the case is exercised.
//
// Inputs are generated in memory around Bengaluru. Positions are [lng, lat]; distances in metres.
import fc from 'fast-check'
import type { Polygon, Position } from 'geojson'
import { describe, expect, it } from 'vitest'
import { evaluatePlace } from '../src/lib/evaluate.ts'
import type { LngLat } from '../src/lib/geo.ts'
import { DISPLAY_STEP_M, NEAR_THRESHOLD_M, type VerdictKind } from '../src/lib/verdict.ts'

/** Bengaluru's City_Config bbox, [west, south, east, north]. */
const BBOX = [77.45, 12.83, 77.79, 13.15] as const
const CENTRE: LngLat = [77.5986, 12.9766]

const KINDS: readonly VerdictKind[] = ['on', 'near', 'not-near', 'not-traced']
const LABELS: Record<VerdictKind, string> = {
  on: 'On a former lake bed',
  near: 'Near a former lake bed',
  'not-near': 'Not near a traced former lake',
  'not-traced': "We haven't traced old maps for this area yet",
}

/** A convex n-gon around a centre, radii in degrees (5e-4° ≈ 55 m, 4e-3° ≈ 440 m). */
function ngon(cx: number, cy: number, rx: number, ry: number, n: number, rot: number): Polygon {
  const ring: Position[] = []
  for (let i = 0; i < n; i++) {
    const a = rot + (2 * Math.PI * i) / n
    ring.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)])
  }
  ring.push(ring[0])
  return { type: 'Polygon', coordinates: [ring] }
}

const offset = (spread: number) => fc.double({ min: -spread, max: spread, noNaN: true })

const polygonArb = (spread: number, minR: number, maxR: number) =>
  fc
    .record({
      dx: offset(spread),
      dy: offset(spread),
      rx: fc.double({ min: minR, max: maxR, noNaN: true }),
      ry: fc.double({ min: minR, max: maxR, noNaN: true }),
      n: fc.integer({ min: 3, max: 10 }),
      rot: fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }),
    })
    .map(({ dx, dy, rx, ry, n, rot }) => ngon(CENTRE[0] + dx, CENTRE[1] + dy, rx, ry, n, rot))

const lakesArb = fc
  .array(polygonArb(0.01, 5e-4, 4e-3), { minLength: 0, maxLength: 5 })
  .map((geoms) => geoms.map((geometry, i) => ({ id: `lake-${String(i).padStart(2, '0')}`, geometry })))

const coverageArb = fc
  .array(polygonArb(0.01, 5e-3, 2e-2), { minLength: 0, maxLength: 3 })
  .map((geoms) => geoms.map((geometry) => ({ geometry })))

type Lakes = { id: string; geometry: Polygon }[]

/** Either a uniform point near the centre, or a point a few metres from a lake vertex. */
function pointArb(lakes: Lakes): fc.Arbitrary<LngLat> {
  const uniform = fc
    .tuple(offset(0.03), offset(0.03))
    .map(([dx, dy]): LngLat => [CENTRE[0] + dx, CENTRE[1] + dy])
  if (lakes.length === 0) return uniform
  const nearVertex = fc
    .record({
      lake: fc.integer({ min: 0, max: lakes.length - 1 }),
      vertex: fc.nat(),
      dx: offset(1e-4),
      dy: offset(1e-4),
    })
    .map(({ lake, vertex, dx, dy }): LngLat => {
      const ring = lakes[lake].geometry.coordinates[0]
      const [x, y] = ring[vertex % (ring.length - 1)]
      return [x + dx, y + dy]
    })
  return fc.oneof(uniform, nearVertex)
}

const caseArb = fc
  .tuple(lakesArb, coverageArb)
  .chain(([lakes, coverage]) => fc.record({ point: pointArb(lakes), lakes: fc.constant(lakes), coverage: fc.constant(coverage) }))

describe('Feature: ghost-map, Property 1: The verdict is well-formed and honest', () => {
  it('returns one well-formed verdict, never not-near outside coverage, with honest rounded distance', () => {
    // Validates: Requirements 4.3, 4.4, 4.5, 4.6, 11.2, 13.3
    fc.assert(
      fc.property(caseArb, ({ point, lakes, coverage }) => {
        const result = evaluatePlace(point, { lakes, coverage, bbox: BBOX })
        const { verdict, distanceM } = result

        // Exactly one Verdict kind, with that kind's label.
        expect(KINDS.filter((k) => k === verdict.kind)).toHaveLength(1)
        expect(verdict.label).toBe(LABELS[verdict.kind])

        // Outside every coverage polygon: never not-near, always not-traced, no distance claimed.
        if (!result.inCoverage) {
          expect(verdict.kind).not.toBe('not-near')
          expect(verdict.kind).toBe('not-traced')
          expect(verdict.distanceText).toBeNull()
        }

        // The kind follows the unrounded distance inside coverage.
        if (result.inCoverage) {
          if (distanceM === null) expect(verdict.kind).toBe('not-near')
          else if (distanceM === 0) expect(verdict.kind).toBe('on')
          else expect(verdict.kind).toBe(distanceM <= NEAR_THRESHOLD_M ? 'near' : 'not-near')
        }

        // Any shown distance: "about N m", N a multiple of 10, within 5 m of the unrounded
        // distance (or the documented 10 m floor for distances under 5 m).
        if (verdict.distanceText !== null) {
          const match = /^about (\d+) m$/.exec(verdict.distanceText)
          expect(match).not.toBeNull()
          const shown = Number(match![1])
          expect(distanceM).not.toBeNull()
          const d = distanceM!
          expect(shown % DISPLAY_STEP_M).toBe(0)
          if (d < DISPLAY_STEP_M / 2) expect(shown).toBe(DISPLAY_STEP_M)
          else expect(Math.abs(shown - d)).toBeLessThanOrEqual(DISPLAY_STEP_M / 2)
        }
      }),
      { numRuns: 200 },
    )
  })
})

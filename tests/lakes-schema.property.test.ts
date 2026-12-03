// Property test for the lake output schema (task 4.5).
// Inputs are generated in memory: no reads from data/raw/ or data/traced/.
// Positions are [lng, lat] (GeoJSON order) in EPSG:4326 degrees.
//
// The test targets the `CleanLake` objects returned by `cleanLakes`. Those objects feed the
// `lakes.geojson` features written later (tasks 4.6 and 9): every field except `geometry`
// becomes a feature property and `geometry` becomes the feature geometry. So a CleanLake with
// the right keys and types is what makes each written feature carry the schema of 11.1.

import fc from 'fast-check'
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson'
import { describe, expect, it } from 'vitest'
import { CONFIDENCE_LEVELS, cleanCoverage, cleanLakes } from '../scripts/lib/lakes.ts'
import type { BBox, CleanLake } from '../scripts/lib/types.ts'

const CITY_ID = 'bangalore'

/** The Bangalore City_Config bbox, [west, south, east, north]. */
const BBOX: BBox = [77.45, 12.83, 77.79, 13.15]

/**
 * Every documented CleanLake field. Typed as `Record<keyof CleanLake, true>` so the compiler
 * rejects this list if it drifts from the type, and the test rejects any key outside it.
 */
const CLEAN_LAKE_FIELDS: Record<keyof CleanLake, true> = {
  id: true,
  name: true,
  sourceMap: true,
  sourceYear: true,
  confidence: true,
  areaM2: true,
  existsToday: true,
  geometry: true,
}
const EXPECTED_KEYS = Object.keys(CLEAN_LAKE_FIELDS).sort()

/** Largest shape half-size in degrees (about 550 m), and the margin kept from the bbox edge. */
const MAX_HALF_SIZE_DEG = 5e-3
const EDGE_MARGIN_DEG = 0.05

/** Smallest shape half-size in degrees (about 11 m), far above the 7 dp output rounding. */
const MIN_HALF_SIZE_DEG = 1e-4

// ---------------------------------------------------------------------------
// Geometry generators. Every shape is simple (no self-crossing), closed, inside the bbox and
// at least 1e-4° across, so it passes validateGeometry and survives 7 dp rounding. Ring winding
// is random because QGIS exports either way and cleanLakes re-orients rings.

const center = fc.record({
  lng: fc.double({ min: BBOX[0] + EDGE_MARGIN_DEG, max: BBOX[2] - EDGE_MARGIN_DEG, noNaN: true }),
  lat: fc.double({ min: BBOX[1] + EDGE_MARGIN_DEG, max: BBOX[3] - EDGE_MARGIN_DEG, noNaN: true }),
})
const halfSize = fc.double({ min: MIN_HALF_SIZE_DEG, max: MAX_HALF_SIZE_DEG, noNaN: true })

/** A closed axis-aligned rectangle ring, counter-clockwise unless `reverse`. */
function rectRing(lng: number, lat: number, hw: number, hh: number, reverse: boolean): Position[] {
  const ring: Position[] = [
    [lng - hw, lat - hh],
    [lng + hw, lat - hh],
    [lng + hw, lat + hh],
    [lng - hw, lat + hh],
    [lng - hw, lat - hh],
  ]
  return reverse ? ring.reverse() : ring
}

const rectangle: fc.Arbitrary<Polygon> = fc
  .record({ c: center, hw: halfSize, hh: halfSize, reverse: fc.boolean() })
  .map(({ c, hw, hh, reverse }) => ({ type: 'Polygon', coordinates: [rectRing(c.lng, c.lat, hw, hh, reverse)] }))

/** A rectangle with one rectangular hole, scaled 0.2 to 0.8 about the same centre. */
const rectangleWithHole: fc.Arbitrary<Polygon> = fc
  .record({
    c: center,
    hw: halfSize,
    hh: halfSize,
    scale: fc.double({ min: 0.2, max: 0.8, noNaN: true }),
    reverseOuter: fc.boolean(),
    reverseHole: fc.boolean(),
  })
  .map(({ c, hw, hh, scale, reverseOuter, reverseHole }) => ({
    type: 'Polygon',
    coordinates: [
      rectRing(c.lng, c.lat, hw, hh, reverseOuter),
      rectRing(c.lng, c.lat, hw * scale, hh * scale, reverseHole),
    ],
  }))

/** A regular convex polygon with 3 to 12 corners, at a random rotation. */
const convexPolygon: fc.Arbitrary<Polygon> = fc
  .record({
    c: center,
    radius: halfSize,
    corners: fc.integer({ min: 3, max: 12 }),
    rotation: fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }),
    reverse: fc.boolean(),
  })
  .map(({ c, radius, corners, rotation, reverse }) => {
    const ring: Position[] = []
    for (let k = 0; k < corners; k++) {
      const angle = rotation + (2 * Math.PI * k) / corners
      ring.push([c.lng + radius * Math.cos(angle), c.lat + radius * Math.sin(angle)])
    }
    if (reverse) ring.reverse()
    ring.push([ring[0][0], ring[0][1]])
    return { type: 'Polygon', coordinates: [ring] }
  })

/** Two rectangles side by side with a gap between them, as one MultiPolygon. */
const twoPartMultiPolygon: fc.Arbitrary<MultiPolygon> = fc
  .record({
    c: center,
    hw1: halfSize,
    hh1: halfSize,
    hw2: halfSize,
    hh2: halfSize,
    gap: halfSize,
    reverse1: fc.boolean(),
    reverse2: fc.boolean(),
  })
  .map(({ c, hw1, hh1, hw2, hh2, gap, reverse1, reverse2 }) => ({
    type: 'MultiPolygon',
    coordinates: [
      [rectRing(c.lng, c.lat, hw1, hh1, reverse1)],
      [rectRing(c.lng + hw1 + gap + hw2, c.lat, hw2, hh2, reverse2)],
    ],
  }))

const lakeGeometry: fc.Arbitrary<Polygon | MultiPolygon> = fc.oneof(
  rectangle,
  rectangleWithHole,
  convexPolygon,
  twoPartMultiPolygon,
)

// ---------------------------------------------------------------------------
// Attribute generators, covering the forms a QGIS export can take for a valid lake.

/** Characters `String.prototype.trim` removes, as QGIS attribute edits can leave behind. */
const padding = fc
  .array(fc.constantFrom(' ', '\t', '\n', '\r', '\u00a0', '\u3000', '\ufeff'), { maxLength: 3 })
  .map((chars) => chars.join(''))

/** `text` with each letter upper- or lower-cased at random. */
function randomCase(text: string): fc.Arbitrary<string> {
  return fc
    .array(fc.boolean(), { minLength: text.length, maxLength: text.length })
    .map((upper) => [...text].map((ch, i) => (upper[i] ? ch.toUpperCase() : ch.toLowerCase())).join(''))
}

const padded = (core: fc.Arbitrary<string>): fc.Arbitrary<string> =>
  fc.tuple(padding, core, padding).map(([before, text, after]) => before + text + after)

/** One of high, medium, low in any case, with optional surrounding whitespace (Requirement 3.1). */
const confidence = padded(fc.constantFrom(...CONFIDENCE_LEVELS).chain(randomCase))

/** Names: arbitrary text, empty, whitespace only, "Unnamed …" in any case, padded, or null. */
const name: fc.Arbitrary<string | null> = fc.oneof(
  fc.string(),
  fc.string({ unit: 'grapheme' }),
  fc.constant(''),
  padding,
  padded(fc.tuple(randomCase('unnamed'), fc.string()).map(([prefix, rest]) => prefix + rest)),
  padded(fc.string({ minLength: 1 })),
  fc.constant(null),
)

/** `exists_today` as a boolean or QGIS NULL; the record below may also leave the key out. */
const existsToday: fc.Arbitrary<boolean | null> = fc.oneof(fc.boolean(), fc.constant(null))

/** Fids are unique per file (enforced below); values past 999 check that padding keeps digits. */
const fid = fc.oneof(fc.nat({ max: 999 }), fc.nat({ max: 1_000_000 }))

/**
 * One valid traced-lake feature. `fid` and `confidence` are always present; `name`,
 * `exists_today` and two extra QGIS columns (which cleanLakes must ignore) may be missing.
 */
const lakeFeature: fc.Arbitrary<Feature<Polygon | MultiPolygon>> = fc
  .record({
    properties: fc.record(
      {
        fid,
        confidence,
        name,
        exists_today: existsToday,
        notes: fc.string(),
        area_qgis: fc.double({ noNaN: true }),
      },
      { requiredKeys: ['fid', 'confidence'] },
    ),
    geometry: lakeGeometry,
  })
  .map(({ properties, geometry }) => ({ type: 'Feature', properties, geometry }))

const lakeFile = fc
  .uniqueArray(lakeFeature, { selector: (f) => f.properties?.fid as number, maxLength: 8 })
  .map((features) => ({ type: 'FeatureCollection', features }))

const overlay = fc.record({
  id: fc.stringMatching(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  year: fc.integer({ min: 1700, max: 2026 }),
})

/** A Coverage_File with one polygon equal to the whole bbox, so every generated lake is covered. */
const coverageFile = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { fid: 1 },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [BBOX[0], BBOX[1]],
            [BBOX[2], BBOX[1]],
            [BBOX[2], BBOX[3]],
            [BBOX[0], BBOX[3]],
            [BBOX[0], BBOX[1]],
          ],
        ],
      },
    },
  ],
}

describe('cleanLakes', () => {
  // Feature: data-pipeline, Property 7: Every lake output feature carries the required schema
  // **Validates: Requirements 11.1, 11.3**
  it('gives every lake from a valid traced-lake file the required properties and types', () => {
    fc.assert(
      fc.property(lakeFile, overlay, (file, ov) => {
        const files = {
          lakesFile: `data/traced/${CITY_ID}/lakes-${ov.id}.geojson`,
          coverageFile: `data/traced/${CITY_ID}/coverage-${ov.id}.geojson`,
        }
        const coverage = cleanCoverage(coverageFile, { ...ov, ...files }, CITY_ID, BBOX)
        expect(coverage.issues).toEqual([])
        expect(coverage.value).not.toBeNull()

        const result = cleanLakes(file, { ...ov, ...files }, CITY_ID, BBOX, coverage.value)

        // The generator only builds valid inputs, so no error may be reported.
        expect(result.issues.filter((i) => i.severity === 'error')).toEqual([])
        expect(result.value).not.toBeNull()
        const lakes = result.value as CleanLake[]
        expect(lakes).toHaveLength(file.features.length)

        for (const lake of lakes) {
          expect(Object.keys(lake).sort()).toEqual(EXPECTED_KEYS)
          expect(typeof lake.id).toBe('string')
          expect(lake.name === null || typeof lake.name === 'string').toBe(true)
          expect(typeof lake.sourceMap).toBe('string')
          expect(Number.isInteger(lake.sourceYear)).toBe(true)
          expect(CONFIDENCE_LEVELS).toContain(lake.confidence)
          expect(typeof lake.areaM2).toBe('number')
          expect(Number.isFinite(lake.areaM2)).toBe(true)
          expect(lake.areaM2).toBeGreaterThanOrEqual(0)
          expect(typeof lake.existsToday).toBe('boolean')
          expect(['Polygon', 'MultiPolygon']).toContain(lake.geometry.type)
        }
      }),
      { numRuns: 100 },
    )
  })
})

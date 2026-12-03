// Property test for reproducible builds (task 9.5).
// Inputs are generated in memory: no reads from data/raw/, data/traced/ or public/data/.
// Positions are [lng, lat] (GeoJSON order) in EPSG:4326 degrees.
//
// The test runs the pure path of the pipeline end to end, the way `scripts/city-pipeline.ts`
// does: overlays in `sortOverlays` order, then per overlay `cleanCoverage` and `cleanLakes`,
// then `computeStats` and `buildOutputFiles`. It runs twice: once on the generated inputs and
// once on a deep copy with every object's keys reversed, the lake features of each file
// shuffled, the overlay list shuffled and the concatenated lakes shuffled. Equal bytes then show
// that the output depends on the input data only, not on key order or feature order.

import fc from 'fast-check'
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson'
import { describe, expect, it } from 'vitest'
import { sortOverlays } from '../scripts/lib/config.ts'
import { CONFIDENCE_LEVELS, cleanCoverage, cleanLakes } from '../scripts/lib/lakes.ts'
import { buildOutputFiles, OUTPUT_FILE_NAMES, type OutputFile } from '../scripts/lib/outputs.ts'
import { computeStats } from '../scripts/lib/stats.ts'
import type { BBox, CleanCoverage, CleanLake, OldMapOverlay, OverlayResult } from '../scripts/lib/types.ts'

const CITY_ID = 'bangalore'

/** The Bangalore City_Config bbox, [west, south, east, north]. */
const BBOX: BBox = [77.45, 12.83, 77.79, 13.15]

/** Shape sizes in degrees: about 11 m to 550 m across, kept 0.05° away from the bbox edge. */
const MIN_HALF_SIZE_DEG = 1e-4
const MAX_HALF_SIZE_DEG = 5e-3
const EDGE_MARGIN_DEG = 0.05

// ---------------------------------------------------------------------------
// Geometry generators: simple, closed shapes inside the bbox, random winding.

const center = fc.record({
  lng: fc.double({ min: BBOX[0] + EDGE_MARGIN_DEG, max: BBOX[2] - EDGE_MARGIN_DEG, noNaN: true }),
  lat: fc.double({ min: BBOX[1] + EDGE_MARGIN_DEG, max: BBOX[3] - EDGE_MARGIN_DEG, noNaN: true }),
})
const halfSize = fc.double({ min: MIN_HALF_SIZE_DEG, max: MAX_HALF_SIZE_DEG, noNaN: true })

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

const convexPolygon: fc.Arbitrary<Polygon> = fc
  .record({
    c: center,
    radius: halfSize,
    corners: fc.integer({ min: 3, max: 10 }),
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

const twoPartMultiPolygon: fc.Arbitrary<MultiPolygon> = fc
  .record({ c: center, hw: halfSize, hh: halfSize, gap: halfSize, r1: fc.boolean(), r2: fc.boolean() })
  .map(({ c, hw, hh, gap, r1, r2 }) => ({
    type: 'MultiPolygon',
    coordinates: [[rectRing(c.lng, c.lat, hw, hh, r1)], [rectRing(c.lng + 2 * hw + gap, c.lat, hw, hh, r2)]],
  }))

const lakeGeometry: fc.Arbitrary<Polygon | MultiPolygon> = fc.oneof(rectangle, convexPolygon, twoPartMultiPolygon)

// ---------------------------------------------------------------------------
// Traced-lake files, coverage and overlays.

const lakeFeature: fc.Arbitrary<Feature<Polygon | MultiPolygon>> = fc
  .record({
    properties: fc.record(
      {
        fid: fc.nat({ max: 5000 }),
        confidence: fc.constantFrom(...CONFIDENCE_LEVELS, ' High ', 'LOW'),
        name: fc.oneof(fc.string(), fc.constant(null), fc.constant('Unnamed tank')),
        exists_today: fc.oneof(fc.boolean(), fc.constant(null)),
        notes: fc.string(),
      },
      { requiredKeys: ['fid', 'confidence'] },
    ),
    geometry: lakeGeometry,
  })
  .map(({ properties, geometry }) => ({ type: 'Feature', properties, geometry }))

/** Lake features with unique fids, as a QGIS export of one Traced_Lake_File would hold them. */
const lakeFeatures = fc.uniqueArray(lakeFeature, { selector: (f) => f.properties?.fid as number, maxLength: 6 })

/** One coverage rectangle that contains every generated lake (all lakes stay 0.05° from the bbox edge). */
const coverageFile = fc
  .double({ min: 0, max: EDGE_MARGIN_DEG / 2, noNaN: true })
  .map((inset) => ({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { fid: 1 },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [BBOX[0] + inset, BBOX[1] + inset],
              [BBOX[2] - inset, BBOX[1] + inset],
              [BBOX[2] - inset, BBOX[3] - inset],
              [BBOX[0] + inset, BBOX[3] - inset],
              [BBOX[0] + inset, BBOX[1] + inset],
            ],
          ],
        },
      },
    ],
  }))

/** An unrounded [lng, lat] inside the bbox, as `config.ts` computes corners from a world file. */
const corner = fc.tuple(
  fc.double({ min: BBOX[0], max: BBOX[2], noNaN: true }),
  fc.double({ min: BBOX[1], max: BBOX[3], noNaN: true }),
)

/** One Available_Overlay with its own lake file, coverage file and computed placement. */
const overlayInput = fc.record({
  id: fc.stringMatching(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  title: fc.string({ minLength: 1 }),
  year: fc.integer({ min: 1700, max: 2026 }),
  corners: fc.tuple(corner, corner, corner, corner),
  alignmentRmsM: fc.nat({ max: 500 }),
  lakes: lakeFeatures,
  coverage: coverageFile,
})

/** One or two overlays with distinct ids, plus the permutations used for the second run. */
const cityInput = fc
  .uniqueArray(overlayInput, { selector: (o) => o.id, minLength: 1, maxLength: 2 })
  .chain((overlays) =>
    fc.record({
      overlays: fc.constant(overlays),
      overlayOrder: fc.shuffledSubarray(
        overlays.map((_, i) => i),
        { minLength: overlays.length, maxLength: overlays.length },
      ),
      lakeOrders: fc.tuple(
        ...overlays.map((o) =>
          fc.shuffledSubarray(
            o.lakes.map((_, i) => i),
            { minLength: o.lakes.length, maxLength: o.lakes.length },
          ),
        ),
      ),
      concatSeed: fc.integer(),
    }),
  )

type OverlayInput = typeof overlayInput extends fc.Arbitrary<infer T> ? T : never

// ---------------------------------------------------------------------------
// The pure pipeline path.

function toOldMap(o: OverlayInput): OldMapOverlay {
  return {
    id: o.id,
    title: o.title,
    year: o.year,
    scale: '1:63,360',
    source: 'https://example.org/map',
    license: 'Public domain',
    imageFile: `data/raw/${CITY_ID}/${o.id}.jpg`,
    worldFile: `data/raw/${CITY_ID}/${o.id}.wld`,
    controlPointFile: `data/raw/${CITY_ID}/${o.id}.jpg.points`,
    lakesFile: `data/traced/${CITY_ID}/lakes-${o.id}.geojson`,
    coverageFile: `data/traced/${CITY_ID}/coverage-${o.id}.geojson`,
  }
}

/** Cleans and serialises one city. `shuffleLakes` reorders the concatenated lakes before stats and output. */
function build(overlays: readonly OverlayInput[], shuffleLakes: (lakes: CleanLake[]) => CleanLake[]): OutputFile[] {
  const results: OverlayResult[] = []
  const coverage: CleanCoverage[] = []
  let lakes: CleanLake[] = []
  const sorted = sortOverlays(overlays)
  for (const o of sorted) {
    const overlay = toOldMap(o)
    results.push({
      id: o.id,
      available: true,
      image: `data/${CITY_ID}/oldmap-${o.id}.jpg`,
      coordinates: o.corners,
      alignmentRmsM: o.alignmentRmsM,
    })
    const cov = cleanCoverage(o.coverage, overlay, CITY_ID, BBOX)
    expect(cov.issues).toEqual([])
    coverage.push(...(cov.value ?? []))
    const cleaned = cleanLakes({ type: 'FeatureCollection', features: o.lakes }, overlay, CITY_ID, BBOX, cov.value)
    expect(cleaned.issues.filter((i) => i.severity === 'error')).toEqual([])
    lakes.push(...(cleaned.value ?? []))
  }
  lakes = shuffleLakes(lakes)
  const stats = computeStats({ lakes, floodPoints: [], drains: [], overlays: sorted.map(toOldMap) })
  return buildOutputFiles({ overlays: results, lakes, coverage, floodPoints: [], drains: [], stats })
}

/** A deep copy with every object's keys in reverse order. Array order is kept. */
function reverseKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map(reverseKeys) as T
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value).reverse()) out[key] = reverseKeys((value as Record<string, unknown>)[key])
    return out as T
  }
  return value
}

/** A deterministic Fisher–Yates shuffle driven by a small LCG, so fast-check can replay it. */
function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = [...items]
  let s = seed >>> 0
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    const j = s % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** True when any number in the parsed JSON is -0. */
function hasNegativeZero(text: string): boolean {
  let found = false
  JSON.parse(text, (_key, v: unknown) => {
    if (Object.is(v, -0)) found = true
    return v
  })
  return found
}

describe('buildOutputFiles', () => {
  // Feature: data-pipeline, Property 8: Builds are reproducible
  // **Validates: Requirements 11.5, 11.7**
  it('gives byte-identical Output_Files for the same city data in any key or feature order', () => {
    fc.assert(
      fc.property(cityInput, ({ overlays, overlayOrder, lakeOrders, concatSeed }) => {
        const first = build(overlays, (lakes) => lakes)

        const copy = reverseKeys(overlays)
        const reordered = overlayOrder.map((i) => ({
          ...copy[i],
          lakes: lakeOrders[i].map((k) => copy[i].lakes[k]),
        }))
        const second = build(reordered, (lakes) => seededShuffle(lakes, concatSeed))

        expect(first.map((f) => f.name)).toEqual([...OUTPUT_FILE_NAMES])
        expect(second).toEqual(first)
        for (const file of first) {
          expect(file.content.endsWith('\n') && !file.content.endsWith('\n\n')).toBe(true)
          expect(hasNegativeZero(file.content)).toBe(false)
          expect(file.content).not.toMatch(/[:[,]\s*-0(?![.\deE])/)
        }
      }),
      { numRuns: 100 },
    )
  })
})

// Example tests for the lake halo ground widths (ghost-map task 10.2, Requirements 6.2, 6.3, 6.5).
// Widths are measured with turf: every vertex of a band's rings is measured to the nearest edge of
// the lake it was buffered from, and must sit at the requested ground distance within 1 m (well
// inside the 10% the requirement allows).
import { lineString, pointToLineDistance } from '@turf/turf'
import type { MultiPolygon, Polygon, Position } from 'geojson'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { OverlayResult } from '../src/cities/types.ts'
import type { CityLake } from '../src/lib/data.ts'
import { NEAR_THRESHOLD_M } from '../src/lib/verdict.ts'
import { haloBands, haloLayerSpecs, type HaloCollection } from '../src/map/layers.ts'

const TOLERANCE_M = 1
const RMS_M = 66

const overlays: OverlayResult[] = JSON.parse(
  readFileSync(new URL('./fixtures/city/overlays.json', import.meta.url), 'utf8'),
) as OverlayResult[]

interface FixtureFeature {
  properties: Omit<CityLake, 'geometry'>
  geometry: Polygon | MultiPolygon
}
const fixtureLakes: CityLake[] = (
  JSON.parse(readFileSync(new URL('./fixtures/city/lakes.geojson', import.meta.url), 'utf8')) as {
    features: FixtureFeature[]
  }
).features.map((f) => ({ ...f.properties, geometry: f.geometry }))

/** All rings of a Polygon or MultiPolygon. */
function rings(g: Polygon | MultiPolygon): Position[][] {
  return g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()
}

/** Ground distance in metres from a point to the nearest edge (outer ring or hole) of a lake. */
function distanceToEdgeM(p: Position, lake: Polygon | MultiPolygon): number {
  return Math.min(
    ...rings(lake).map((ring) => pointToLineDistance(p, lineString(ring), { units: 'meters' })),
  )
}

/** Min and max distance from every band vertex to the lake edge. */
function ringDistanceRange(band: Polygon | MultiPolygon, lake: Polygon | MultiPolygon): [number, number] {
  const ds = rings(band)
    .flat()
    .map((p) => distanceToEdgeM(p, lake))
  return [Math.min(...ds), Math.max(...ds)]
}

function bandFor(c: HaloCollection, lakeId: string): Polygon | MultiPolygon {
  const f = c.features.find((x) => x.properties.lakeId === lakeId)
  if (!f) throw new Error(`no band for ${lakeId}`)
  return f.geometry
}

/** An axis-aligned square lake of side `sideDeg` centred at [lng, lat], optionally with a hole. */
function squareLake(id: string, lng: number, lat: number, sideDeg: number, holeDeg = 0): CityLake {
  const sq = (h: number): Position[] => [
    [lng - h, lat - h],
    [lng + h, lat - h],
    [lng + h, lat + h],
    [lng - h, lat + h],
    [lng - h, lat - h],
  ]
  const coordinates = [sq(sideDeg / 2)]
  // Holes wind clockwise (RFC 7946).
  if (holeDeg > 0) coordinates.push(sq(holeDeg / 2).reverse())
  return {
    id,
    name: null,
    sourceMap: 'blr-1914',
    sourceYear: 1914,
    confidence: 'medium',
    areaM2: 0,
    existsToday: false,
    geometry: { type: 'Polygon', coordinates },
  }
}

// The Bengaluru bbox runs from 12.83°N to 13.15°N; test its south edge, centre and north edge.
const LATITUDES = [12.83, 12.99, 13.15]

describe('haloBands ground widths', () => {
  it.each(LATITUDES)('puts the uncertainty and near rings at RMS and 100 m at latitude %s', (lat) => {
    const lake = squareLake(`sq-${lat}`, 77.6, lat, 0.004)
    const bands = haloBands([lake], overlays)

    const [uMin, uMax] = ringDistanceRange(bandFor(bands.uncertainty, lake.id), lake.geometry)
    expect(uMin).toBeGreaterThan(RMS_M - TOLERANCE_M)
    expect(uMax).toBeLessThan(RMS_M + TOLERANCE_M)

    const [nMin, nMax] = ringDistanceRange(bandFor(bands.near, lake.id), lake.geometry)
    expect(nMin).toBeGreaterThan(NEAR_THRESHOLD_M - TOLERANCE_M)
    expect(nMax).toBeLessThan(NEAR_THRESHOLD_M + TOLERANCE_M)
  })

  it('holds the widths for every real traced lake in the fixture', () => {
    expect(fixtureLakes.length).toBeGreaterThan(0)
    const bands = haloBands(fixtureLakes, overlays)
    for (const lake of fixtureLakes) {
      const [uMin, uMax] = ringDistanceRange(bandFor(bands.uncertainty, lake.id), lake.geometry)
      expect(uMin, lake.id).toBeGreaterThan(RMS_M - TOLERANCE_M)
      expect(uMax, lake.id).toBeLessThan(RMS_M + TOLERANCE_M)
      const [nMin, nMax] = ringDistanceRange(bandFor(bands.near, lake.id), lake.geometry)
      expect(nMin, lake.id).toBeGreaterThan(NEAR_THRESHOLD_M - TOLERANCE_M)
      expect(nMax, lake.id).toBeLessThan(NEAR_THRESHOLD_M + TOLERANCE_M)
    }
  })

  it('keeps the same ground width at every zoom: geometry is metres in [lng, lat], sizing has no zoom term', () => {
    // MapLibre reprojects [lng, lat] polygons every frame, so a band's ground width can only drift
    // with zoom if something sizes it in screen pixels. Nothing does: the bands take no zoom input,
    // and no layer uses a line, a pixel width or a `zoom` expression.
    const lake = squareLake('any-zoom', 77.6, 12.99, 0.004)
    expect(haloBands([lake], overlays)).toEqual(haloBands([lake], overlays))
    for (const emphasis of [null, 'any-zoom']) {
      for (const spec of haloLayerSpecs(emphasis)) {
        expect(spec.type).toBe('fill')
        const json = JSON.stringify(spec)
        expect(json).not.toMatch(/"zoom"/)
        expect(json).not.toMatch(/line-width|line-blur|fill-translate/)
      }
    }
  })
})

describe('haloBands structure', () => {
  it('handles a lake whose sourceMap matches no overlay without crashing', () => {
    const lake = { ...squareLake('orphan', 77.6, 12.99, 0.004), sourceMap: 'no-such-map' }
    const bands = haloBands([lake], overlays)
    expect(bands.bed.features).toHaveLength(1)
    expect(bands.uncertainty.features).toHaveLength(0)
    const [nMin, nMax] = ringDistanceRange(bandFor(bands.near, 'orphan'), lake.geometry)
    expect(nMin).toBeGreaterThan(NEAR_THRESHOLD_M - TOLERANCE_M)
    expect(nMax).toBeLessThan(NEAR_THRESHOLD_M + TOLERANCE_M)
  })

  it('tags every feature in every band with its lake id and band name', () => {
    const bands = haloBands(fixtureLakes, overlays)
    const ids = fixtureLakes.map((l) => l.id).sort()
    for (const name of ['bed', 'uncertainty', 'near'] as const) {
      const features = bands[name].features
      expect(features.map((f) => f.properties.lakeId).sort()).toEqual(ids)
      for (const f of features) expect(f.properties.band).toBe(name)
    }
  })

  it('keeps all three bands for a lake with a hole, with the hole edge buffered too', () => {
    // ~1.1 km square lake with a ~550 m hole: a 100 m inward buffer of the hole still leaves a hole.
    const lake = squareLake('holed', 77.6, 12.99, 0.01, 0.005)
    const bands = haloBands([lake], overlays)
    expect(bandFor(bands.bed, 'holed')).toEqual(lake.geometry)
    for (const [band, metres] of [
      [bands.uncertainty, RMS_M],
      [bands.near, NEAR_THRESHOLD_M],
    ] as const) {
      const g = bandFor(band, 'holed')
      expect(rings(g).length).toBeGreaterThanOrEqual(2)
      const [min, max] = ringDistanceRange(g, lake.geometry)
      expect(min).toBeGreaterThan(metres - TOLERANCE_M)
      expect(max).toBeLessThan(metres + TOLERANCE_M)
    }
  })
})

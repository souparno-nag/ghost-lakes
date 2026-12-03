// Example sanity checks for `evaluatePlace` (ghost-map task 5.1, Requirements 4.1–4.6).
// The universal verdict property is task 5.2; these pin a few concrete places and confirm the
// app agrees with `data:check` (`presetVerdicts`) for the same inputs.
import type { Polygon } from 'geojson'
import { describe, expect, it } from 'vitest'
import { evaluatePlace } from '../src/lib/evaluate.ts'
import { presetVerdicts } from '../scripts/lib/presets.ts'
import type { CleanCoverage, CleanLake } from '../scripts/lib/types.ts'

const square = (lng: number, lat: number, half: number): Polygon => ({
  type: 'Polygon',
  coordinates: [
    [
      [lng - half, lat - half],
      [lng + half, lat - half],
      [lng + half, lat + half],
      [lng - half, lat + half],
      [lng - half, lat - half],
    ],
  ],
})

const lake = { id: 'lake-a', geometry: square(77.6, 12.97, 0.001) }
const coverage = [{ geometry: square(77.6, 12.97, 0.01) }]
const bbox = [77.45, 12.83, 77.79, 13.15] as const
const data = { lakes: [lake], coverage, bbox }

describe('evaluatePlace', () => {
  it('a point inside the lake is "on" with distance 0', () => {
    const e = evaluatePlace([77.6, 12.97], data)
    expect(e).toMatchObject({ inBbox: true, inCoverage: true, distanceM: 0 })
    expect(e.verdict.kind).toBe('on')
    expect(e.nearest?.lake.id).toBe('lake-a')
  })

  it('a point about 54 m east of the edge is "near", with the unrounded distance kept', () => {
    const e = evaluatePlace([77.6015, 12.97], data)
    expect(e.verdict.kind).toBe('near')
    expect(e.distanceM).toBeGreaterThan(50)
    expect(e.distanceM).toBeLessThan(60)
    expect(e.verdict.distanceText).toBe('about 50 m')
  })

  it('a far point inside coverage is "not-near"', () => {
    expect(evaluatePlace([77.608, 12.97], data).verdict.kind).toBe('not-near')
  })

  it('outside coverage is "not-traced", but the nearest lake is still reported', () => {
    const e = evaluatePlace([77.7, 12.97], data)
    expect(e).toMatchObject({ inBbox: true, inCoverage: false })
    expect(e.verdict.kind).toBe('not-traced')
    expect(e.nearest?.lake.id).toBe('lake-a')
  })

  it('outside the bbox reports inBbox false', () => {
    expect(evaluatePlace([78.5, 12.97], data).inBbox).toBe(false)
  })

  it('no traced lakes inside coverage is "not-near" with null distance', () => {
    const e = evaluatePlace([77.6, 12.97], { lakes: [], coverage, bbox })
    expect(e).toMatchObject({ distanceM: null, nearest: null })
    expect(e.verdict.kind).toBe('not-near')
  })

  it('agrees with data:check presetVerdicts for the same places', () => {
    const cleanLake = {
      ...lake,
      name: null,
      sourceMap: 'm',
      sourceYear: 1914,
      confidence: 'high',
      areaM2: 1,
      existsToday: false,
    } as CleanLake
    const cleanCoverage = coverage.map((c) => ({ ...c, sourceMap: 'm', sourceYear: 1914 })) as CleanCoverage[]
    const points: [number, number][] = [
      [77.6, 12.97],
      [77.6015, 12.97],
      [77.608, 12.97],
      [77.7, 12.97],
    ]
    const presets = presetVerdicts(
      points.map((lngLat, i) => ({ name: `p${i}`, lngLat })),
      [cleanLake],
      cleanCoverage,
    )
    points.forEach((p, i) => {
      const e = evaluatePlace(p, { lakes: [cleanLake], coverage: cleanCoverage, bbox })
      expect(e.verdict).toEqual(presets[i].verdict)
      expect(e.distanceM).toBe(presets[i].distanceM)
    })
  })
})

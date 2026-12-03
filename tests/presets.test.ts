import { describe, expect, it } from 'vitest'
import type { Polygon } from 'geojson'
import { describePresetVerdict, inCoverage, presetVerdicts } from '../scripts/lib/presets.ts'
import type { CleanCoverage, CleanLake } from '../scripts/lib/types.ts'

function square(w: number, s: number, e: number, n: number): Polygon {
  return { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }
}

const lake: CleanLake = {
  id: 'testcity-m-001',
  name: 'Test Tank',
  sourceMap: 'm',
  sourceYear: 1914,
  confidence: 'high',
  areaM2: 1,
  existsToday: false,
  geometry: square(77.6, 12.97, 77.61, 12.98),
}
const coverage: CleanCoverage[] = [{ sourceMap: 'm', sourceYear: 1914, geometry: square(77.58, 12.95, 77.63, 13.0) }]

describe('presetVerdicts', () => {
  const rows = presetVerdicts(
    [
      { name: 'Inside', lngLat: [77.605, 12.975] },
      { name: 'Edge plus 50 m', lngLat: [77.6104614, 12.975] },
      { name: 'Far', lngLat: [77.625, 12.995] },
      { name: 'Outside coverage', lngLat: [77.605, 12.94] },
    ],
    [lake],
    coverage,
  )

  it('keeps config order and gives each verdict', () => {
    expect(rows.map((r) => r.name)).toEqual(['Inside', 'Edge plus 50 m', 'Far', 'Outside coverage'])
    expect(rows.map((r) => r.verdict.kind)).toEqual(['on', 'near', 'not-near', 'not-traced'])
  })

  it('reports the nearest lake and unrounded distance, also outside coverage', () => {
    expect(rows[0]).toMatchObject({ inCoverage: true, distanceM: 0, nearestLake: { id: 'testcity-m-001' } })
    expect(rows[1].distanceM).toBeGreaterThan(45)
    expect(rows[1].distanceM).toBeLessThan(55)
    expect(rows[3].inCoverage).toBe(false)
    expect(rows[3].nearestLake?.name).toBe('Test Tank')
  })

  it('handles a city with no traced lakes', () => {
    const [row] = presetVerdicts([{ name: 'A', lngLat: [77.605, 12.975] }], [], coverage)
    expect(row).toMatchObject({ nearestLake: null, distanceM: null, verdict: { kind: 'not-near' } })
    expect(describePresetVerdict(row)).toContain('no traced lakes')
  })
})

describe('inCoverage', () => {
  it('counts the coverage edge as inside', () => {
    expect(inCoverage([77.58, 12.97], coverage)).toBe(true)
    expect(inCoverage([77.57, 12.97], coverage)).toBe(false)
    expect(inCoverage([77.6, 12.97], [])).toBe(false)
  })
})

describe('describePresetVerdict', () => {
  it('prints the verdict, the rounded and unrounded distance, and flags lakes that still exist', () => {
    const [row] = presetVerdicts([{ name: 'Far', lngLat: [77.625, 12.995] }], [{ ...lake, existsToday: true }], coverage)
    const line = describePresetVerdict(row)
    expect(line).toMatch(/^Far \[77\.6250000, 12\.9950000\]: Not near a traced former lake \(about \d+ m\)\. /)
    expect(line).toContain('Nearest: Test Tank (testcity-m-001, still a lake today), ')
  })
})

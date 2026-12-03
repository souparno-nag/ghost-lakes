// Unit tests for traced lake and coverage cleaning (task 4.4).
// Reads only tests/fixtures/: lakes-valid.geojson (4 small lakes, one with a hole, one wound
// clockwise with 9 dp coordinates), lakes-typos.geojson (an "emedium" confidence, two lakes named
// "Twin Tank", an "Unnamed pond") and coverage-valid.geojson (one polygon around both). Other
// cases are in-memory edits of a fresh fixture copy or inline objects. Positions are [lng, lat].
import { readFileSync } from 'node:fs'
import { area, booleanClockwise } from '@turf/turf'
import type { FeatureCollection, Polygon, Position } from 'geojson'
import { describe, expect, it } from 'vitest'
import { cleanCoverage, cleanLakes, FID_PAD_DIGITS, lakeId } from '../scripts/lib/lakes.ts'
import type { Issue } from '../scripts/lib/result.ts'
import type { BBox, CleanCoverage, CleanLake, OldMapOverlay } from '../scripts/lib/types.ts'

const CITY = 'bangalore'
const BBOX: BBox = [77.45, 12.83, 77.79, 13.15]
const VALID_FILE = 'tests/fixtures/lakes-valid.geojson'
const TYPOS_FILE = 'tests/fixtures/lakes-typos.geojson'
const COVERAGE_FILE = 'tests/fixtures/coverage-valid.geojson'

type Overlay = Pick<OldMapOverlay, 'id' | 'year' | 'lakesFile' | 'coverageFile'>
const OVERLAY: Overlay = { id: 'blr-1914', year: 1914, lakesFile: VALID_FILE, coverageFile: COVERAGE_FILE }

/** A parsed QGIS export. Properties are loose on purpose: the tests break them in memory. */
type Fixture = FeatureCollection<Polygon, Record<string, unknown>>

/** A fresh parse of a fixture on every call, so a test can edit its copy freely. */
const readFixture = (name: string): Fixture =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')) as Fixture

const validLakes = (): Fixture => readFixture('lakes-valid.geojson')
const typoLakes = (): Fixture => readFixture('lakes-typos.geojson')

/** The cleaned coverage fixture for `overlay`; it must clean without any issue. */
function coverageFor(overlay: Overlay = OVERLAY): CleanCoverage[] {
  const { value, issues } = cleanCoverage(readFixture('coverage-valid.geojson'), overlay, CITY, BBOX)
  expect(issues).toEqual([])
  if (value === null) throw new Error('coverage fixture did not clean')
  return value
}

/** cleanLakes against the coverage fixture, with issues naming `file`. */
function clean(fc: unknown, file = VALID_FILE, overlay: Overlay = OVERLAY) {
  return cleanLakes(fc, { ...overlay, lakesFile: file }, CITY, BBOX, coverageFor(overlay))
}

/** cleanLakes on an input that must give lakes and no error. */
function cleanOk(fc: unknown, file = VALID_FILE): { lakes: CleanLake[]; issues: Issue[] } {
  const { value, issues } = clean(fc, file)
  expect(issues.filter((i) => i.severity === 'error')).toEqual([])
  if (value === null) throw new Error('expected cleaned lakes')
  return { lakes: value, issues }
}

/** cleanLakes on an input that must fail; the value is null whenever an error is reported. */
function cleanFails(fc: unknown, file = VALID_FILE): Issue[] {
  const { value, issues } = clean(fc, file)
  expect(value).toBeNull()
  return issues
}

const ofRule = (issues: Issue[], rule: string): Issue[] => issues.filter((i) => i.rule === rule)
const byFid = (lakes: CleanLake[], fid: number): CleanLake => {
  const lake = lakes.find((l) => l.id === lakeId(CITY, OVERLAY.id, fid))
  if (lake === undefined) throw new Error(`no lake with fid ${fid}`)
  return lake
}
const featureWithFid = (fc: Fixture, fid: number) => {
  const f = fc.features.find((x) => x.properties.fid === fid)
  if (f === undefined) throw new Error(`fixture has no fid ${fid}`)
  return f
}

/** Move every position of a polygon by (dLng, dLat) degrees. */
const shift = (g: Polygon, dLng: number, dLat: number): Polygon => ({
  type: 'Polygon',
  coordinates: g.coordinates.map((ring) => ring.map(([lng, lat]): Position => [lng + dLng, lat + dLat])),
})

const allPositions = (lake: CleanLake): Position[] =>
  lake.geometry.type === 'Polygon' ? lake.geometry.coordinates.flat() : lake.geometry.coordinates.flat(2)

describe('lakeId', () => {
  it('pads the fid to 3 digits after the city and map ids', () => {
    expect(FID_PAD_DIGITS).toBe(3)
    expect(lakeId('bangalore', 'blr-1914', 1)).toBe('bangalore-blr-1914-001')
    expect(lakeId('bangalore', 'blr-1914', 42)).toBe('bangalore-blr-1914-042')
    expect(lakeId('bangalore', 'blr-1914', 0)).toBe('bangalore-blr-1914-000')
  })

  it('keeps every digit of a fid of 1000 or more', () => {
    expect(lakeId('bangalore', 'blr-1914', 1234)).toBe('bangalore-blr-1914-1234')
  })

  it.each([-1, 1.5, Number.NaN])('throws a RangeError for fid %s', (fid) => {
    expect(() => lakeId('bangalore', 'blr-1914', fid)).toThrow(RangeError)
  })
})

describe('cleanCoverage', () => {
  it('cleans the coverage fixture into one polygon tagged with the overlay id and year (7.1)', () => {
    const fc = readFixture('coverage-valid.geojson')
    const [only, ...rest] = coverageFor()
    expect(rest).toEqual([])
    expect(only).toEqual({ sourceMap: 'blr-1914', sourceYear: 1914, geometry: fc.features[0].geometry })
  })

  it('reports a 7.2 error and gives no value for a file with zero features', () => {
    const { value, issues } = cleanCoverage({ type: 'FeatureCollection', features: [] }, OVERLAY, CITY, BBOX)
    expect(value).toBeNull()
    expect(issues).toEqual([
      { severity: 'error', cityId: CITY, file: COVERAGE_FILE, rule: '7.2', message: expect.stringContaining('blr-1914') },
    ])
    expect(issues[0].message).toContain('no features')
  })

  it('reports a 7.2 error when no feature is a Polygon or MultiPolygon', () => {
    const fc = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { fid: 1 }, geometry: { type: 'Point', coordinates: [77.6, 12.97] } }],
    }
    const { value, issues } = cleanCoverage(fc, OVERLAY, CITY, BBOX)
    expect(value).toBeNull()
    expect(issues.map((i) => i.rule).sort()).toEqual(['4.1', '7.2'])
    expect(ofRule(issues, '7.2')[0].message).toContain('none is a Polygon or MultiPolygon')
  })

  it('reports a 4.1 error for a file that is not a FeatureCollection', () => {
    const fc = readFixture('coverage-valid.geojson').features[0]
    const { value, issues } = cleanCoverage(fc, OVERLAY, CITY, BBOX)
    expect(value).toBeNull()
    expect(issues).toEqual([
      { severity: 'error', cityId: CITY, file: COVERAGE_FILE, rule: '4.1', message: expect.stringContaining('"Feature"') },
    ])
  })
})

describe('cleanLakes: the valid fixture', () => {
  it('cleans all 4 lakes with no issues, sorted by id whatever the file order', () => {
    const { lakes, issues } = cleanOk(validLakes())
    expect(issues).toEqual([])
    expect(lakes.map((l) => l.id)).toEqual([
      'bangalore-blr-1914-001',
      'bangalore-blr-1914-002',
      'bangalore-blr-1914-003',
      'bangalore-blr-1914-004',
    ])
  })

  it('takes sourceMap, sourceYear and the id prefix from the overlay (3.7, 3.9)', () => {
    const other: Overlay = { ...OVERLAY, id: 'test-map', year: 1950 }
    const { value, issues } = clean(validLakes(), VALID_FILE, other)
    expect(issues).toEqual([])
    expect(value?.map((l) => [l.id, l.sourceMap, l.sourceYear])).toEqual([
      ['bangalore-test-map-001', 'test-map', 1950],
      ['bangalore-test-map-002', 'test-map', 1950],
      ['bangalore-test-map-003', 'test-map', 1950],
      ['bangalore-test-map-004', 'test-map', 1950],
    ])
  })

  it('normalises confidence by trimming and lower-casing (3.1)', () => {
    const { lakes } = cleanOk(validLakes())
    expect(byFid(lakes, 1).confidence).toBe('high') // " High " in the file
    expect(lakes.map((l) => l.confidence)).toEqual(['high', 'medium', 'medium', 'low'])
  })

  it('trims names and turns a blank name into null (3.2, 3.3)', () => {
    const { lakes } = cleanOk(validLakes())
    expect(byFid(lakes, 1).name).toBe('North Tank')
    expect(byFid(lakes, 3).name).toBe('East Tank') // "  East Tank  " in the file
    expect(byFid(lakes, 4).name).toBeNull() // "   " in the file
  })

  it('keeps exists_today and defaults a missing or null value to false (3.4)', () => {
    const { lakes } = cleanOk(validLakes())
    expect(byFid(lakes, 1).existsToday).toBe(true)
    expect(byFid(lakes, 2).existsToday).toBe(false)
    expect(byFid(lakes, 3).existsToday).toBe(false) // null in the file
    expect(byFid(lakes, 4).existsToday).toBe(false) // key missing in the file
  })

  it('writes areaM2 as turf.area rounded to the nearest square metre (3.8)', () => {
    const input = validLakes()
    const { lakes } = cleanOk(input)
    for (const lake of lakes) {
      expect(Number.isInteger(lake.areaM2)).toBe(true)
      expect(lake.areaM2).toBe(Math.round(area(lake.geometry)))
      const fid = Number(lake.id.slice(-3))
      const raw = area(featureWithFid(input, fid).geometry)
      if (fid === 3) {
        // fid 3 has 9 dp corners. Rounding them to 7 dp moves each edge by up to about 5 mm, which
        // changes this ~200 000 m² lake by about 1 m², so allow a relative difference of 1e-5.
        expect(Math.abs(lake.areaM2 - raw) / raw).toBeLessThan(1e-5)
      } else {
        // Already at 7 dp: rounding the area is the only change.
        expect(Math.abs(lake.areaM2 - raw)).toBeLessThanOrEqual(0.5)
      }
    }
  })

  it('subtracts the hole from the area of the lake with an island (3.8)', () => {
    const input = validLakes()
    const { lakes } = cleanOk(input)
    const [outer, hole] = featureWithFid(input, 2).geometry.coordinates
    const ring = (r: Position[]): Polygon => ({ type: 'Polygon', coordinates: [r] })
    expect(byFid(lakes, 2).areaM2).toBe(Math.round(area(ring(outer)) - area(ring(hole))))
  })

  it('rounds every output coordinate to 7 decimal places (4.7)', () => {
    const { lakes } = cleanOk(validLakes())
    for (const lake of lakes) {
      for (const [lng, lat] of allPositions(lake)) {
        expect(Number(lng.toFixed(7))).toBe(lng)
        expect(Number(lat.toFixed(7))).toBe(lat)
      }
    }
    // fid 3 is drawn clockwise with 9 dp positions; it comes out rounded and counter-clockwise.
    expect(byFid(lakes, 3).geometry).toEqual({
      type: 'Polygon',
      coordinates: [
        [
          [77.6101235, 12.9701235],
          [77.6145679, 12.9701235],
          [77.6145679, 12.9739877],
          [77.6101235, 12.9739877],
          [77.6101235, 12.9701235],
        ],
      ],
    })
  })

  it('orients exterior rings counter-clockwise and holes clockwise (4.8)', () => {
    const input = validLakes()
    // The fixture has the island hole wound counter-clockwise and fid 3's exterior clockwise.
    expect(booleanClockwise(featureWithFid(input, 2).geometry.coordinates[1])).toBe(false)
    expect(booleanClockwise(featureWithFid(input, 3).geometry.coordinates[0])).toBe(true)

    const { lakes } = cleanOk(input)
    for (const lake of lakes) {
      if (lake.geometry.type !== 'Polygon') throw new Error('fixture lakes are Polygons')
      const [exterior, ...holes] = lake.geometry.coordinates
      expect(booleanClockwise(exterior)).toBe(false)
      for (const hole of holes) expect(booleanClockwise(hole)).toBe(true)
    }
    expect(byFid(lakes, 2).geometry.coordinates).toHaveLength(2)
  })

  it('does not change its input', () => {
    const input = validLakes()
    cleanOk(input)
    expect(input).toEqual(validLakes())
  })
})

describe('cleanLakes: the typos fixture', () => {
  it('reports "emedium" as a 3.1 error naming the fid and the value, without correcting it', () => {
    const issues = cleanFails(typoLakes(), TYPOS_FILE)
    const errors = issues.filter((i) => i.severity === 'error')
    expect(errors).toEqual([
      { severity: 'error', cityId: CITY, file: TYPOS_FILE, fid: 1, rule: '3.1', message: expect.stringContaining('"emedium"') },
    ])
    expect(errors[0].message).toContain('fix it in QGIS')
  })

  it('keeps both lakes with the same cleaned name under distinct ids and warns once (3.10)', () => {
    const fc = typoLakes()
    fc.features = fc.features.filter((f) => f.properties.fid !== 1) // set the "emedium" lake aside
    const { lakes, issues } = cleanOk(fc, TYPOS_FILE)

    const twins = lakes.filter((l) => l.name === 'Twin Tank') // fid 3 is "Twin Tank " in the file
    expect(twins.map((l) => l.id)).toEqual(['bangalore-blr-1914-002', 'bangalore-blr-1914-003'])

    expect(issues).toEqual([
      { severity: 'warning', cityId: CITY, file: TYPOS_FILE, rule: '3.10', message: expect.stringContaining('"Twin Tank"') },
    ])
    expect(issues[0].message).toContain('bangalore-blr-1914-002')
    expect(issues[0].message).toContain('bangalore-blr-1914-003')
  })

  it('still reports the duplicate-name Warning alongside the confidence error', () => {
    const issues = cleanFails(typoLakes(), TYPOS_FILE)
    expect(issues.map((i) => [i.severity, i.rule])).toEqual([
      ['error', '3.1'],
      ['warning', '3.10'],
    ])
  })

  it('turns "Unnamed pond" into a null name (3.2)', () => {
    const fc = typoLakes()
    fc.features = fc.features.filter((f) => f.properties.fid !== 1)
    const { lakes } = cleanOk(fc, TYPOS_FILE)
    expect(byFid(lakes, 4).name).toBeNull()
  })
})

describe('cleanLakes: name rules (3.2, 3.3)', () => {
  const nameOf = (name: unknown): string | null => {
    const fc = validLakes()
    featureWithFid(fc, 1).properties.name = name
    return byFid(cleanOk(fc).lakes, 1).name
  }

  it.each(['', 'unnamed', 'UNNAMED tank', '  Unnamed pond  ', null])('gives null for %j', (name) => {
    expect(nameOf(name)).toBeNull()
  })

  it('keeps a name that only contains "unnamed" after its start', () => {
    expect(nameOf(' Old Unnamed Tank ')).toBe('Old Unnamed Tank')
  })

  it('reports a non-text name as a 3.3 error', () => {
    const fc = validLakes()
    featureWithFid(fc, 1).properties.name = 7
    expect(cleanFails(fc)).toEqual([
      { severity: 'error', cityId: CITY, file: VALID_FILE, fid: 1, rule: '3.3', message: expect.stringContaining('7') },
    ])
  })
})

describe('cleanLakes: confidence rule (3.1)', () => {
  it.each([
    ['missing', undefined],
    ['null', null],
    ['a number', 2],
    ['"very high"', 'very high'],
  ])('reports a %s confidence as an error naming the fid', (_label, confidence) => {
    const fc = validLakes()
    featureWithFid(fc, 4).properties.confidence = confidence
    expect(cleanFails(fc)).toEqual([
      { severity: 'error', cityId: CITY, file: VALID_FILE, fid: 4, rule: '3.1', message: expect.any(String) },
    ])
  })
})

describe('cleanLakes: exists_today rule (3.5)', () => {
  it.each(['true', 'false', 1, 0, 'yes'])('reports exists_today %j as an error naming the fid', (value) => {
    const fc = validLakes()
    featureWithFid(fc, 2).properties.exists_today = value
    const issues = cleanFails(fc)
    expect(issues).toEqual([
      { severity: 'error', cityId: CITY, file: VALID_FILE, fid: 2, rule: '3.5', message: expect.any(String) },
    ])
    expect(issues[0].message).toContain(JSON.stringify(value))
  })
})

describe('cleanLakes: fid rule (3.6)', () => {
  it('reports a feature with no fid by its position in file order', () => {
    const fc = validLakes()
    delete fc.features[2].properties.fid
    const issues = cleanFails(fc)
    expect(issues).toEqual([
      { severity: 'error', cityId: CITY, file: VALID_FILE, rule: '3.6', message: expect.stringContaining('feature 3 in file order') },
    ])
    expect(issues[0].message).toContain('no fid')
  })

  it.each([2.5, '3', -1])('reports fid %j as not a whole number of 0 or more', (fid) => {
    const fc = validLakes()
    fc.features[2].properties.fid = fid
    expect(ofRule(cleanFails(fc), '3.6')).toHaveLength(1)
  })

  it('reports a shared fid once, naming the fid and both positions', () => {
    const fc = validLakes()
    fc.features[3].properties.fid = 2 // the first feature already has fid 2
    const issues = cleanFails(fc)
    expect(issues).toEqual([
      { severity: 'error', cityId: CITY, file: VALID_FILE, fid: 2, rule: '3.6', message: expect.stringContaining('features 1 and 4') },
    ])
    expect(issues[0].message).toContain('bangalore-blr-1914-002')
  })
})

describe('cleanLakes: whole-file rules', () => {
  it('gives an empty list and a 3.12 Warning for a file with zero features', () => {
    const { value, issues } = clean({ type: 'FeatureCollection', features: [] })
    expect(value).toEqual([])
    expect(issues).toEqual([
      { severity: 'warning', cityId: CITY, file: VALID_FILE, rule: '3.12', message: expect.stringContaining('no features') },
    ])
  })

  it('names the file given as the last argument instead of overlay.lakesFile', () => {
    const empty = { type: 'FeatureCollection', features: [] }
    const { issues } = cleanLakes(empty, OVERLAY, CITY, BBOX, coverageFor(), 'other/lakes.geojson')
    expect(issues.map((i) => i.file)).toEqual(['other/lakes.geojson'])
  })

  it.each([
    ['a bare Feature', () => validLakes().features[0]],
    ['a list', () => validLakes().features],
    ['an object with no features list', () => ({ type: 'FeatureCollection' })],
  ])('reports %s as a 4.1 error', (_label, make) => {
    const issues = cleanFails(make())
    expect(issues).toEqual([{ severity: 'error', cityId: CITY, file: VALID_FILE, rule: '4.1', message: expect.any(String) }])
  })

  it('reports a features entry that is not a Feature as a 4.1 error', () => {
    const fc = validLakes() as { features: unknown[] }
    fc.features.push({ type: 'Polygon', coordinates: [] })
    expect(cleanFails(fc)).toEqual([
      { severity: 'error', cityId: CITY, file: VALID_FILE, rule: '4.1', message: expect.stringContaining('entry 5') },
    ])
  })

  it('passes geometry errors through, e.g. a lake drawn as [lat, lng] (4.5)', () => {
    const fc = validLakes()
    const lake = featureWithFid(fc, 1)
    lake.geometry = {
      type: 'Polygon',
      coordinates: lake.geometry.coordinates.map((ring) => ring.map(([lng, lat]): Position => [lat, lng])),
    }
    const issues = cleanFails(fc)
    expect(issues).toEqual([{ severity: 'error', cityId: CITY, file: VALID_FILE, fid: 1, rule: '4.5', message: expect.any(String) }])
    expect(issues[0].message).toContain('swapped')
  })
})

describe('cleanLakes: coverage rule (4.6)', () => {
  it('reports a lake that lies entirely outside the coverage polygon, naming its fid', () => {
    const fc = validLakes()
    const lake = featureWithFid(fc, 1)
    lake.geometry = shift(lake.geometry, 0.1, 0.07) // still inside the city bbox
    const issues = cleanFails(fc)
    expect(issues).toEqual([
      { severity: 'error', cityId: CITY, file: VALID_FILE, fid: 1, rule: '4.6', message: expect.stringContaining('blr-1914') },
    ])
  })

  it('accepts a lake that straddles the coverage edge', () => {
    const fc = validLakes()
    const lake = featureWithFid(fc, 1)
    lake.geometry = shift(lake.geometry, 0.0185, 0) // x from 77.6185 to 77.622, across the 77.62 edge
    expect(cleanOk(fc).issues).toEqual([])
  })

  it('ignores coverage that belongs to another overlay', () => {
    const otherCoverage = coverageFor({ ...OVERLAY, id: 'blr-1955', year: 1955 })
    const { value, issues } = cleanLakes(validLakes(), OVERLAY, CITY, BBOX, otherCoverage)
    expect(value).toBeNull()
    expect(issues.map((i) => [i.rule, i.fid])).toEqual([
      ['4.6', 2],
      ['4.6', 1],
      ['4.6', 4],
      ['4.6', 3],
    ])
  })

  it('skips the check when the coverage is null', () => {
    const fc = validLakes()
    const lake = featureWithFid(fc, 1)
    lake.geometry = shift(lake.geometry, 0.1, 0.07)
    const { value, issues } = cleanLakes(fc, OVERLAY, CITY, BBOX, null)
    expect(issues).toEqual([])
    expect(value).toHaveLength(4)
  })
})

// Unit tests for the statistics and the headline number in `stats.json` (task 7.7, Requirements
// 10.1 to 10.6, 10.8 and 12.7). Inline objects only: no reads from data/raw/ or data/traced/. The
// one file read is the pipeline's own source code, scanned for banned phrases (10.8).
//
// Positions are [lng, lat]; distances are metres. The lakes are two 0.01° squares in central
// Bangalore, about 2.2 km apart, where 0.000001° of longitude is about 0.108 m. Flood-point
// positions are literals checked against `lakeDistanceM` in a setup test, so the 99.9 m and
// 100.1 m points sit on the stated side of the 100 m line.
import { readdirSync, readFileSync } from 'node:fs'
import type { Polygon, Position } from 'geojson'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import {
  classifyOverlay,
  cornersInBbox,
  parseCityArg,
  pendingSourceWarnings,
  requireAvailableOverlay,
  validateCityConfig,
} from '../scripts/lib/config.ts'
import { lakeDistanceM, type DistanceLake } from '../scripts/lib/distance.ts'
import { cleanCoverage, cleanLakes } from '../scripts/lib/lakes.ts'
import { alignmentWarning, computeAlignmentRmsM, parseControlPoints } from '../scripts/lib/points.ts'
import type { Issue } from '../scripts/lib/result.ts'
import {
  computeStats,
  HEADLINE_THRESHOLD_M,
  methodSentence,
  statsSources,
  type MethodInput,
  type StatsFloodPoint,
  type StatsInput,
  type StatsOverlay,
} from '../scripts/lib/stats.ts'
import type { BBox, Drain, FloodPoint, OldMapOverlay, SourceSpec } from '../scripts/lib/types.ts'
import { parseWorldFile } from '../scripts/lib/worldfile.ts'

const BANNED_PHRASES = ['will flood', 'unsafe', 'illegal', 'encroach'] as const

/** Every banned phrase found in `text`, ignoring case (10.8). */
const bannedIn = (text: string): string[] => BANNED_PHRASES.filter((p) => text.toLowerCase().includes(p))

/** The Stats_File fields, in the order they are written (10.1). */
const STATS_KEYS = [
  'lakesTraced',
  'floodPoints',
  'floodPointsWithin100m',
  'shareWithin100m',
  'headlineAvailable',
  'method',
  'sources',
]

// ---------------------------------------------------------------------------
// Inline inputs.

/** Counter-clockwise rectangle ring (RFC 7946 exterior winding). */
function ring(west: number, south: number, east: number, north: number): Position[] {
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ]
}

const square = (west: number, south: number, east: number, north: number): Polygon => ({
  type: 'Polygon',
  coordinates: [ring(west, south, east, north)],
})

/** Lake A, traced from the 1914 map: 77.60–77.61 E, 12.95–12.96 N. */
const LAKE_A: DistanceLake = { id: 'testcity-map-1914-001', geometry: square(77.6, 12.95, 77.61, 12.96) }
/** Lake B, traced from the 1955 map: 77.63–77.64 E, 12.95–12.96 N. */
const LAKE_B: DistanceLake = { id: 'testcity-map-1955-001', geometry: square(77.63, 12.95, 77.64, 12.96) }
const LAKES = [LAKE_A, LAKE_B]

const MAP_1914: StatsOverlay = {
  id: 'map-1914',
  title: 'Test city map, 1914',
  year: 1914,
  source: 'https://example.org/map-1914',
  license: 'Public domain',
}
const MAP_1955: StatsOverlay = {
  id: 'map-1955',
  title: 'Test army sheet, 1955',
  year: 1955,
  source: 'https://example.org/map-1955',
  license: 'Public domain',
}

const FLOOD_SOURCE: SourceSpec = {
  file: 'data/raw/testcity/flood-points.kml',
  title: 'Test flood-prone locations',
  source: 'https://example.org/flood-points',
  license: 'CC BY 4.0',
}
const DRAIN_SOURCE: SourceSpec = {
  file: 'data/raw/testcity/drains.kml',
  title: 'Test stormwater drains',
  source: 'https://example.org/drains',
  license: 'ODbL',
  year: 2021,
}

const fp = (lng: number, lat: number, sourceYear = 2022): StatsFloodPoint => ({
  sourceYear,
  geometry: { type: 'Point', coordinates: [lng, lat] },
})

// Flood points on the line lat 12.955, which crosses both lakes.
const IN_A = fp(77.605, 12.955) // inside lake A: 0 m
const IN_B = fp(77.635, 12.955) // inside lake B: 0 m
const AT_50 = fp(77.6104614, 12.955) // about 50 m east of lake A
const AT_99_9 = fp(77.6109219, 12.955) // about 99.9 m east of lake A
const AT_500 = fp(77.614614, 12.955) // about 500 m east of lake A
const MIDWAY = fp(77.62, 12.955) // about 1.08 km from both lakes

/**
 * About 100.1 m east of lake A, as a full FloodPoint. Its `distanceToLakeM` is what ingestion
 * writes (15.3, rounded to the nearest metre): 100. Counting by that rounded value would wrongly
 * put the point within 100 m.
 */
const AT_100_1: FloodPoint = {
  id: 'testcity-flood-005',
  label: 'Test junction',
  source: FLOOD_SOURCE.title,
  sourceYear: 2022,
  nearestLakeId: LAKE_A.id,
  distanceToLakeM: 100,
  geometry: { type: 'Point', coordinates: [77.6109237, 12.955] },
}

/** Seven flood points: four within 100 m (two inside a lake, 50 m, 99.9 m), three beyond. */
const FLOOD_POINTS: readonly StatsFloodPoint[] = [IN_A, IN_B, AT_50, AT_99_9, AT_100_1, AT_500, MIDWAY]

const drain = (id: string): Drain => ({
  id,
  kind: 'primary',
  source: DRAIN_SOURCE.title,
  geometry: {
    type: 'LineString',
    coordinates: [
      [77.611, 12.955],
      [77.629, 12.955],
    ],
  },
})

/** A full input with no flood points and no drains: the path every build takes today (10.5). */
const emptyInput = (over: Partial<StatsInput> = {}): StatsInput => ({
  lakes: LAKES,
  floodPoints: [],
  drains: [],
  overlays: [MAP_1955, MAP_1914],
  ...over,
})

/** A full input with the seven flood points and their source. */
const floodInput = (over: Partial<StatsInput> = {}): StatsInput => ({
  lakes: LAKES,
  floodPoints: FLOOD_POINTS,
  drains: [],
  overlays: [MAP_1955, MAP_1914],
  floodPointSource: FLOOD_SOURCE,
  ...over,
})

/** The message of the error `fn` throws, after checking it is a RangeError. */
function rangeErrorMessage(fn: () => unknown): string {
  try {
    fn()
  } catch (e) {
    expect(e).toBeInstanceOf(RangeError)
    return (e as RangeError).message
  }
  throw new Error('expected a RangeError, but nothing was thrown')
}

// ---------------------------------------------------------------------------

describe('test setup: the flood points sit where the comments say', () => {
  const at = (p: StatsFloodPoint): number | null => {
    const [lng, lat] = p.geometry.coordinates
    return lakeDistanceM([lng, lat], LAKES)
  }

  it('puts two points inside a lake and the rest at the stated distances', () => {
    expect(at(IN_A)).toBe(0)
    expect(at(IN_B)).toBe(0)
    expect(at(AT_50)).toBeCloseTo(50, 0)
    expect(at(AT_500)).toBeCloseTo(500, 0)
    expect(at(MIDWAY)).toBeGreaterThan(1000)
  })

  it('puts the 99.9 m and 100.1 m points either side of 100 m, though both round to 100 m', () => {
    const near = at(AT_99_9) as number
    const far = at(AT_100_1) as number
    expect(near).toBeGreaterThan(99.85)
    expect(near).toBeLessThan(HEADLINE_THRESHOLD_M)
    expect(far).toBeGreaterThan(HEADLINE_THRESHOLD_M)
    expect(far).toBeLessThan(100.15)
    expect(Math.round(near)).toBe(100)
    expect(Math.round(far)).toBe(100)
  })
})

describe('computeStats with no flood points (10.1, 10.2, 10.5)', () => {
  const stats = computeStats(emptyInput())

  it('writes exactly the 10.1 fields, in order', () => {
    expect(Object.keys(stats)).toEqual(STATS_KEYS)
    // Nothing undefined that JSON would silently drop.
    expect(Object.keys(JSON.parse(JSON.stringify(stats)) as object)).toEqual(STATS_KEYS)
  })

  it('counts the lakes and gives no headline number', () => {
    expect(stats.lakesTraced).toBe(2)
    expect(stats.floodPoints).toBe(0)
    expect(stats.floodPointsWithin100m).toBe(0)
    expect(stats.shareWithin100m).toBeNull()
    expect(stats.headlineAvailable).toBe(false)
  })

  it('says plainly that no flood-point data has been added yet', () => {
    expect(stats.method).toBe(
      'No flood-point data has been added yet, so the share of flood-prone points within 100 m of a ' +
        'traced lake has not been computed. So far 2 lakes have been traced from the 1914 map ' +
        '"Test city map, 1914" and the 1955 map "Test army sheet, 1955".',
    )
  })

  it('does not need a floodPointSource or drainSource when there is nothing to credit', () => {
    expect(() => computeStats(emptyInput({ floodPointSource: undefined, drainSource: undefined }))).not.toThrow()
  })

  it('sets lakesTraced to the lake count for any number of lakes', () => {
    expect(computeStats(emptyInput({ lakes: [] })).lakesTraced).toBe(0)
    expect(computeStats(emptyInput({ lakes: [LAKE_B] })).lakesTraced).toBe(1)
  })
})

describe('computeStats with flood points (10.2, 10.3, 10.4, 10.6)', () => {
  const stats = computeStats(floodInput())

  it('writes exactly the 10.1 fields, in order', () => {
    expect(Object.keys(stats)).toEqual(STATS_KEYS)
  })

  it('counts points inside a lake and up to 100 m unrounded, and not the 100.1 m point', () => {
    expect(stats.lakesTraced).toBe(2)
    expect(stats.floodPoints).toBe(7)
    expect(stats.floodPointsWithin100m).toBe(4)
    expect(stats.headlineAvailable).toBe(true)
  })

  it('rounds the share to 2 dp: 4 / 7 = 0.5714… gives 0.57', () => {
    expect(stats.shareWithin100m).toBe(0.57)
  })

  it('recomputes the distance instead of trusting the rounded distanceToLakeM (10.3)', () => {
    const only = computeStats(floodInput({ floodPoints: [AT_100_1] }))
    expect(AT_100_1.distanceToLakeM).toBe(100)
    expect(only.floodPointsWithin100m).toBe(0)
    expect(only.shareWithin100m).toBe(0)
    const justInside = computeStats(floodInput({ floodPoints: [AT_99_9] }))
    expect(justInside.floodPointsWithin100m).toBe(1)
    expect(justInside.shareWithin100m).toBe(1)
  })

  it('rounds shares up as well as down: 2 / 3 gives 0.67', () => {
    expect(computeStats(floodInput({ floodPoints: [IN_A, AT_99_9, AT_500] })).shareWithin100m).toBe(0.67)
  })

  it('rounds a printed half away from zero: 57 / 200 = 0.285 gives 0.29', () => {
    // Math.round(0.285 * 100) / 100 gives 0.28, because 0.285 is stored as 0.28499999999999998.
    const points = [...Array<StatsFloodPoint>(57).fill(IN_A), ...Array<StatsFloodPoint>(143).fill(MIDWAY)]
    const s = computeStats(floodInput({ floodPoints: points }))
    expect(s.floodPoints).toBe(200)
    expect(s.floodPointsWithin100m).toBe(57)
    expect(s.shareWithin100m).toBe(0.29)
  })

  it('names the source, the 100 m threshold and each traced map with its year', () => {
    expect(stats.method).toContain(`"${FLOOD_SOURCE.title}"`)
    expect(stats.method).toContain('100 m')
    expect(stats.method).toContain('the 1914 map "Test city map, 1914"')
    expect(stats.method).toContain('the 1955 map "Test army sheet, 1955"')
    expect(stats.method).toBe(
      'The share is the proportion of flood-prone points in "Test flood-prone locations" that lie within ' +
        '100 m of a lake traced from the 1914 map "Test city map, 1914" and the 1955 map ' +
        '"Test army sheet, 1955", measured to the nearest lake edge, with points inside a lake counted ' +
        'as 0 m. Old maps can be out of place by tens of metres, so points about 100 m from a lake could ' +
        'fall on either side of the line.',
    )
  })

  it('does not depend on the order of the flood points, lakes or overlays', () => {
    const shuffled = computeStats(
      floodInput({
        floodPoints: [...FLOOD_POINTS].reverse(),
        lakes: [LAKE_B, LAKE_A],
        overlays: [MAP_1914, MAP_1955],
      }),
    )
    expect(shuffled).toEqual(stats)
  })
})

describe('computeStats with flood points but no traced lakes', () => {
  const stats = computeStats(floodInput({ lakes: [] }))

  it('counts no point as within 100 m', () => {
    expect(stats.lakesTraced).toBe(0)
    expect(stats.floodPoints).toBe(7)
    expect(stats.floodPointsWithin100m).toBe(0)
    expect(stats.shareWithin100m).toBe(0)
    expect(stats.headlineAvailable).toBe(true)
  })

  it('says no lakes have been traced, so no point is counted', () => {
    expect(stats.method).toContain(`"${FLOOD_SOURCE.title}"`)
    expect(stats.method).toContain('100 m')
    expect(stats.method).toContain('No lakes have been traced yet, so no point is counted.')
    expect(stats.method).not.toContain('tens of metres')
  })
})

describe('methodSentence variants', () => {
  const m = (over: Partial<MethodInput>): string =>
    methodSentence({ lakesTraced: 0, floodPoints: 0, overlays: [], ...over })

  it('with no flood points and no maps', () => {
    expect(m({})).toMatch(/^No flood-point data has been added yet, .* No old maps have been traced yet\.$/)
  })

  it('with no flood points and a map with no lakes on it yet', () => {
    expect(m({ overlays: [MAP_1914] })).toMatch(
      / No lakes have been traced from the 1914 map "Test city map, 1914" yet\.$/,
    )
  })

  it('with no flood points uses the singular for one lake and works without maps', () => {
    expect(m({ lakesTraced: 1, overlays: [MAP_1914] })).toMatch(
      / So far 1 lake has been traced from the 1914 map "Test city map, 1914"\.$/,
    )
    expect(m({ lakesTraced: 3 })).toMatch(/ So far 3 lakes have been traced\.$/)
  })

  it('lists several maps by year then id, joined with commas and "and"', () => {
    const overlays = [
      { id: 'b-1955', title: 'Sheet B', year: 1955 },
      { id: 'z-1914', title: 'Map Z', year: 1914 },
      { id: 'a-1914', title: 'Map A', year: 1914 },
    ]
    expect(m({ lakesTraced: 11, overlays })).toContain(
      'So far 11 lakes have been traced from the 1914 map "Map A", the 1914 map "Map Z" and the 1955 map "Sheet B".',
    )
    expect(m({ lakesTraced: 11, floodPoints: 4, floodPointSource: FLOOD_SOURCE, overlays })).toContain(
      'of a lake traced from the 1914 map "Map A", the 1914 map "Map Z" and the 1955 map "Sheet B",',
    )
  })

  it('with flood points and no maps still names the source and the threshold', () => {
    const text = m({ lakesTraced: 2, floodPoints: 3, floodPointSource: FLOOD_SOURCE })
    expect(text).toContain(`"${FLOOD_SOURCE.title}"`)
    expect(text).toContain('within 100 m of a lake traced from an old map,')
  })

  it('uses none of the banned phrases in any variant (10.8)', () => {
    const maps = [MAP_1955, MAP_1914, { id: 'map-1930', title: 'Survey sheet 1930', year: 1930 }]
    const variants = [
      computeStats(emptyInput()).method,
      computeStats(emptyInput({ lakes: [] })).method,
      computeStats(floodInput()).method,
      computeStats(floodInput({ lakes: [] })).method,
      m({}),
      m({ overlays: [MAP_1914] }),
      m({ lakesTraced: 1, overlays: [MAP_1914] }),
      m({ lakesTraced: 3 }),
      m({ lakesTraced: 11, overlays: maps }),
      m({ lakesTraced: 11, floodPoints: 1, floodPointSource: FLOOD_SOURCE, overlays: maps }),
      m({ lakesTraced: 0, floodPoints: 1, floodPointSource: FLOOD_SOURCE, overlays: maps }),
      m({ lakesTraced: 2, floodPoints: 3, floodPointSource: FLOOD_SOURCE }),
    ]
    for (const text of variants) {
      expect(text.length).toBeGreaterThan(0)
      expect(bannedIn(text), text).toEqual([])
    }
  })
})

describe('sources (12.7)', () => {
  it('lists each overlay by year then id, with its own year and only the credit fields', () => {
    const full: OldMapOverlay = {
      ...MAP_1914,
      id: 'a-1914',
      scale: '1:10,000',
      imageFile: 'data/raw/testcity/a.jpg',
      worldFile: 'data/raw/testcity/a.wld',
      controlPointFile: 'data/raw/testcity/a.jpg.points',
      lakesFile: 'data/traced/testcity/lakes-a.geojson',
      coverageFile: 'data/traced/testcity/coverage-a.geojson',
    }
    const z1914 = { ...MAP_1914, id: 'z-1914', title: 'Map Z' }
    const overlays = [MAP_1955, z1914, full]
    const sources = statsSources({ overlays, floodPoints: [], drains: [] })
    expect(sources).toEqual([
      { title: MAP_1914.title, source: MAP_1914.source, license: MAP_1914.license, year: 1914 },
      { title: 'Map Z', source: MAP_1914.source, license: MAP_1914.license, year: 1914 },
      { title: MAP_1955.title, source: MAP_1955.source, license: MAP_1955.license, year: 1955 },
    ])
    for (const s of sources) expect(Object.keys(s)).toEqual(['title', 'source', 'license', 'year'])
    // The caller's array keeps its order.
    expect(overlays).toEqual([MAP_1955, z1914, full])
  })

  it('leaves out declared sources that contributed no features', () => {
    const drainWithoutYear: SourceSpec = { ...DRAIN_SOURCE, year: undefined }
    const sources = statsSources({
      overlays: [MAP_1914],
      floodPoints: [],
      drains: [],
      floodPointSource: FLOOD_SOURCE,
      drainSource: drainWithoutYear,
    })
    expect(sources.map((s) => s.title)).toEqual([MAP_1914.title])
  })

  it('credits a flood-point source without a year with the newest flood-point sourceYear', () => {
    const points = [fp(77.605, 12.955, 2019), fp(77.62, 12.955, 2022), fp(77.635, 12.955, 2020)]
    const sources = statsSources({
      overlays: [MAP_1914],
      floodPoints: points,
      drains: [],
      floodPointSource: FLOOD_SOURCE,
    })
    expect(sources).toEqual([
      { title: MAP_1914.title, source: MAP_1914.source, license: MAP_1914.license, year: 1914 },
      { title: FLOOD_SOURCE.title, source: FLOOD_SOURCE.source, license: FLOOD_SOURCE.license, year: 2022 },
    ])
  })

  it('credits a flood-point source with its own year when it has one', () => {
    const points = [fp(77.605, 12.955, 2019), fp(77.62, 12.955, 2022)]
    const sources = statsSources({
      overlays: [],
      floodPoints: points,
      drains: [],
      floodPointSource: { ...FLOOD_SOURCE, year: 2018 },
    })
    expect(sources).toEqual([
      { title: FLOOD_SOURCE.title, source: FLOOD_SOURCE.source, license: FLOOD_SOURCE.license, year: 2018 },
    ])
  })

  it('credits the drain source with its year, after the overlays and the flood-point source', () => {
    const both = statsSources({
      overlays: [MAP_1955, MAP_1914],
      floodPoints: [fp(77.605, 12.955, 2020)],
      drains: [drain('d-1'), drain('d-2')],
      floodPointSource: FLOOD_SOURCE,
      drainSource: DRAIN_SOURCE,
    })
    expect(both.map((s) => [s.title, s.year])).toEqual([
      [MAP_1914.title, 1914],
      [MAP_1955.title, 1955],
      [FLOOD_SOURCE.title, 2020],
      [DRAIN_SOURCE.title, 2021],
    ])
    expect(both[3]).toEqual({ title: DRAIN_SOURCE.title, source: DRAIN_SOURCE.source, license: 'ODbL', year: 2021 })

    const drainsOnly = statsSources({
      overlays: [MAP_1914],
      floodPoints: [],
      drains: [drain('d-1')],
      drainSource: DRAIN_SOURCE,
    })
    expect(drainsOnly.map((s) => s.title)).toEqual([MAP_1914.title, DRAIN_SOURCE.title])
  })

  it('is what computeStats writes', () => {
    const input = floodInput({ drains: [drain('d-1')], drainSource: DRAIN_SOURCE })
    expect(computeStats(input).sources).toEqual(statsSources(input))
    expect(computeStats(emptyInput()).sources).toEqual(statsSources(emptyInput()))
  })
})

describe('RangeError preconditions', () => {
  it('flood points without a floodPointSource', () => {
    const input = floodInput({ floodPointSource: undefined })
    expect(rangeErrorMessage(() => computeStats(input))).toMatch(/floodPointSource/)
    expect(rangeErrorMessage(() => statsSources(input))).toMatch(/floodPointSource/)
    expect(rangeErrorMessage(() => methodSentence({ lakesTraced: 2, floodPoints: 7, overlays: [MAP_1914] }))).toMatch(
      /floodPointSource/,
    )
  })

  it('drains without a drainSource', () => {
    const input = emptyInput({ drains: [drain('d-1')] })
    expect(rangeErrorMessage(() => computeStats(input))).toMatch(/drainSource/)
    expect(rangeErrorMessage(() => statsSources(input))).toMatch(/drainSource/)
  })

  it('drains whose drainSource has no year', () => {
    const input = emptyInput({ drains: [drain('d-1')], drainSource: { ...DRAIN_SOURCE, year: undefined } })
    const message = rangeErrorMessage(() => computeStats(input))
    expect(message).toContain(DRAIN_SOURCE.title)
    expect(message).toContain('"year"')
  })

  it('a flood point that is not a finite in-range [lng, lat], with or without lakes', () => {
    for (const lakes of [LAKES, []]) {
      for (const bad of [fp(Number.NaN, 12.955), fp(77.6, Number.POSITIVE_INFINITY), fp(200, 12.955), fp(77.6, 95)]) {
        expect(() => computeStats(floodInput({ lakes, floodPoints: [IN_A, bad] }))).toThrow(RangeError)
      }
    }
  })
})

// ---------------------------------------------------------------------------
// Banned phrases in Issue and error messages (10.8: "every other output text").

describe('banned phrases in issue and error messages (10.8)', () => {
  it('appear in no stats RangeError message', () => {
    const messages = [
      rangeErrorMessage(() => computeStats(floodInput({ floodPointSource: undefined }))),
      rangeErrorMessage(() => methodSentence({ lakesTraced: 1, floodPoints: 1, overlays: [] })),
      rangeErrorMessage(() => statsSources(emptyInput({ drains: [drain('d-1')] }))),
      rangeErrorMessage(() =>
        statsSources(emptyInput({ drains: [drain('d-1')], drainSource: { ...DRAIN_SOURCE, year: undefined } })),
      ),
      rangeErrorMessage(() => computeStats(floodInput({ floodPoints: [fp(200, 12.955)] }))),
    ]
    for (const message of messages) expect(bannedIn(message), message).toEqual([])
  })

  it('appear in no Issue the pure pipeline functions report for broken inputs', () => {
    const issues = brokenInputIssues()
    // The sweep reaches the main validation rules, so the check below is not vacuous.
    const rules = issues.map((i) => i.rule)
    for (const rule of ['1.4', '1.5', '1.6', '2.2', '2.3', '2.4', '3.1', '3.5', '3.6', '3.10', '3.12', '4.1']) {
      expect(rules, `rule ${rule}`).toContain(rule)
    }
    for (const rule of ['4.5', '5.5', '5.6', '5.7', '6.4', '6.5', '7.2', '9.3', '12.1', '13.3']) {
      expect(rules, `rule ${rule}`).toContain(rule)
    }
    for (const { rule, message } of issues) {
      expect(message.length, `rule ${rule}`).toBeGreaterThan(0)
      expect(bannedIn(message), `rule ${rule}: ${message}`).toEqual([])
    }
  })

  it('appear in no string literal in the pipeline source code', () => {
    const dirs = [new URL('../scripts/lib/', import.meta.url), new URL('../scripts/', import.meta.url)]
    let literals = 0
    for (const dir of dirs) {
      for (const name of readdirSync(dir).filter((n) => n.endsWith('.ts')).sort()) {
        const texts = stringTexts(readFileSync(new URL(name, dir), 'utf8'), name)
        literals += texts.length
        for (const text of texts) expect(bannedIn(text), `${name}: ${text}`).toEqual([])
      }
    }
    expect(literals).toBeGreaterThan(100)
  })

  it('the source scan finds a phrase split across concatenated literals and templates', () => {
    const texts = stringTexts("const m = 'this spot ' + `will ${x}` + 'flood'; const n = `it is ${y} UNSAFE`", 'x.ts')
    expect(new Set(texts.flatMap(bannedIn))).toEqual(new Set(['will flood', 'unsafe']))
    // Comments are not output text.
    expect(stringTexts('// will flood\n/* illegal */ const a = 1', 'y.ts')).toEqual([])
  })
})

/** Issues from the pure validation functions, fed a little broken input each. No file reads. */
function brokenInputIssues(): Issue[] {
  const cityId = 'testcity'
  const bbox: BBox = [77.5, 12.9, 77.7, 13.1]
  const overlay: OldMapOverlay = {
    id: 'map-1914',
    title: 'Test city map, 1914',
    year: 1914,
    scale: '1:10,000',
    source: 'https://example.org/map-1914',
    license: 'Public domain',
    imageFile: 'data/raw/testcity/map-1914.jpg',
    worldFile: 'data/raw/testcity/map-1914.wld',
    controlPointFile: 'data/raw/testcity/map-1914.jpg.points',
    lakesFile: 'data/traced/testcity/lakes-1914.geojson',
    coverageFile: 'data/traced/testcity/coverage-1914.geojson',
  }
  const wld = { cityId, file: overlay.worldFile }
  const pts = { cityId, file: overlay.controlPointFile }
  const cfg = { cityId, file: 'src/cities/testcity.json' }

  const feature = (properties: Record<string, unknown>, coordinates: Position[][]) => ({
    type: 'Feature',
    properties,
    geometry: { type: 'Polygon', coordinates },
  })
  const coverage = cleanCoverage(
    { type: 'FeatureCollection', features: [feature({ fid: 1 }, [ring(77.55, 12.95, 77.65, 13.05)])] },
    overlay,
    cityId,
    bbox,
  )
  const badLakes = {
    type: 'FeatureCollection',
    features: [
      feature({ fid: 1, name: 'Twin Tank', confidence: 'emedium', exists_today: false }, [
        ring(77.6, 12.96, 77.61, 12.97),
      ]),
      feature({ fid: 2, name: 'Twin Tank', confidence: 'high', exists_today: 'yes' }, [
        ring(77.62, 12.96, 77.63, 12.97),
      ]),
      feature({ fid: 2, name: 'Dup fid', confidence: 'low' }, [ring(77.6, 12.98, 77.61, 12.99)]),
      feature({ name: 'No fid', confidence: 'low' }, [ring(77.62, 12.98, 77.63, 12.99)]),
      // [lat, lng] swapped: outside the bbox.
      feature({ fid: 5, name: 'Swapped', confidence: 'low' }, [ring(12.96, 77.6, 12.97, 77.61)]),
      {
        type: 'Feature',
        properties: { fid: 6, confidence: 'low' },
        geometry: { type: 'Point', coordinates: [77.6, 12.96] },
      },
    ],
  }

  const controlPoints = parseControlPoints(
    '#CRS: EPSG:4326\nmapX,mapY,sourceX,sourceY,enable,dX,dY,residual\n77.6,12.96,10,10,1,0,0,1\n',
    pts,
  )
  const worldFile = parseWorldFile('0.0001\n0\n0\n-0.0001\n77.55\n13.05\n', wld)
  const transform = worldFile.value ?? { a: 0.0001, d: 0, b: 0, e: -0.0001, c: 77.55, f: 13.05 }

  const issues: Issue[] = [
    ...validateCityConfig(
      {
        id: 'elsewhere',
        name: 'Test',
        center: [80, 20],
        zoom: 12,
        bbox: [77.7, 13.1, 77.5, 12.9],
        oldMaps: [{ ...overlay, source: '', license: '' }],
        presets: [{ name: 'Far', lngLat: [0, 0] }],
        dataPath: 'data/testcity',
      },
      'testcity.json',
    ).issues,
    ...validateCityConfig(
      { id: 'testcity', name: 'Test', center: [80, 20], zoom: 12, bbox, oldMaps: [], presets: [], dataPath: 'd' },
      'testcity.json',
    ).issues,
    ...parseCityArg([], ['bangalore']).issues,
    ...parseCityArg(['--city', 'atlantis'], ['bangalore']).issues,
    ...parseWorldFile('1\n0\n0\n', wld).issues,
    ...parseWorldFile('1\n0\nabc\n-1\n77\n13\n', wld).issues,
    ...parseWorldFile('1\n1\n1\n1\n77\n13\n', wld).issues,
    ...parseControlPoints('#CRS: EPSG:4326\nfoo,bar\n1,2\n', pts).issues,
    ...controlPoints.issues,
    ...computeAlignmentRmsM(controlPoints.value ?? [], transform, 100, 100, pts).issues,
    ...[alignmentWarning(cityId, overlay.id, 400, overlay.controlPointFile)].filter((i) => i !== null),
    ...classifyOverlay(overlay, new Set(), cityId).issues,
    ...classifyOverlay(overlay, new Set([overlay.imageFile, overlay.worldFile]), cityId).issues,
    ...requireAvailableOverlay([], cfg),
    ...cornersInBbox(
      [
        [77.4, 13.2],
        [500000, 13.0],
        [77.6, 12.95],
        [77.55, 12.95],
      ],
      bbox,
      wld,
    ),
    ...cleanCoverage({ type: 'FeatureCollection', features: [] }, overlay, cityId, bbox).issues,
    ...cleanCoverage({ type: 'Nope' }, overlay, cityId, bbox).issues,
    ...coverage.issues,
    ...cleanLakes({ type: 'FeatureCollection', features: [] }, overlay, cityId, bbox, coverage.value).issues,
    ...cleanLakes(badLakes, overlay, cityId, bbox, coverage.value).issues,
    ...pendingSourceWarnings({
      id: cityId,
      floodPointSource: { file: 'f.kml', title: 'Flood list', source: 'https://example.org/f', license: 'CC BY 4.0' },
      drainSource: { file: 'd.kml', title: 'Drain list', source: 'https://example.org/d', license: 'ODbL' },
    }),
  ]
  return issues
}

/**
 * The text of every string a TypeScript source can print: each string literal, and each
 * `+` chain or template with its literal parts joined (substitutions become empty), so a phrase
 * split across concatenated pieces is still found. Comments are not included.
 */
function stringTexts(source: string, fileName: string): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true)
  const texts: string[] = []

  const isPlus = (n: ts.Node): n is ts.BinaryExpression =>
    ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken

  const flatten = (n: ts.Node): string => {
    if (ts.isStringLiteralLike(n)) return n.text
    if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map((s) => s.literal.text).join('')
    if (ts.isParenthesizedExpression(n)) return flatten(n.expression)
    if (isPlus(n)) return flatten(n.left) + flatten(n.right)
    return ''
  }

  const visit = (n: ts.Node): void => {
    if (ts.isStringLiteralLike(n)) texts.push(n.text)
    else if (ts.isTemplateExpression(n)) texts.push(flatten(n))
    if (isPlus(n) && !(n.parent !== undefined && isPlus(n.parent))) texts.push(flatten(n))
    ts.forEachChild(n, visit)
  }
  visit(file)
  return texts
}

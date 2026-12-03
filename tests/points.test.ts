// Unit tests for control-point parsing and the alignment error (task 3.2).
// Reads only tests/fixtures/: bangalore-1914.jpg.points (a byte-for-byte copy of the real 1914
// control-point file), points-few-enabled.points (2 enabled rows), points-inflated.points (large
// residuals) and bangalore-1914.wld. Other cases use inline strings. The original image size
// 2717 × 2348 px is passed as a parameter, never read from a JPEG.
import { readFileSync } from 'node:fs'
import { earthRadius } from '@turf/turf'
import { describe, expect, it } from 'vitest'
import {
  ALIGNMENT_WARNING_THRESHOLD_M,
  alignmentWarning,
  computeAlignmentRmsM,
  CONTROL_POINT_COLUMNS,
  MIN_ENABLED_POINTS,
  parseControlPoints,
} from '../scripts/lib/points.ts'
import type { IssueContext } from '../scripts/lib/result.ts'
import type { ControlPoint, WorldFileTransform } from '../scripts/lib/types.ts'
import { parseWorldFile } from '../scripts/lib/worldfile.ts'

/** Original size of data/raw/bangalore/bangalore-1914.jpg, the image the world file was made against. */
const WIDTH_PX = 2717
const HEIGHT_PX = 2348

const OVERLAY_ID = 'blr-1914'
const REAL_POINTS = 'tests/fixtures/bangalore-1914.jpg.points'
const FEW_ENABLED = 'tests/fixtures/points-few-enabled.points'
const INFLATED = 'tests/fixtures/points-inflated.points'

const readFixture = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
const ctxFor = (file: string): IssueContext => ({ cityId: 'bangalore', file })

const HEADER = CONTROL_POINT_COLUMNS.join(',')

/** Parse a fixture or inline text that must be valid, and return its points. */
function parseOk(text: string, file = REAL_POINTS): ControlPoint[] {
  const { value, issues } = parseControlPoints(text, ctxFor(file))
  expect(issues).toEqual([])
  if (value === null) throw new Error(`${file} did not parse`)
  return value
}

/** Parse inline text that must fail; the value must be null whenever an error is reported. */
function parseIssues(text: string) {
  const result = parseControlPoints(text, ctxFor('inline.points'))
  expect(result.value).toBeNull()
  return result.issues
}

function fixtureTransform(): WorldFileTransform {
  const { value, issues } = parseWorldFile(readFixture('bangalore-1914.wld'), ctxFor('tests/fixtures/bangalore-1914.wld'))
  expect(issues).toEqual([])
  if (value === null) throw new Error('fixture world file did not parse')
  return value
}

/** Unrounded alignment RMS in metres for a fixture that must give a value. */
function rmsFor(fixture: string, file: string): number {
  const { value, issues } = computeAlignmentRmsM(
    parseOk(readFixture(fixture), file),
    fixtureTransform(),
    WIDTH_PX,
    HEIGHT_PX,
    ctxFor(file),
  )
  expect(issues).toEqual([])
  if (value === null) throw new Error(`${file} gave no RMS`)
  return value
}

describe('parseControlPoints: the 1914 fixture (6.1)', () => {
  it('skips the #CRS: line, reads the header and returns all 10 control-point rows', () => {
    const text = readFixture('bangalore-1914.jpg.points')
    expect(text.startsWith('#CRS: GEOGCRS["WGS 84"')).toBe(true)
    expect(parseOk(text)).toHaveLength(10)
  })

  it('reads every column of the first row by name', () => {
    const [first] = parseOk(readFixture('bangalore-1914.jpg.points'))
    expect(first).toEqual({
      mapX: 77.56939192050917597,
      mapY: 12.97812905616649104,
      sourceX: 170.37401112641782674,
      sourceY: -886.60963463627865622,
      enable: 1,
      dX: 23.73979467768268137,
      dY: 20.55039787732482637,
      residual: 31.39899208979306877,
    })
  })

  it('finds 6 enabled rows out of 10', () => {
    const points = parseOk(readFixture('bangalore-1914.jpg.points'))
    expect(points.filter((p) => p.enable === 1)).toHaveLength(6)
    expect(points.map((p) => p.enable)).toEqual([1, 0, 1, 1, 1, 0, 0, 0, 1, 1])
  })
})

describe('parseControlPoints: header and rows (6.1)', () => {
  it('reads columns by header name, whatever their order, and ignores extra columns', () => {
    const text = [
      '#CRS: EPSG:4326',
      'residual,note,enable,dY,dX,sourceY,sourceX,mapY,mapX',
      '5,a comment,1,4,3,-20,10,12.9,77.5',
    ].join('\n')
    expect(parseOk(text, 'inline.points')).toEqual([
      { mapX: 77.5, mapY: 12.9, sourceX: 10, sourceY: -20, enable: 1, dX: 3, dY: 4, residual: 5 },
    ])
  })

  it('skips # comment lines and blank lines anywhere, and accepts CRLF and a byte-order mark', () => {
    const text = ['\uFEFF#CRS: EPSG:4326', '', HEADER, '# a note', '1,2,3,4,1,0,0,0', '', '5,6,7,8,0,0,0,0', ''].join('\r\n')
    expect(parseOk(text, 'inline.points').map((p) => p.mapX)).toEqual([1, 5])
  })

  it('parses a header with no rows to an empty list', () => {
    expect(parseOk(`#CRS: EPSG:4326\n${HEADER}\n`, 'inline.points')).toEqual([])
  })

  it('reports a file with no header as a rule 6.1 error', () => {
    expect(parseIssues('#CRS: EPSG:4326\n\n')).toEqual([
      expect.objectContaining({ severity: 'error', cityId: 'bangalore', file: 'inline.points', line: 1, rule: '6.1' }),
    ])
  })

  it('reports a missing column on the header line, naming the column', () => {
    const issues = parseIssues('#CRS: EPSG:4326\nmapX,mapY,sourceX,sourceY,enable,dX,dY\n1,2,3,4,1,0,0\n')
    expect(issues).toEqual([expect.objectContaining({ severity: 'error', line: 2, rule: '6.1' })])
    expect(issues[0].message).toContain('missing column residual')
  })

  it('reports a column named twice', () => {
    const issues = parseIssues(`${HEADER},enable\n1,2,3,4,1,0,0,0,1\n`)
    expect(issues).toEqual([expect.objectContaining({ line: 1, rule: '6.1' })])
    expect(issues[0].message).toContain('enable more than once')
  })

  it('reports a row with the wrong number of cells, naming its line', () => {
    const issues = parseIssues(`#CRS: EPSG:4326\n${HEADER}\n1,2,3,4,1,0,0,0\n1,2,3,4,1,0,0\n`)
    expect(issues).toEqual([expect.objectContaining({ line: 4, rule: '6.1' })])
    expect(issues[0].message).toContain('7 cells')
  })

  it.each(['abc', '', 'NaN', 'Infinity', '0x10', '1e999'])('reports residual "%s" as not a finite number', (raw) => {
    const issues = parseIssues(`#CRS: EPSG:4326\n${HEADER}\n1,2,3,4,1,0,0,0\n1,2,3,4,1,0,0,${raw}\n`)
    expect(issues).toEqual([expect.objectContaining({ line: 4, rule: '6.1' })])
    expect(issues[0].message).toContain(`residual is "${raw}"`)
  })
})

describe('computeAlignmentRmsM (6.2, 6.3, 6.4)', () => {
  it('gives about 66 m for the 1914 fixture at 2717 × 2348 px, rounding to 66', () => {
    const rms = rmsFor('bangalore-1914.jpg.points', REAL_POINTS)
    expect(Math.round(rms)).toBe(66)
  })

  it('uses only enabled rows: dropping the disabled rows leaves the result unchanged', () => {
    const t = fixtureTransform()
    const points = parseOk(readFixture('bangalore-1914.jpg.points'))
    const all = computeAlignmentRmsM(points, t, WIDTH_PX, HEIGHT_PX, ctxFor(REAL_POINTS)).value
    const enabledOnly = computeAlignmentRmsM(
      points.filter((p) => p.enable === 1),
      t,
      WIDTH_PX,
      HEIGHT_PX,
      ctxFor(REAL_POINTS),
    ).value
    expect(all).toBe(enabledOnly)
  })

  it('multiplies the pixel RMS by the ground size of a pixel at the image centre', () => {
    // 1 × 1 px image at the origin: the centre is (0, 0) and one pixel spans 1e-5° east and
    // 1e-5° south, both 1e-5° of a great circle on turf's sphere. Residuals 1, 5, 7 give a
    // pixel RMS of exactly 5; the disabled 1000 px row must not count.
    const t: WorldFileTransform = { a: 1e-5, d: 0, b: 0, e: -1e-5, c: 0, f: 0 }
    const row = (residual: number, enable = 1): ControlPoint => ({
      mapX: 0,
      mapY: 0,
      sourceX: 0,
      sourceY: 0,
      enable,
      dX: 0,
      dY: 0,
      residual,
    })
    const metresPerPixel = earthRadius * ((1e-5 * Math.PI) / 180)
    const { value, issues } = computeAlignmentRmsM([row(1), row(5), row(1000, 0), row(7)], t, 1, 1, ctxFor('inline.points'))
    expect(issues).toEqual([])
    expect(value).toBeCloseTo(5 * metresPerPixel, 6)
  })

  it('reports the 2-enabled-row fixture as a rule 6.4 error with no value', () => {
    const points = parseOk(readFixture('points-few-enabled.points'), FEW_ENABLED)
    expect(points).toHaveLength(4)
    const { value, issues } = computeAlignmentRmsM(points, fixtureTransform(), WIDTH_PX, HEIGHT_PX, ctxFor(FEW_ENABLED))
    expect(value).toBeNull()
    expect(issues).toEqual([
      expect.objectContaining({ severity: 'error', cityId: 'bangalore', file: FEW_ENABLED, rule: '6.4' }),
    ])
    expect(issues[0].message).toContain('2 enabled rows')
    expect(issues[0].message).toContain(`at least ${MIN_ENABLED_POINTS}`)
  })

  it('accepts exactly 3 enabled rows', () => {
    const points = parseOk(readFixture('points-few-enabled.points'), FEW_ENABLED)
    points[1] = { ...points[1], enable: 1 }
    const { value, issues } = computeAlignmentRmsM(points, fixtureTransform(), WIDTH_PX, HEIGHT_PX, ctxFor(FEW_ENABLED))
    expect(issues).toEqual([])
    expect(value).toBeGreaterThan(0)
  })

  it.each([
    [0, HEIGHT_PX],
    [WIDTH_PX, 2348.5],
    [Number.NaN, HEIGHT_PX],
  ])('throws a RangeError for an image size of %s × %s px', (w, h) => {
    const points = parseOk(readFixture('bangalore-1914.jpg.points'))
    expect(() => computeAlignmentRmsM(points, fixtureTransform(), w, h, ctxFor(REAL_POINTS))).toThrow(RangeError)
  })
})

describe('alignmentWarning (6.5)', () => {
  it('gives no Warning for the 1914 fixture, which is under 150 m', () => {
    expect(alignmentWarning('bangalore', OVERLAY_ID, rmsFor('bangalore-1914.jpg.points', REAL_POINTS), REAL_POINTS)).toBeNull()
  })

  it('warns for the inflated fixture, naming the overlay id and its rounded RMS', () => {
    const rms = rmsFor('points-inflated.points', INFLATED)
    expect(rms).toBeGreaterThan(2 * ALIGNMENT_WARNING_THRESHOLD_M)
    const issue = alignmentWarning('bangalore', OVERLAY_ID, rms, INFLATED)
    expect(issue).toEqual(
      expect.objectContaining({ severity: 'warning', cityId: 'bangalore', file: INFLATED, rule: '6.5' }),
    )
    expect(issue?.message).toContain(`overlay "${OVERLAY_ID}"`)
    expect(issue?.message).toContain(`about ${Math.round(rms)} m`)
  })

  it('warns only above the threshold: 150 m is fine, 150.01 m warns', () => {
    expect(alignmentWarning('bangalore', OVERLAY_ID, ALIGNMENT_WARNING_THRESHOLD_M)).toBeNull()
    expect(alignmentWarning('bangalore', OVERLAY_ID, ALIGNMENT_WARNING_THRESHOLD_M + 0.01)?.rule).toBe('6.5')
  })

  it('leaves out the file when none is given', () => {
    expect(alignmentWarning('bangalore', OVERLAY_ID, 400)).not.toHaveProperty('file')
  })

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('throws a RangeError for an RMS of %s m', (rms) => {
    expect(() => alignmentWarning('bangalore', OVERLAY_ID, rms)).toThrow(RangeError)
  })
})

// Unit tests for world-file parsing and corner maths (task 2.4).
// Reads only tests/fixtures/bangalore-1914.wld (a byte-for-byte copy of the real 1914 world
// file); error cases use inline strings. The original image size 2717 × 2348 px is passed as a
// parameter, never read from a JPEG. Positions are [lng, lat].
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { IssueContext } from '../scripts/lib/result.ts'
import type { WorldFileTransform } from '../scripts/lib/types.ts'
import {
  computeCorners,
  determinant,
  lngLatToPixel,
  parseWorldFile,
  pixelToLngLat,
  type Corners,
} from '../scripts/lib/worldfile.ts'

const FIXTURE = 'tests/fixtures/bangalore-1914.wld'
const fixtureText = readFileSync(new URL('./fixtures/bangalore-1914.wld', import.meta.url), 'utf8')
const ctx: IssueContext = { cityId: 'bangalore', file: FIXTURE }

/** Original size of data/raw/bangalore/bangalore-1914.jpg, the image the world file was made against. */
const WIDTH_PX = 2717
const HEIGHT_PX = 2348

/** Worked-example corners from the design, TL, TR, BR, BL, 7 dp. */
const EXPECTED_1914_CORNERS: Corners = [
  [77.5612264, 12.9995215],
  [77.6275012, 13.0097908],
  [77.6363758, 12.9525168],
  [77.5701009, 12.9422476],
]

const round7 = (x: number): number => Math.round(x * 1e7) / 1e7
const roundCorners = (corners: Corners): number[][] => corners.map(([lng, lat]) => [round7(lng), round7(lat)])

function parseFixture(): WorldFileTransform {
  const { value, issues } = parseWorldFile(fixtureText, ctx)
  expect(issues).toEqual([])
  if (value === null) throw new Error('fixture world file did not parse')
  return value
}

/** Parse inline text and return its issues; the value must be null whenever an error is reported. */
function issuesFor(text: string) {
  const result = parseWorldFile(text, ctx)
  expect(result.value).toBeNull()
  return result.issues
}

describe('parseWorldFile: six-line parse (5.1)', () => {
  it('parses the 1914 fixture into its six terms with no issues', () => {
    expect(parseFixture()).toEqual({
      a: 0.00002439267066943,
      d: 3.77962e-6,
      b: 3.77962e-6,
      e: -0.00002439267066943,
      c: 77.56124044645301296,
      f: 12.99951124017081483,
    })
  })

  it('reads the lines in the order A, D, B, E, C, F', () => {
    const { value, issues } = parseWorldFile('1\n2\n3\n4\n5\n6\n', ctx)
    expect(issues).toEqual([])
    expect(value).toEqual({ a: 1, d: 2, b: 3, e: 4, c: 5, f: 6 })
  })

  it('accepts CRLF line endings, a byte-order mark and surrounding whitespace', () => {
    const windows = '\uFEFF' + fixtureText.split('\n').map((line) => `  ${line}\t`).join('\r\n')
    const { value, issues } = parseWorldFile(windows, ctx)
    expect(issues).toEqual([])
    expect(value).toEqual(parseFixture())
  })

  it('places pixel (0, 0), the centre of the top-left pixel, at (C, F)', () => {
    const t = parseFixture()
    expect(pixelToLngLat(t, 0, 0)).toEqual([t.c, t.f])
  })
})

describe('parseWorldFile: wrong line count (5.5)', () => {
  it.each([
    { name: 'an empty file', text: '', line: 1 },
    { name: 'five lines', text: '1\n2\n3\n4\n5\n', line: 6 },
    { name: 'five lines with a blank line in the middle', text: '1\n2\n\n3\n4\n5', line: 7 },
    { name: 'seven lines', text: '1\n2\n3\n4\n5\n6\n7\n', line: 7 },
  ])('reports $name as a rule 5.5 error at line $line', ({ text, line }) => {
    expect(issuesFor(text)).toEqual([
      expect.objectContaining({ severity: 'error', cityId: 'bangalore', file: FIXTURE, line, rule: '5.5' }),
    ])
  })

  it('says which terms are missing from a short file', () => {
    const [issue] = issuesFor('1\n2\n3\n4\n')
    expect(issue.message).toContain('C, F are missing')
  })
})

describe('parseWorldFile: non-finite values (5.5)', () => {
  it.each([
    { raw: 'abc', line: 3, term: 'B' },
    { raw: 'NaN', line: 1, term: 'A' },
    { raw: 'Infinity', line: 5, term: 'C' },
    { raw: '1e999', line: 6, term: 'F' },
    { raw: '0x10', line: 2, term: 'D' },
  ])('reports "$raw" on line $line as a rule 5.5 error naming the line and term $term', ({ raw, line, term }) => {
    const lines = ['1', '2', '3', '4', '5', '6']
    lines[line - 1] = raw
    const issues = issuesFor(lines.join('\n'))
    expect(issues).toEqual([
      expect.objectContaining({ severity: 'error', cityId: 'bangalore', file: FIXTURE, line, rule: '5.5' }),
    ])
    expect(issues[0].message).toContain(`value ${term} is "${raw}"`)
  })

  it('reports every bad value, each with its own line', () => {
    const issues = issuesFor('1\nfoo\n3\n4\n\nbar\n6')
    expect(issues.map((i) => [i.rule, i.line])).toEqual([
      ['5.5', 2],
      ['5.5', 6],
    ])
  })
})

describe('parseWorldFile: degenerate transform (5.6)', () => {
  it.each([
    { name: 'parallel pixel axes', text: '1\n2\n2\n4\n77\n12' },
    { name: 'all-zero scale and rotation terms', text: '0\n0\n0\n0\n77\n12' },
  ])('reports $name as a rule 5.6 error stating the transform is degenerate', ({ text }) => {
    const issues = issuesFor(text)
    expect(issues).toEqual([
      expect.objectContaining({ severity: 'error', cityId: 'bangalore', file: FIXTURE, rule: '5.6' }),
    ])
    expect(issues[0].message).toMatch(/degenerate/)
  })

  it('determinant is A·E − B·D', () => {
    expect(determinant({ a: 2, d: 5, b: 3, e: -7, c: 0, f: 0 })).toBe(2 * -7 - 3 * 5)
    expect(determinant(parseFixture())).toBeLessThan(0)
  })

  it('lngLatToPixel refuses a degenerate transform', () => {
    expect(() => lngLatToPixel({ a: 1, d: 2, b: 2, e: 4, c: 0, f: 0 }, 77, 12)).toThrow(RangeError)
  })
})

describe('computeCorners: 1914 Bangalore (5.3, 5.4)', () => {
  it('returns the worked-example corners in TL, TR, BR, BL order for the original 2717 × 2348 px size', () => {
    const corners = computeCorners(parseFixture(), WIDTH_PX, HEIGHT_PX)
    expect(roundCorners(corners)).toEqual(EXPECTED_1914_CORNERS)
  })

  it('uses the dimensions passed in, so the 2048 px web copy size would misplace the far corners', () => {
    const t = parseFixture()
    const original = computeCorners(t, WIDTH_PX, HEIGHT_PX)
    const webSized = computeCorners(t, 2048, 1770)
    expect(webSized[0]).toEqual(original[0])
    expect(roundCorners(webSized).slice(1)).not.toEqual(EXPECTED_1914_CORNERS.slice(1))
  })

  it.each([
    [0, HEIGHT_PX],
    [WIDTH_PX, 0],
    [2717.5, HEIGHT_PX],
    [WIDTH_PX, Number.NaN],
  ])('throws a RangeError for an image size of %s × %s px', (w, h) => {
    expect(() => computeCorners(parseFixture(), w, h)).toThrow(RangeError)
  })
})

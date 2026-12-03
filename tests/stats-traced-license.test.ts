// Unit tests for the traced-data credit in `stats.json` `sources` (ghost-map task 1.2,
// Requirements 9.5 and 9.6). Inline licence text and inline lakes only: no file reads.
import { describe, expect, it } from 'vitest'
import {
  CC_BY_4_HEADING,
  computeStats,
  statsSources,
  TRACED_DATA_LICENSE,
  TRACED_DATA_LICENSE_PATH,
  TRACED_DATA_TITLE,
  tracedDataSource,
  type StatsOverlay,
  type StatsSource,
} from '../scripts/lib/stats.ts'

const REPO = 'https://github.com/souparno-nag/ghost-lakes/blob/main'
const LICENSE_URL = `${REPO}/data/LICENSE`

/** The opening of the CC BY 4.0 legal code, as `data/LICENSE` holds it. */
const CC_BY_TEXT = [
  '',
  'Attribution 4.0 International',
  '',
  '=======================================================================',
  '',
  'Creative Commons Corporation ("Creative Commons") is not a law firm and',
].join('\n')

const MIT_TEXT = 'MIT License\n\nCopyright (c) 2026 Ghost Lakes\n'
const CC_BY_SA_TEXT = 'Attribution-ShareAlike 4.0 International\n\n=====\n'

const LAKES = [{ sourceYear: 1955 }, { sourceYear: 1914 }, { sourceYear: 1930 }]

const OVERLAYS: StatsOverlay[] = [
  { id: 'blr-1955', title: 'AMS sheet', year: 1955, source: 'https://example.org/ams', license: 'Public domain' },
  { id: 'blr-1914', title: 'Bangalore 1914', year: 1914, source: 'https://example.org/1914', license: 'Public domain' },
]

/** The credit for the inline lakes, unwrapped; fails the test when there is none. */
function credit(): StatsSource {
  const result = tracedDataSource(CC_BY_TEXT, LAKES, REPO)
  if (result.value === null) throw new Error('expected a traced-data credit')
  return result.value
}

describe('tracedDataSource', () => {
  it('gives the CC BY 4.0 entry for the Attribution 4.0 International heading', () => {
    expect(CC_BY_TEXT).toContain(CC_BY_4_HEADING)
    const result = tracedDataSource(CC_BY_TEXT, LAKES, REPO)
    expect(result.issue).toBeNull()
    expect(result.value).toEqual({
      title: 'Traced lakes and coverage',
      source: LICENSE_URL,
      license: 'CC BY 4.0',
      year: 1914,
    })
    expect(result.value?.title).toBe(TRACED_DATA_TITLE)
    expect(result.value?.license).toBe(TRACED_DATA_LICENSE)
  })

  it('accepts a BOM, CRLF line endings and a trailing slash on the repo URL', () => {
    const result = tracedDataSource(`\uFEFF${CC_BY_TEXT.replace(/\n/g, '\r\n')}`, LAKES, `${REPO}/`)
    expect(result.value?.source).toBe(LICENSE_URL)
    expect(result.value?.license).toBe('CC BY 4.0')
  })

  it('gives an error naming data/LICENSE and no entry when the file is missing', () => {
    const result = tracedDataSource(null, LAKES, REPO)
    expect(result.value).toBeNull()
    expect(result.issue).not.toBeNull()
    expect(result.issue?.file).toBe(TRACED_DATA_LICENSE_PATH)
    expect(result.issue?.file).toBe('data/LICENSE')
    expect(result.issue?.rule).toBe('9.6')
    expect(result.issue?.message).toContain('data/LICENSE')
  })

  it.each([
    ['MIT', MIT_TEXT],
    ['CC BY-SA 4.0', CC_BY_SA_TEXT],
    ['empty', ''],
    ['heading not first', `Some preface\n${CC_BY_TEXT}`],
  ])('gives an error naming data/LICENSE and no entry for an unrecognised heading (%s)', (_name, text) => {
    const result = tracedDataSource(text, LAKES, REPO)
    expect(result.value).toBeNull()
    expect(result.issue?.file).toBe('data/LICENSE')
    expect(result.issue?.rule).toBe('9.6')
    expect(result.issue?.message).toContain('data/LICENSE')
  })

  it('uses the earliest lake sourceYear as the year', () => {
    expect(tracedDataSource(CC_BY_TEXT, [{ sourceYear: 1955 }], REPO).value?.year).toBe(1955)
    expect(tracedDataSource(CC_BY_TEXT, [{ sourceYear: 1955 }, { sourceYear: 1914 }], REPO).value?.year).toBe(1914)
    expect(tracedDataSource(CC_BY_TEXT, [{ sourceYear: 1914 }, { sourceYear: 1955 }], REPO).value?.year).toBe(1914)
    expect(credit().year).toBe(1914)
  })

  it('never carries the licence "MIT", whatever the licence text', () => {
    for (const text of [CC_BY_TEXT, MIT_TEXT, CC_BY_SA_TEXT, '', null]) {
      const { value, issue } = tracedDataSource(text, LAKES, REPO)
      expect(value?.license ?? '').not.toMatch(/MIT/i)
      // Without an entry there is always an issue: no licence is silently guessed.
      if (value === null) expect(issue).not.toBeNull()
    }
  })
})

describe('traced-data entry in stats.json sources', () => {
  it('is appended straight after the overlay credits, sorted by year', () => {
    const sources = statsSources({ overlays: OVERLAYS, floodPoints: [], drains: [], tracedData: credit() })
    expect(sources.map((s) => s.title)).toEqual(['Bangalore 1914', 'AMS sheet', 'Traced lakes and coverage'])
    expect(sources[sources.length - 1]).toEqual(credit())
  })

  it('leaves the list unchanged when no traced-data entry is given', () => {
    const sources = statsSources({ overlays: OVERLAYS, floodPoints: [], drains: [] })
    expect(sources.map((s) => s.title)).toEqual(['Bangalore 1914', 'AMS sheet'])
  })

  it('reaches computeStats output, with no MIT entry', () => {
    const stats = computeStats({ lakes: [], floodPoints: [], drains: [], overlays: OVERLAYS, tracedData: credit() })
    expect(stats.sources).toHaveLength(OVERLAYS.length + 1)
    expect(stats.sources[OVERLAYS.length]).toEqual(credit())
    expect(stats.sources.some((s) => /MIT/i.test(s.license))).toBe(false)
  })
})

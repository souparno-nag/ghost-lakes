// Unit tests for the attribution check (Requirements 12.2, 12.3).
// Inline strings only: these tests never read docs/ATTRIBUTION.md.

import { describe, expect, it } from 'vitest'
import { ATTRIBUTION_PATH, checkAttribution } from '../scripts/lib/attribution.ts'
import type { Issue } from '../scripts/lib/result.ts'

const PATH = ATTRIBUTION_PATH
const CITY = 'testcity'
const TITLE = 'BBMP flood-prone locations'

const check = (text: string | null, ids: string[], titles: string[] = []): Issue[] =>
  checkAttribution(text, PATH, ids, titles, CITY)

/** True when the text lists the single overlay id `id`. */
const listsId = (text: string, id = 'blr-1914'): boolean => check(text, [id]).length === 0

/** True when the text lists the single source title `title`. */
const listsTitle = (text: string, title = TITLE): boolean => check(text, [], [title]).length === 0

const BANNED_PHRASES = ['will flood', 'unsafe', 'illegal', 'encroach']

describe('checkAttribution', () => {
  it('uses docs/ATTRIBUTION.md as the expected path', () => {
    expect(ATTRIBUTION_PATH).toBe('docs/ATTRIBUTION.md')
  })

  it('gives one 12.3 error naming the path when the file is missing', () => {
    const issues = check(null, ['blr-1914'], [TITLE])
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ severity: 'error', rule: '12.3', cityId: CITY, file: PATH })
    expect(issues[0].message).toContain(PATH)
  })

  it('gives one 12.2 error naming a missing overlay id', () => {
    const issues = check('# Credits\n\n- Some other map\n', ['blr-1914'])
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ severity: 'error', rule: '12.2', cityId: CITY, file: PATH })
    expect(issues[0].message).toContain('"blr-1914"')
  })

  it('gives one 12.2 error naming a missing source title', () => {
    const issues = check('- blr-1914: 1914 map\n', ['blr-1914'], [TITLE])
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ severity: 'error', rule: '12.2', cityId: CITY, file: PATH })
    expect(issues[0].message).toContain(`"${TITLE}"`)
  })

  it('gives no issues when every id and title is listed', () => {
    const text = `## Old maps\n\n- \`blr-1914\`: Bangalore 1914\n\n## Flood points\n\n- ${TITLE} (CC BY 4.0)\n`
    expect(check(text, ['blr-1914'], [TITLE])).toEqual([])
  })

  it('gives no issues for an empty city with nothing to credit', () => {
    expect(check('', [], [])).toEqual([])
  })

  it('reports ids first, then titles, each in input order and once', () => {
    const issues = check('nothing here', ['b-map', 'a-map', 'b-map'], ['Title Two', 'Title One', 'Title Two'])
    expect(issues.map((i) => i.message.match(/"([^"]+)"/)?.[1])).toEqual([
      'b-map',
      'a-map',
      'Title Two',
      'Title One',
    ])
    for (const issue of issues) {
      expect(issue).toMatchObject({ severity: 'error', rule: '12.2', cityId: CITY, file: PATH })
    }
  })

  it('never counts an empty or whitespace-only entry as listed', () => {
    expect(check('anything', [''], ['   '])).toHaveLength(2)
  })

  describe('whole-entry matching for overlay ids', () => {
    it.each([
      ['backticks', 'Map id `blr-1914`.'],
      ['parentheses', 'The 1914 map (blr-1914) is public domain.'],
      ['end of sentence', 'The overlay is blr-1914.'],
      ['URL path segment', 'See https://example.org/blr-1914/ for details.'],
      ['start of text', 'blr-1914 is credited'],
    ])('matches in %s', (_label, text) => {
      expect(listsId(text)).toBe(true)
    })

    it.each([
      ['longer number', 'Map blr-19145 only.'],
      ['file name prefix', 'Image oldmap-blr-1914.jpg only.'],
      ['letter before', 'xblr-1914'],
      ['hyphen suffix', 'blr-1914-v2'],
      ['underscore suffix', 'blr-1914_v2'],
    ])('does not match in %s', (_label, text) => {
      expect(listsId(text)).toBe(false)
    })

    it('is case-sensitive', () => {
      expect(listsId('Map BLR-1914 is credited.')).toBe(false)
    })

    it('treats regex characters in an id literally', () => {
      expect(listsId('map blr.1914 here', 'blr.1914')).toBe(true)
      expect(listsId('map blrx1914 here', 'blr.1914')).toBe(false)
    })
  })

  describe('whole-entry matching for source titles', () => {
    it('is case-insensitive', () => {
      expect(listsTitle('### bbmp FLOOD-PRONE Locations\n')).toBe(true)
    })

    it('matches a title wrapped across lines', () => {
      expect(listsTitle('- Data: BBMP flood-prone\n  locations, CC BY 4.0\n')).toBe(true)
    })

    it('ignores leading and trailing whitespace in the title', () => {
      expect(listsTitle('Credit: BBMP flood-prone locations.', `  ${TITLE}\n`)).toBe(true)
    })

    it('does not match inside a longer word', () => {
      expect(listsTitle('BBMP flood-prone locationsx')).toBe(false)
    })

    it('does not match when markup splits the title', () => {
      expect(listsTitle('**BBMP** flood-prone locations')).toBe(false)
      expect(listsTitle('BBMP flood\\-prone locations')).toBe(false)
    })

    it('matches when markup wraps the whole title', () => {
      expect(listsTitle('**BBMP flood-prone locations**')).toBe(true)
      expect(listsTitle('[BBMP flood-prone locations](https://example.org)')).toBe(true)
    })
  })

  it('uses none of the banned phrases in any message (10.8)', () => {
    const issues = [...check(null, ['blr-1914'], [TITLE]), ...check('', ['blr-1914'], [TITLE])]
    expect(issues).toHaveLength(3)
    for (const { message } of issues) {
      for (const phrase of BANNED_PHRASES) {
        expect(message.toLowerCase()).not.toContain(phrase)
      }
    }
  })
})

// Feature: ghost-map. The brief and the attribution file use the app's wording and record the
// ghost-map decisions (Requirements 5.10, 9.7, 16.1, 16.2). Reads the real docs on purpose.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const repoRoot = new URL('../', import.meta.url)
const readDoc = (path: string) => readFileSync(new URL(path, repoRoot), 'utf8')

const brief = readDoc('docs/PROJECT_BRIEF.md')
const attribution = readDoc('docs/ATTRIBUTION.md')

/** The text of one `## ` section, from its heading up to the next `## ` heading. */
function section(doc: string, headingStart: string): string {
  const lines = doc.split('\n')
  const start = lines.findIndex((line) => line.startsWith(`## ${headingStart}`))
  if (start === -1) throw new Error(`No section starting "## ${headingStart}"`)
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => line.startsWith('## '))
  return rest.slice(0, end === -1 ? undefined : end).join('\n')
}

const CONFIDENCE_WORDING = [
  '`high` = clearly drawn',
  '`medium` = partly visible',
  '`low` = faint or cut off at the map edge',
]

describe('confidence wording', () => {
  it.each([
    ['docs/PROJECT_BRIEF.md', brief],
    ['docs/ATTRIBUTION.md', attribution],
  ])('%s uses the three Result_Card confidence phrases', (_path, doc) => {
    for (const phrase of CONFIDENCE_WORDING) expect(doc).toContain(phrase)
  })

  it('neither doc keeps the old "inferred" wording for low confidence', () => {
    expect(brief).not.toMatch(/`low` = inferred/)
    expect(attribution).not.toMatch(/`low` = inferred/)
  })
})

describe('traced-data licence in docs/ATTRIBUTION.md', () => {
  it('credits the traced data as CC BY 4.0 linked to data/LICENSE in the summary table', () => {
    const row = attribution.split('\n').find((line) => line.startsWith('| Traced lakes and coverage'))
    expect(row).toBeDefined()
    expect(row).toContain('CC BY 4.0')
    expect(row).toContain('(../data/LICENSE)')
    expect(row).not.toContain('MIT')
  })

  it('names CC BY 4.0 as the licence in the traced-data section, linked to data/LICENSE', () => {
    const traced = section(attribution, 'Traced lakes and coverage')
    const licenseLine = traced.split('\n').find((line) => line.startsWith('**License.**'))
    expect(licenseLine).toBeDefined()
    expect(licenseLine).toMatch(/^\*\*License\.\*\* Creative Commons Attribution 4\.0 International \(CC BY 4\.0\)/)
    expect(licenseLine).toContain('(../data/LICENSE)')
  })

  it('no longer credits the traced data as MIT', () => {
    expect(attribution).not.toContain('MIT (this repository)')
  })
})

describe('ghost-map decision log in docs/PROJECT_BRIEF.md section 19', () => {
  const log = section(brief, '19.')
  const entry = log.split('\n').find((line) => line.includes('(ghost-map spec)'))

  it('has a ghost-map decision-log entry', () => {
    expect(entry).toBeDefined()
  })

  it.each([
    ['three distinct connection states', ['`offline`', '`search-unavailable`', '`data-unavailable`']],
    ['loading year from the earliest overlay, not "1955"', ['earliest available overlay', '"1955"']],
    ['traced data under CC BY 4.0 with no fallback', ['CC BY 4.0', '`data/LICENSE`', 'no fallback']],
    ['reworded not-traced-yet copy', ['not-traced-yet copy is reworded']],
    ['trace-guide link', ['`docs/TRACE_YOUR_CITY.md`']],
  ])('records the decision: %s', (_decision, phrases) => {
    for (const phrase of phrases) expect(entry).toContain(phrase)
  })
})

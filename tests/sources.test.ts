// Unit tests for the empty flood-point and drain path (Requirements 9.1, 9.2, 9.3).
// Inline config objects only: no reads from data/raw/, data/traced/ or src/cities/*.json.
// The empty FeatureCollections themselves (9.1, 9.2) are covered in tests/source-layers.test.ts.

import { describe, expect, it } from 'vitest'
import { pendingSourceWarnings } from '../scripts/lib/config.ts'
import { formatIssue, hasErrors } from '../scripts/lib/result.ts'
import type { SourceSpec } from '../scripts/lib/types.ts'

const FLOOD: SourceSpec = {
  file: 'data/raw/testcity/flood-points.kml',
  title: 'Test flood-prone locations',
  source: 'https://example.org/flood-points',
  license: 'CC BY 4.0',
}

const DRAIN: SourceSpec = {
  file: 'data/raw/testcity/drains.kml',
  title: 'Test stormwater drains',
  source: 'https://example.org/drains',
  license: 'ODbL',
}

const BANNED_PHRASES = ['will flood', 'unsafe', 'illegal', 'encroach']

describe('pendingSourceWarnings', () => {
  it('gives no issues when neither source is declared (9.1, 9.2)', () => {
    expect(pendingSourceWarnings({ id: 'testcity' })).toEqual([])
  })

  it('gives one 9.3 Warning naming a declared flood-point source', () => {
    const issues = pendingSourceWarnings({ id: 'testcity', floodPointSource: FLOOD })
    expect(issues).toHaveLength(1)
    const [w] = issues
    expect(w).toMatchObject({ severity: 'warning', cityId: 'testcity', rule: '9.3', file: FLOOD.file })
    expect(w.message).toContain('floodPointSource')
    expect(w.message).toContain(FLOOD.title)
    expect(w.message).toContain('flood-points.geojson')
    expect(w.message).toContain('empty FeatureCollection')
    expect(w.fid).toBeUndefined()
    expect(w.line).toBeUndefined()
  })

  it('gives one 9.3 Warning naming a declared drain source', () => {
    const issues = pendingSourceWarnings({ id: 'testcity', drainSource: DRAIN })
    expect(issues).toHaveLength(1)
    const [w] = issues
    expect(w).toMatchObject({ severity: 'warning', cityId: 'testcity', rule: '9.3', file: DRAIN.file })
    expect(w.message).toContain('drainSource')
    expect(w.message).toContain(DRAIN.title)
    expect(w.message).toContain('drains.geojson')
    expect(w.message).toContain('empty FeatureCollection')
  })

  it('gives two Warnings, flood points first, when both sources are declared', () => {
    // Drain declared first in the object: the output order must not follow key order.
    const issues = pendingSourceWarnings({ id: 'testcity', drainSource: DRAIN, floodPointSource: FLOOD })
    expect(issues.map((i) => i.file)).toEqual([FLOOD.file, DRAIN.file])
    expect(issues[0].message).toContain('flood-points.geojson')
    expect(issues[0].message).not.toContain('drains.geojson')
    expect(issues[1].message).toContain('drains.geojson')
    expect(issues[1].message).not.toContain('flood-points.geojson')
    expect(issues.every((i) => i.severity === 'warning' && i.rule === '9.3')).toBe(true)
    // Warnings never fail the build (glossary: Warning).
    expect(hasErrors(issues)).toBe(false)
  })

  it('prints in the shared issue format with city, file and rule', () => {
    const [w] = pendingSourceWarnings({ id: 'testcity', floodPointSource: FLOOD })
    expect(formatIssue(w)).toBe(`WARNING [testcity] ${FLOOD.file} (rule 9.3): ${w.message}`)
  })

  it('uses none of the banned phrases in any Warning message (10.8)', () => {
    const issues = pendingSourceWarnings({ id: 'testcity', floodPointSource: FLOOD, drainSource: DRAIN })
    expect(issues).toHaveLength(2)
    for (const { message } of issues) {
      for (const phrase of BANNED_PHRASES) {
        expect(message.toLowerCase()).not.toContain(phrase)
      }
    }
  })
})

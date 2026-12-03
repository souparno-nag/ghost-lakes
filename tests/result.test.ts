import { describe, expect, it } from 'vitest'
import { error, formatIssue, hasErrors, warning } from '../scripts/lib/result.ts'

describe('issue model', () => {
  it('error and warning set the severity and keep every other field', () => {
    const e = error({ cityId: 'bangalore', rule: '1.4', message: 'id differs from file name' })
    const w = warning({ cityId: 'bangalore', rule: '2.2', message: 'overlay pending' })
    expect(e).toEqual({ severity: 'error', cityId: 'bangalore', rule: '1.4', message: 'id differs from file name' })
    expect(w.severity).toBe('warning')
  })

  it('hasErrors is true only when an error is present', () => {
    const w = warning({ cityId: 'c', rule: '3.12', message: 'empty' })
    const e = error({ cityId: 'c', rule: '3.1', message: 'bad' })
    expect(hasErrors([])).toBe(false)
    expect(hasErrors([w])).toBe(false)
    expect(hasErrors([w, e])).toBe(true)
  })
})

describe('formatIssue', () => {
  it('prints severity, city id, file, fid, rule and message', () => {
    const text = formatIssue(
      error({
        cityId: 'bangalore',
        file: 'data/traced/bangalore/lakes-1914.geojson',
        fid: 3,
        rule: '3.1',
        message: 'unknown confidence "emedium"',
      }),
    )
    expect(text).toBe(
      'ERROR [bangalore] data/traced/bangalore/lakes-1914.geojson fid 3 (rule 3.1): unknown confidence "emedium"',
    )
  })

  it('prints the line number when given', () => {
    const text = formatIssue(
      error({ cityId: 'bangalore', file: 'x.wld', line: 4, rule: '5.5', message: 'not a finite number' }),
    )
    expect(text).toBe('ERROR [bangalore] x.wld line 4 (rule 5.5): not a finite number')
  })

  it('omits file, fid and line when absent', () => {
    expect(formatIssue(warning({ cityId: 'c', rule: '2.2', message: 'pending' }))).toBe(
      'WARNING [c] (rule 2.2): pending',
    )
  })

  it('prints fid 0', () => {
    expect(formatIssue(error({ cityId: 'c', fid: 0, rule: '3.6', message: 'duplicate' }))).toBe(
      'ERROR [c] fid 0 (rule 3.6): duplicate',
    )
  })
})

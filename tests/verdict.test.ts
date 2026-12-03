import { describe, expect, it } from 'vitest'
import { distanceText, NEAR_THRESHOLD_M, verdictFor } from '../src/lib/verdict.ts'

const BANNED = /will flood|unsafe|illegal|encroach/i

describe('verdictFor', () => {
  it('says "not traced" outside coverage, whatever the distance', () => {
    for (const distanceM of [0, 5, 500, null]) {
      const v = verdictFor({ inCoverage: false, distanceM })
      expect(v.kind).toBe('not-traced')
      expect(v.label).toBe("We haven't traced old maps for this area yet")
      expect(v.distanceText).toBeNull()
    }
  })

  it('says "on" at 0 m, with no distance text', () => {
    expect(verdictFor({ inCoverage: true, distanceM: 0 })).toEqual({
      kind: 'on',
      label: 'On a former lake bed',
      distanceText: null,
    })
  })

  it('says "near" above 0 m up to and including 100 m (unrounded)', () => {
    expect(verdictFor({ inCoverage: true, distanceM: 0.1 }).kind).toBe('near')
    expect(verdictFor({ inCoverage: true, distanceM: NEAR_THRESHOLD_M }).kind).toBe('near')
    const v = verdictFor({ inCoverage: true, distanceM: 34.9 })
    expect(v.label).toBe('Near a former lake bed')
    expect(v.distanceText).toBe('about 30 m')
  })

  it('says "not near" above 100 m, even when the rounded distance shows 100 m', () => {
    const v = verdictFor({ inCoverage: true, distanceM: 100.1 })
    expect(v.kind).toBe('not-near')
    expect(v.label).toBe('Not near a traced former lake')
    expect(v.distanceText).toBe('about 100 m')
  })

  it('says "not near" with no distance when nothing is traced inside the coverage', () => {
    expect(verdictFor({ inCoverage: true, distanceM: null })).toMatchObject({ kind: 'not-near', distanceText: null })
  })

  it('rejects impossible distances', () => {
    for (const d of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => verdictFor({ inCoverage: true, distanceM: d })).toThrow(RangeError)
    }
  })

  it('never uses banned wording', () => {
    for (const inCoverage of [true, false]) {
      for (const distanceM of [0, 50, 500, null]) {
        expect(verdictFor({ inCoverage, distanceM }).label).not.toMatch(BANNED)
      }
    }
  })
})

describe('distanceText', () => {
  it('rounds to the nearest 10 m and prefixes "about"', () => {
    expect(distanceText(828.7)).toBe('about 830 m')
    expect(distanceText(35)).toBe('about 40 m')
    expect(distanceText(14.9)).toBe('about 10 m')
  })

  it('never shows "about 0 m" for a positive distance', () => {
    expect(distanceText(0.4)).toBe('about 10 m')
    expect(distanceText(4.9)).toBe('about 10 m')
  })

  it('rejects 0, negative and non-finite distances', () => {
    for (const d of [0, -3, Number.NaN]) expect(() => distanceText(d)).toThrow(RangeError)
  })
})

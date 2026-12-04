import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  RAIN_CATEGORY_ORDER,
  classifyRainfall,
  parseRainForecast,
} from '../src/lib/rain.ts'

describe('rain properties', () => {
  it('classification is monotonic as daily rain increases', () => {
    fc.assert(
      fc.property(
        fc.tuple(
          fc.double({ min: 0, max: 1_000, noNaN: true, noDefaultInfinity: true }),
          fc.double({ min: 0, max: 1_000, noNaN: true, noDefaultInfinity: true }),
        ),
        ([first, second]) => {
          const lower = Math.min(first, second)
          const higher = Math.max(first, second)
          const lowerRank = RAIN_CATEGORY_ORDER.indexOf(classifyRainfall(lower))
          const higherRank = RAIN_CATEGORY_ORDER.indexOf(classifyRainfall(higher))
          expect(higherRank).toBeGreaterThanOrEqual(lowerRank)
        },
      ),
    )
  })

  it('any generated API body parses or returns an error without throwing', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (body) => {
        expect(() => parseRainForecast(body)).not.toThrow()
        const result = parseRainForecast(body)
        expect(result.ok === true || result.ok === false).toBe(true)
      }),
    )
  })

  it('every generated valid 3-day API body parses', () => {
    fc.assert(
      fc.property(
        fc.tuple(
          fc.double({ min: 0, max: 1_000, noNaN: true, noDefaultInfinity: true }),
          fc.double({ min: 0, max: 1_000, noNaN: true, noDefaultInfinity: true }),
          fc.double({ min: 0, max: 1_000, noNaN: true, noDefaultInfinity: true }),
        ),
        (totals) => {
          const result = parseRainForecast({
            daily: {
              time: ['2026-12-04', '2026-12-05', '2026-12-06'],
              precipitation_sum: totals,
            },
          })
          expect(result.ok).toBe(true)
        },
      ),
    )
  })
})

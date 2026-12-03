// Unit tests for the overlays.json order rule (Requirement 2.5): year ascending, then id.
// Inline objects only: no reads from src/cities/, data/traced/ or data/raw/.

import { describe, expect, it } from 'vitest'
import { sortOverlays } from '../scripts/lib/config.ts'

const ids = (overlays: { id: string }[]): string[] => overlays.map((o) => o.id)

describe('sortOverlays', () => {
  it('orders by ascending year', () => {
    const sorted = sortOverlays([
      { id: 'blr-1955', year: 1955 },
      { id: 'blr-1914', year: 1914 },
      { id: 'blr-1880', year: 1880 },
    ])
    expect(ids(sorted)).toEqual(['blr-1880', 'blr-1914', 'blr-1955'])
  })

  it('breaks a tie in year by id', () => {
    const sorted = sortOverlays([
      { id: 'blr-1955-b', year: 1955 },
      { id: 'blr-1914', year: 1914 },
      { id: 'blr-1955-a', year: 1955 },
    ])
    expect(ids(sorted)).toEqual(['blr-1914', 'blr-1955-a', 'blr-1955-b'])
  })

  it('compares ids by code unit, not locale, so upper case sorts before lower case', () => {
    const sorted = sortOverlays([
      { id: 'a-map', year: 1914 },
      { id: 'B-map', year: 1914 },
    ])
    expect(ids(sorted)).toEqual(['B-map', 'a-map'])
  })

  it('returns a new array and leaves the input order untouched', () => {
    const input = [
      { id: 'blr-1955', year: 1955 },
      { id: 'blr-1914', year: 1914 },
    ]
    const sorted = sortOverlays(input)
    expect(sorted).not.toBe(input)
    expect(ids(input)).toEqual(['blr-1955', 'blr-1914'])
  })

  it('returns an empty array for no overlays', () => {
    expect(sortOverlays([])).toEqual([])
  })
})

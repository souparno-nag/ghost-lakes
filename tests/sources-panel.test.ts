// Example tests for the Sources_Panel credit list (ghost-map Requirements 9.1–9.5, 13.7).
// Reads the two stats fixtures under tests/fixtures/city/: one with the traced-data
// CC BY 4.0 entry, one built before that entry existed.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { CityStats } from '../src/cities/types.ts'
import { sourceCredits } from '../src/features/sources/sources.ts'

const REPO_BLOB = 'https://github.com/souparno-nag/ghost-lakes/blob/main'

function fixture(name: string): CityStats {
  const url = new URL(`./fixtures/city/${name}`, import.meta.url)
  return JSON.parse(readFileSync(fileURLToPath(url), 'utf8')) as CityStats
}

const withTraced = fixture('stats.json')
const withoutTraced = fixture('stats-no-traced-credit.json')

describe('sourceCredits', () => {
  it('lists every stats.sources entry first, in file order, with title, licence, year and link', () => {
    const credits = sourceCredits(withTraced)
    withTraced.sources.forEach((s, i) => {
      expect(credits[i]).toMatchObject({
        title: s.title,
        license: s.license,
        year: s.year,
        href: s.source,
      })
    })
  })

  it('adds the basemap, Nominatim, Open-Meteo and MIT code credits after the stats entries', () => {
    const credits = sourceCredits(withTraced)
    const fixed = credits.slice(withTraced.sources.length)
    expect(fixed).toHaveLength(4)

    const [basemap, nominatim, openMeteo, code] = fixed
    expect(basemap.title).toMatch(/OpenStreetMap/)
    expect(basemap.title).toMatch(/OpenFreeMap/)
    expect(basemap.license).toBe('ODbL 1.0')
    expect(basemap.href).toBe('https://www.openstreetmap.org/copyright')

    expect(nominatim.title).toMatch(/Nominatim/)
    expect(nominatim.title).toMatch(/usage policy/)
    expect(nominatim.href).toMatch(/^https:\/\//)

    expect(openMeteo.title).toBe('Weather data by Open-Meteo.com')
    expect(openMeteo.license).toBe('CC BY 4.0')
    expect(openMeteo.href).toBe('https://open-meteo.com/en/licence')

    expect(code.license).toBe('MIT')
    expect(code.href).toBe(`${REPO_BLOB}/LICENSE`)
  })

  it('renders the traced-data row as CC BY 4.0 linking to data/LICENSE', () => {
    const traced = sourceCredits(withTraced).find((c) => c.title === 'Traced lakes and coverage')
    expect(traced).toBeDefined()
    expect(traced?.license).toBe('CC BY 4.0')
    expect(traced?.href).toBe(`${REPO_BLOB}/data/LICENSE`)
    expect(traced?.repoPath).toBe('data/LICENSE')
  })

  it('is one row shorter, without failing, when the traced-data entry is absent', () => {
    expect(() => sourceCredits(withoutTraced)).not.toThrow()
    const without = sourceCredits(withoutTraced)
    const withRow = sourceCredits(withTraced)
    expect(without).toHaveLength(withRow.length - 1)
    expect(without.some((c) => c.title === 'Traced lakes and coverage')).toBe(false)
    // No licence is guessed for the traced data: only the code credit says MIT.
    expect(without.filter((c) => c.license === 'MIT').map((c) => c.repoPath)).toEqual(['LICENSE'])
  })

  it('links repo files to the GitHub main blob URL, never a site path', () => {
    const repoCredits = sourceCredits(withTraced).filter((c) => c.repoPath !== undefined)
    expect(repoCredits.map((c) => c.repoPath).sort()).toEqual(['LICENSE', 'data/LICENSE'])
    for (const c of repoCredits) {
      expect(c.href).toBe(`${REPO_BLOB}/${c.repoPath}`)
    }
    for (const c of sourceCredits(withTraced)) {
      expect(c.href).toMatch(/^https:\/\//)
    }
  })
})

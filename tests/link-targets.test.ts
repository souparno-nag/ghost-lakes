// Feature: ghost-map. Every Next_Action and Sources_Panel link into this repository points at a
// file that exists (Requirements 15.1–15.4, 13.7). Reads the real repository files on purpose.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { CityStats } from '../src/cities/types.ts'
import {
  REPO_FILE_URL,
  SYSTEM_STATE_IDS,
  TRACE_GUIDE_ACTION,
  systemState,
  type NextAction,
} from '../src/content/states.ts'
import { sourceCredits } from '../src/features/sources/sources.ts'

const repoRoot = new URL('../', import.meta.url)
const repoFile = (path: string) => new URL(path, repoRoot)

type RepoLink = { href: string; repoPath: string }

/** Every link Next_Action carrying a `repoPath`, across all nine states. */
function stateRepoLinks(): RepoLink[] {
  const links: RepoLink[] = []
  for (const id of SYSTEM_STATE_IDS) {
    const { nextActions } = systemState(id, { cityName: 'Bengaluru', oldestOverlayYear: 1914 })
    for (const action of nextActions as NextAction[]) {
      if (action.kind === 'link' && action.repoPath !== undefined) {
        links.push({ href: action.href, repoPath: action.repoPath })
      }
    }
  }
  return links
}

/** Every Sources_Panel credit carrying a `repoPath`, for every city's real `stats.json`. */
function sourceRepoLinks(): RepoLink[] {
  const links: RepoLink[] = []
  for (const city of readdirSync(repoFile('public/data/'))) {
    const statsUrl = repoFile(`public/data/${city}/stats.json`)
    if (!existsSync(statsUrl)) continue
    const stats = JSON.parse(readFileSync(statsUrl, 'utf8')) as Pick<CityStats, 'sources'>
    for (const credit of sourceCredits(stats)) {
      if (credit.repoPath !== undefined) links.push({ href: credit.href, repoPath: credit.repoPath })
    }
  }
  return links
}

describe('Next_Action repo links', () => {
  const links = stateRepoLinks()

  it('include the not-traced-yet Trace_Guide link', () => {
    expect(links).toContainEqual({
      href: `${REPO_FILE_URL}/docs/TRACE_YOUR_CITY.md`,
      repoPath: 'docs/TRACE_YOUR_CITY.md',
    })
    expect(systemState('not-traced-yet', { cityName: 'X', oldestOverlayYear: null }).nextActions)
      .toContainEqual(TRACE_GUIDE_ACTION)
  })

  it.each(links)('$repoPath exists and $href is its main blob URL', ({ href, repoPath }) => {
    expect(existsSync(repoFile(repoPath))).toBe(true)
    expect(href).toBe(`${REPO_FILE_URL}/${repoPath}`)
  })
})

describe('Sources_Panel repo links', () => {
  const links = sourceRepoLinks()

  it('include LICENSE and data/LICENSE', () => {
    const paths = links.map((l) => l.repoPath)
    expect(paths).toContain('LICENSE')
    expect(paths).toContain('data/LICENSE')
  })

  it.each(links)('$repoPath exists and $href is its main blob URL', ({ href, repoPath }) => {
    expect(existsSync(repoFile(repoPath))).toBe(true)
    expect(href).toBe(`${REPO_FILE_URL}/${repoPath}`)
  })
})

describe('Trace_Guide content', () => {
  const guide = readFileSync(repoFile('docs/TRACE_YOUR_CITY.md'), 'utf8')

  it('covers georeferencing, the coverage polygon and the GeoJSON export options', () => {
    expect(guide).toMatch(/georeferenc/i)
    expect(guide).toMatch(/coverage polygon/i)
    expect(guide).toContain('RFC7946=YES')
    expect(guide).toContain('COORDINATE_PRECISION=7')
  })
})

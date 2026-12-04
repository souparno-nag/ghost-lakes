// The Sources_Panel credit list (ghost-map Requirement 9). Pure: no IO, no DOM.
//
// Every `stats.json` `sources` entry comes first, in file order, exactly as the pipeline wrote
// it. The traced-data credit (CC BY 4.0, linking to `data/LICENSE`) arrives that way too, so
// there is no app-side special case: a city whose stats were built without it simply has no
// such row, and the app never guesses a licence for it (data-honesty rule 3, Requirement 9.5).
// Four fixed credits follow, worded to match `docs/ATTRIBUTION.md`.

import type { CityStats } from '../../cities/types.ts'
import { REPO_FILE_URL } from '../../content/states.ts'

export interface Credit {
  title: string
  license: string
  /** Present for dataset credits from `stats.json`; the fixed service credits carry none. */
  year?: number
  href: string
  /** The repo-relative file `href` points at, when it is a file in this repository on GitHub. */
  repoPath?: string
}

/** OpenFreeMap tiles serving OpenStreetMap data (Requirement 9.2). */
const BASEMAP_CREDIT: Credit = {
  title: 'OpenStreetMap data via OpenFreeMap tiles (© OpenStreetMap contributors, OpenMapTiles)',
  license: 'ODbL 1.0',
  href: 'https://www.openstreetmap.org/copyright',
}

/** Nominatim address search, used under its usage policy (Requirement 9.3). */
const NOMINATIM_CREDIT: Credit = {
  title: 'Address search by Nominatim (OpenStreetMap), used under the Nominatim usage policy',
  license: 'ODbL 1.0',
  href: 'https://operations.osmfoundation.org/policies/nominatim/',
}

/** Open-Meteo daily forecast data used by the selected-place rain strip. */
const OPEN_METEO_CREDIT: Credit = {
  title: 'Weather data by Open-Meteo.com',
  license: 'CC BY 4.0',
  href: 'https://open-meteo.com/en/licence',
}

/** The repository's code licence, linked on GitHub because the site serves only `public/` (Requirement 9.4). */
const CODE_LICENSE_CREDIT: Credit = {
  title: 'Ghost Lakes code',
  license: 'MIT',
  href: `${REPO_FILE_URL}/LICENSE`,
  repoPath: 'LICENSE',
}

/** The repo-relative path of a GitHub `main` blob URL for this repository, or undefined. */
function repoPathOf(href: string): string | undefined {
  const prefix = `${REPO_FILE_URL}/`
  if (!href.startsWith(prefix)) return undefined
  const path = href.slice(prefix.length)
  return path === '' ? undefined : path
}

/**
 * The Sources_Panel credits: every `stats.sources` entry (title, licence, year, link to `source`),
 * then the basemap, Nominatim and the repository MIT licence. Returns fresh objects.
 */
export function sourceCredits(stats: Pick<CityStats, 'sources'>): Credit[] {
  const fromStats = stats.sources.map((s): Credit => {
    const credit: Credit = { title: s.title, license: s.license, year: s.year, href: s.source }
    const repoPath = repoPathOf(s.source)
    if (repoPath !== undefined) credit.repoPath = repoPath
    return credit
  })
  const fixed = [BASEMAP_CREDIT, NOMINATIM_CREDIT, OPEN_METEO_CREDIT, CODE_LICENSE_CREDIT].map((c) => ({ ...c }))
  return [...fromStats, ...fixed]
}

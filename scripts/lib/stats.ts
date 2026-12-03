// Statistics and the headline number for `stats.json` (Requirements 10, 12.7). Pure: no IO.
// Every number here is computed from the build's own data (data-honesty rule 5). Distances come
// from `lakeDistanceM` (turf.js only, 8.1); positions are [lng, lat] in EPSG:4326, distances metres.
// Output text stays plain and serious and never uses "will flood", "unsafe", "illegal" or
// "encroach" (10.8).

import { sortOverlays } from './config.ts'
import { type DistanceLake, lakeDistanceM } from './distance.ts'
import type { Issue } from './result.ts'
import { roundNumber } from './serialize.ts'
import type { CityStats, CleanLake, Drain, FloodPoint, OldMapOverlay, SourceSpec } from './types.ts'

/** A flood point counts towards the headline when it lies within this many metres of a lake (10.3). */
export const HEADLINE_THRESHOLD_M = 100

/** Decimal places of `shareWithin100m` (10.4). */
export const SHARE_DECIMALS = 2

/** One entry of the `sources` list in `stats.json` (12.7). */
export type StatsSource = CityStats['sources'][number]

/** The overlay fields the statistics use. Every `OldMapOverlay` has them. */
export type StatsOverlay = Pick<OldMapOverlay, 'id' | 'title' | 'year' | 'source' | 'license'>

/** The flood-point fields the statistics use. Every `FloodPoint` has them. */
export type StatsFloodPoint = Pick<FloodPoint, 'sourceYear' | 'geometry'>

/** Everything `computeStats` needs for one city. */
export interface StatsInput {
  /** The Lakes_Output: the cleaned lakes of every Available_Overlay. */
  lakes: readonly DistanceLake[]
  /** The Flood_Points_Output. Empty until KML ingestion is built (Requirement 9). */
  floodPoints: readonly StatsFloodPoint[]
  /** The Drains_Output. Only its size is used: the drain source is credited when it is non-empty. */
  drains: readonly Drain[]
  /** Every Available_Overlay of the city, in any order. Pending overlays are not layers of the build. */
  overlays: readonly StatsOverlay[]
  /** The city's `floodPointSource`. Required when `floodPoints` is non-empty. */
  floodPointSource?: SourceSpec
  /** The city's `drainSource`. Required, with a `year`, when `drains` is non-empty. */
  drainSource?: SourceSpec
  /**
   * The traced-data credit from `tracedDataSource` (ghost-map 9.5, 9.6). When given, it is
   * written straight after the old-map credits. Omitted, the list is unchanged.
   */
  tracedData?: StatsSource
}

/** What `methodSentence` needs. */
export interface MethodInput {
  /** Number of lakes in the Lakes_Output. */
  lakesTraced: number
  /** Number of flood points in the Flood_Points_Output. */
  floodPoints: number
  /** Every Available_Overlay, in any order; named with their years. */
  overlays: readonly Pick<OldMapOverlay, 'id' | 'title' | 'year'>[]
  /** The flood-point source. Required when `floodPoints` is greater than 0. */
  floodPointSource?: Pick<SourceSpec, 'title'>
}

/**
 * The contents of `stats.json` (Requirement 10), with exactly the fields `lakesTraced`,
 * `floodPoints`, `floodPointsWithin100m`, `shareWithin100m`, `headlineAvailable`, `method` and
 * `sources`, in that order (10.1).
 *
 * - `lakesTraced` and `floodPoints` are the sizes of the two collections (10.2).
 * - `floodPointsWithin100m` counts the flood points whose unrounded `lakeDistanceM` to `lakes`,
 *   recomputed from the point geometry, is 100 m or less (10.3). The rounded `distanceToLakeM` a
 *   flood point carries is not used, so a point 100.4 m away is not counted. With no lakes the
 *   distance is null and the point is not counted.
 * - With at least one flood point: `shareWithin100m` is `floodPointsWithin100m / floodPoints`
 *   rounded to 2 dp with `roundNumber` (half away from zero on the printed decimal, so 57/200
 *   gives 0.29), and `headlineAvailable` is true (10.4).
 * - With no flood points: `floodPointsWithin100m` is 0, `shareWithin100m` null and
 *   `headlineAvailable` false, so no headline number is invented (10.5).
 * - `method` comes from `methodSentence` (10.5, 10.6); `sources` from `statsSources` (12.7).
 *
 * Throws a RangeError for inconsistent input, which the pipeline must report as a
 * Validation_Error before calling: flood points without a `floodPointSource`, drains without a
 * `drainSource` or without its `year`, or a flood point that is not a finite in-range
 * `[lng, lat]` (from `lakeDistanceM`).
 */
export function computeStats(input: StatsInput): CityStats {
  const { lakes, floodPoints, overlays, floodPointSource } = input
  const total = floodPoints.length
  const within = floodPoints.filter((p) => isWithinThreshold(p, lakes)).length
  const headlineAvailable = total > 0

  return {
    lakesTraced: lakes.length,
    floodPoints: total,
    floodPointsWithin100m: within,
    shareWithin100m: headlineAvailable ? roundNumber(within / total, SHARE_DECIMALS) : null,
    headlineAvailable,
    method: methodSentence({ lakesTraced: lakes.length, floodPoints: total, overlays, floodPointSource }),
    sources: statsSources(input),
  }
}

/**
 * The plain-English `method` text for `stats.json`. Serious in tone, no humour (data-honesty
 * rule 7), and free of "will flood", "unsafe", "illegal" and "encroach" (10.8). Maps are listed by
 * year then id as `the <year> map "<title>"`.
 *
 * With no flood points (10.5), it says no flood-point data has been added yet and how many lakes
 * were traced from which maps, e.g.:
 *
 *   No flood-point data has been added yet, so the share of flood-prone points within 100 m of a
 *   traced lake has not been computed. So far 11 lakes have been traced from the 1914 map
 *   "Bangalore city map, …".
 *
 * With flood points (10.6), it names the flood-point source, the 100 m threshold and the traced
 * maps with their years, says how the distance is measured, and notes the old-map uncertainty
 * (data-honesty rule 2), e.g.:
 *
 *   The share is the proportion of flood-prone points in "BBMP flood-prone locations" that lie
 *   within 100 m of a lake traced from the 1914 map "Bangalore city map, …", measured to the
 *   nearest lake edge, with points inside a lake counted as 0 m. Old maps can be out of place by
 *   tens of metres, so points about 100 m from a lake could fall on either side of the line.
 *
 * Throws a RangeError when `floodPoints` is greater than 0 and `floodPointSource` is missing.
 */
export function methodSentence(input: MethodInput): string {
  const { lakesTraced, floodPoints, overlays, floodPointSource } = input
  const maps = describeMaps(overlays)
  const t = HEADLINE_THRESHOLD_M

  if (floodPoints === 0) {
    return (
      `No flood-point data has been added yet, so the share of flood-prone points within ${t} m of a ` +
      `traced lake has not been computed. ${tracedSentence(lakesTraced, maps)}`
    )
  }

  if (floodPointSource === undefined) {
    throw new RangeError('methodSentence: flood points were given without a floodPointSource to name')
  }
  const main =
    `The share is the proportion of flood-prone points in "${floodPointSource.title}" that lie within ` +
    `${t} m of a lake traced from ${maps ?? 'an old map'}, measured to the nearest lake edge, with points ` +
    'inside a lake counted as 0 m.'
  const caveat =
    lakesTraced === 0
      ? 'No lakes have been traced yet, so no point is counted.'
      : `Old maps can be out of place by tens of metres, so points about ${t} m from a lake could fall on ` +
        'either side of the line.'
  return `${main} ${caveat}`
}

/**
 * The `sources` list for `stats.json`: title, source URL, license and year of every layer the
 * build used (12.7), in a fixed order so builds stay reproducible (11.5):
 *
 * 1. Each Available_Overlay, sorted by year then id, with the overlay's own year. Its lakes and
 *    coverage were traced from it, so it is credited even when its lake file was empty.
 * 2. The traced lakes and coverage (`tracedData`, from `tracedDataSource`), when given.
 * 3. The flood-point source, only when `floodPoints` is non-empty. Year: `floodPointSource.year`
 *    when set, otherwise the newest `sourceYear` among the flood points.
 * 4. The drain source, only when `drains` is non-empty. Year: `drainSource.year`, which drains
 *    cannot supply because they carry no year.
 *
 * A declared source that contributed no features is not a layer of the build and is left out.
 * The basemap and the rain forecast are not built by the pipeline and are credited in
 * `docs/ATTRIBUTION.md` and the app instead.
 *
 * Throws a RangeError under the same conditions as `computeStats` for the two sources.
 */
export function statsSources(
  input: Pick<StatsInput, 'overlays' | 'floodPoints' | 'drains' | 'floodPointSource' | 'drainSource' | 'tracedData'>,
): StatsSource[] {
  const { overlays, floodPoints, drains, floodPointSource, drainSource, tracedData } = input
  const sources: StatsSource[] = sortOverlays(overlays).map((o) => credit(o, o.year))

  if (tracedData !== undefined) sources.push(credit(tracedData, tracedData.year))

  if (floodPoints.length > 0) {
    if (floodPointSource === undefined) {
      throw new RangeError('statsSources: flood points were given without a floodPointSource to credit')
    }
    // A loop instead of Math.max(...years), which can overflow the stack on a very long list.
    const newest = floodPoints.reduce((y, p) => (p.sourceYear > y ? p.sourceYear : y), floodPoints[0].sourceYear)
    sources.push(credit(floodPointSource, floodPointSource.year ?? newest))
  }

  if (drains.length > 0) {
    if (drainSource === undefined) {
      throw new RangeError('statsSources: drains were given without a drainSource to credit')
    }
    if (drainSource.year === undefined) {
      throw new RangeError(
        `statsSources: drainSource "${drainSource.title}" contributed drains but has no "year" to credit; ` +
          'add "year" to the drainSource entry in the city config',
      )
    }
    sources.push(credit(drainSource, drainSource.year))
  }

  return sources
}

/** Repo-relative path of the file that names the traced-data licence (ghost-map 9.5). */
export const TRACED_DATA_LICENSE_PATH = 'data/LICENSE'

/** The heading `data/LICENSE` must start with: the Creative Commons Attribution 4.0 text. */
export const CC_BY_4_HEADING = 'Attribution 4.0 International'

/** Title of the traced-data entry in `stats.json` `sources`. */
export const TRACED_DATA_TITLE = 'Traced lakes and coverage'

/** Short licence name written for the traced data. */
export const TRACED_DATA_LICENSE = 'CC BY 4.0'

/**
 * What `tracedDataSource` returns: the credit, or a Validation_Error without its `cityId` (the
 * pipeline adds it with `error({ cityId, ...issue })`). `value` is null with no issue when there
 * are no traced lakes, because then there is no year to credit and nothing traced to credit.
 */
export type TracedDataResult =
  | { value: StatsSource; issue: null }
  | { value: null; issue: Omit<Issue, 'severity' | 'cityId'> | null }

/**
 * The `stats.json` `sources` entry for the hand-traced lakes and coverage (ghost-map 9.5, 9.6).
 *
 * The licence is recognised only by the first non-empty line of `data/LICENSE` being the
 * `Attribution 4.0 International` heading of the CC BY 4.0 text. When `licenseText` is null (the
 * file is missing) or the heading differs, the result is an issue naming `data/LICENSE`, and no
 * entry. There is no fallback licence: the pipeline never guesses one or claims MIT
 * (data-honesty rule 3).
 *
 * The entry is `{ title: "Traced lakes and coverage", source: <repoFileUrl>/data/LICENSE,
 * license: "CC BY 4.0", year }`, with `year` the earliest `sourceYear` among `lakes`.
 * `repoFileUrl` is the repository's blob URL on `main` with no trailing slash, e.g.
 * `https://github.com/souparno-nag/ghost-lakes/blob/main`; a trailing slash is tolerated.
 */
export function tracedDataSource(
  licenseText: string | null,
  lakes: readonly Pick<CleanLake, 'sourceYear'>[],
  repoFileUrl: string,
): TracedDataResult {
  const file = TRACED_DATA_LICENSE_PATH
  if (licenseText === null) {
    return {
      value: null,
      issue: {
        file,
        rule: '9.6',
        message: `the traced-data licence file ${file} is missing; add it so the traced lakes and coverage can be credited`,
      },
    }
  }

  const heading = licenseText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0)
  if (heading !== CC_BY_4_HEADING) {
    return {
      value: null,
      issue: {
        file,
        rule: '9.6',
        message:
          `the licence in ${file} is not recognised: expected its first line to be "${CC_BY_4_HEADING}" ` +
          '(the CC BY 4.0 licence text); no licence is assumed',
      },
    }
  }

  if (lakes.length === 0) return { value: null, issue: null }
  const earliest = lakes.reduce((y, l) => (l.sourceYear < y ? l.sourceYear : y), lakes[0].sourceYear)
  return {
    value: {
      title: TRACED_DATA_TITLE,
      source: `${repoFileUrl.replace(/\/+$/, '')}/${file}`,
      license: TRACED_DATA_LICENSE,
      year: earliest,
    },
    issue: null,
  }
}

/** True when the point's unrounded Lake_Distance is at most the threshold. No lakes: false. */
function isWithinThreshold(point: StatsFloodPoint, lakes: readonly DistanceLake[]): boolean {
  const [lng, lat] = point.geometry.coordinates
  const distanceM = lakeDistanceM([lng, lat], lakes)
  return distanceM !== null && distanceM <= HEADLINE_THRESHOLD_M
}

/** One `sources` entry, with keys in the order they are written. */
function credit(layer: Pick<SourceSpec, 'title' | 'source' | 'license'>, year: number): StatsSource {
  return { title: layer.title, source: layer.source, license: layer.license, year }
}

/**
 * The traced maps as an English list, by year then id: `the 1914 map "A"`,
 * `the 1914 map "A" and the 1955 map "B"`, `the 1914 map "A", the 1930 map "B" and …`.
 * Null when there are none.
 */
function describeMaps(overlays: readonly Pick<OldMapOverlay, 'id' | 'title' | 'year'>[]): string | null {
  const names = sortOverlays(overlays).map((o) => `the ${o.year} map "${o.title}"`)
  if (names.length === 0) return null
  if (names.length === 1) return names[0]
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** How many lakes were traced, and from which maps, as one sentence. */
function tracedSentence(lakesTraced: number, maps: string | null): string {
  if (lakesTraced === 0) {
    return maps === null ? 'No old maps have been traced yet.' : `No lakes have been traced from ${maps} yet.`
  }
  const count = lakesTraced === 1 ? '1 lake has' : `${lakesTraced} lakes have`
  return maps === null ? `So far ${count} been traced.` : `So far ${count} been traced from ${maps}.`
}

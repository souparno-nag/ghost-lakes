// Result card model (ghost-map Requirements 5.1–5.9, 11.2, 11.3): one place evaluation -> the
// plain strings the Result_Card renders. Pure: no IO, no map code, no DOM.
//
// The verdict label and the rounded "about N m" text come only from `src/lib/verdict.ts`; this
// module adds the lake facts in fixed, plain vocabularies. It states no reason a lake is gone
// and carries no playful wording (that belongs to the system states).
import type { OldMapOverlay, OverlayResult } from '../../cities/types.ts'
import type { CityLake } from '../../lib/data.ts'
import type { PlaceEvaluation } from '../../lib/evaluate.ts'
/** Shown when a traced lake has no legible printed name (Requirement 5.3). */
export const UNNAMED_LAKE = 'an unnamed tank'
/** Shown when a lake's `sourceMap` matches no City_Config `oldMaps` entry. */
export const UNKNOWN_SOURCE_MAP_TITLE = 'an old map'
/** Plain words for each traced-lake confidence (Requirement 5.5). */
export const CONFIDENCE_TEXT: Record<CityLake['confidence'], string> = {
  high: 'clearly drawn',
  medium: 'partly visible',
  low: 'faint or cut off at the map edge',
}
/** The only two present-day phrases the card may show (Requirements 5.6, 5.9). */
export const TODAY_TEXT = {
  stillALake: 'Still a lake today',
  gone: "No longer a lake on today's map",
} as const
/** Facts about the nearest traced lake, all as display text. */
export interface ResultCardLake {
  /** The printed name, or "an unnamed tank". */
  name: string
  /** Title of the old map the lake was traced from, or "an old map" when it is unknown. */
  sourceMapTitle: string
  /** Source line with the year appended only when the title does not already contain it. */
  sourceMapText: string
  /** The lake's `sourceYear`. */
  sourceYear: number
  /** "clearly drawn" | "partly visible" | "faint or cut off at the map edge". */
  confidenceText: string
  /** "Still a lake today" | "No longer a lake on today's map". */
  todayText: string
}
export interface ResultCardModel {
  /** The verdict label from `verdictFor`, the card's most prominent text. */
  label: string
  /** Approximate distance detail, or the old map margin-of-error detail when it is larger. */
  detailText: string | null
  /** The old map alignment uncertainty shown directly below the detail. */
  alignmentNote: string | null
  /** The nearest traced lake, or null when the city has no traced lakes at all. */
  lake: ResultCardLake | null
}

/** Short map-only companion to the full card text. The card remains the accessible explanation. */
export function mapDistanceLabel(
  card: ResultCardModel | null,
  distanceText: string | null,
): string | null {
  if (!card?.lake || !card.detailText) return null
  const shortDetail =
    distanceText && card.detailText.startsWith(distanceText) ? distanceText : 'within margin'
  return `${card.lake.name} · ${shortDetail}`
}
export function sourceMapText(title: string, year: number): string {
  return title.includes(String(year)) ? title : `${title} (${year})`
}

/** Exact map-alignment qualification shown on every card backed by an aligned old map. */
export function alignmentNote(year: number, alignmentRmsM: number): string {
  return `The ${year} map may be off by about ${alignmentRmsM} m, so treat this as approximate.`
}
/**
 * Builds the serious detail below the verdict. When map alignment uncertainty exceeds the measured
 * distance, naming that uncertainty is more honest than showing a more precise rounded distance.
 */
export function verdictDetail(
  distanceM: number | null,
  roundedDistance: string | null,
  lakeName: string,
  alignmentRmsM: number | null,
): string | null {
  if (distanceM !== null && alignmentRmsM !== null && distanceM < alignmentRmsM) {
    return `within the old map's margin of error of ${lakeName}`
  }
  return roundedDistance ? `${roundedDistance} from the edge of the nearest traced lake` : null
}
/**
 * Build the card model for one evaluated place, or null for the `not-traced` kind (the card
 * slot shows the not-traced-yet state instead, Requirement 5.7).
 */
export function formatResultCard(
  evaluation: PlaceEvaluation<CityLake>,
  oldMaps: readonly OldMapOverlay[],
  overlays: readonly OverlayResult[] = [],
): ResultCardModel | null {
  const { verdict, nearest, distanceM } = evaluation
  if (verdict.kind === 'not-traced') return null
  const lake = nearest?.lake
  const lakeName = lake?.name ?? UNNAMED_LAKE
  const overlay = lake ? overlays.find((item) => item.id === lake.sourceMap) : undefined
  const alignmentRmsM = overlay?.alignmentRmsM ?? null
  const sourceTitle = lake
    ? (oldMaps.find((map) => map.id === lake.sourceMap)?.title ?? UNKNOWN_SOURCE_MAP_TITLE)
    : UNKNOWN_SOURCE_MAP_TITLE
  return {
    label: verdict.label,
    detailText: lake ? verdictDetail(distanceM, verdict.distanceText, lakeName, alignmentRmsM) : null,
    alignmentNote:
      lake && alignmentRmsM !== null ? alignmentNote(lake.sourceYear, alignmentRmsM) : null,
    lake: lake
      ? {
          name: lakeName,
          sourceMapTitle: sourceTitle,
          sourceMapText: sourceMapText(sourceTitle, lake.sourceYear),
          sourceYear: lake.sourceYear,
          confidenceText: CONFIDENCE_TEXT[lake.confidence],
          todayText: lake.existsToday ? TODAY_TEXT.stillALake : TODAY_TEXT.gone,
        }
      : null,
  }
}

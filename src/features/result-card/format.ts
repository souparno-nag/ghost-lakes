// Result card model (ghost-map Requirements 5.1–5.9, 11.2, 11.3): one place evaluation -> the
// plain strings the Result_Card renders. Pure: no IO, no map code, no DOM.
//
// The verdict label and the rounded "about N m" text come only from `src/lib/verdict.ts`; this
// module adds the lake facts in fixed, plain vocabularies. It states no reason a lake is gone
// and carries no playful wording (that belongs to the system states).

import type { OldMapOverlay } from '../../cities/types.ts'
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
  /** "about N m" for `near` and `not-near`; null for `on` (and for `not-near` with no lakes). */
  distanceText: string | null
  /** The nearest traced lake, or null when the city has no traced lakes at all. */
  lake: ResultCardLake | null
}

/**
 * Build the card model for one evaluated place, or null for the `not-traced` kind (the card
 * slot shows the not-traced-yet state instead, Requirement 5.7).
 */
export function formatResultCard(
  evaluation: PlaceEvaluation<CityLake>,
  oldMaps: readonly OldMapOverlay[],
): ResultCardModel | null {
  const { verdict, nearest } = evaluation
  if (verdict.kind === 'not-traced') return null

  const lake = nearest?.lake
  return {
    label: verdict.label,
    // `verdictFor` already gives null for `on`; enforce it here too so the card never shows a
    // distance for a place on a lake bed (Requirement 5.2).
    distanceText: verdict.kind === 'on' ? null : verdict.distanceText,
    lake: lake
      ? {
          name: lake.name ?? UNNAMED_LAKE,
          sourceMapTitle: oldMaps.find((m) => m.id === lake.sourceMap)?.title ?? UNKNOWN_SOURCE_MAP_TITLE,
          sourceYear: lake.sourceYear,
          confidenceText: CONFIDENCE_TEXT[lake.confidence],
          todayText: lake.existsToday ? TODAY_TEXT.stillALake : TODAY_TEXT.gone,
        }
      : null,
  }
}

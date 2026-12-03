// The Proof_Panel model (ghost-map Requirement 8). Pure: no IO, no DOM.
//
// Every number comes from `stats.json` and `overlays.json` as the pipeline wrote them; nothing
// is typed in by hand (data-honesty rule 5). The headline is built only while
// `headlineAvailable` is true. The alignment error is phrased as approximate uncertainty in the
// old map's placement, never as a judgement about any place (Requirement 8.5). Plain wording
// only (data-honesty rule 7).

import type { CityStats, OldMapOverlay, OverlayResult } from '../../cities/types.ts'

export interface AlignmentLine {
  overlayId: string
  /** "{year} · {title}" from the matching City_Config `oldMaps` entry. */
  mapLabel: string
  /** e.g. "about 66 m". */
  errorText: string
}

export interface ProofModel {
  method: string
  lakesTracedText: string
  /** Null while `headlineAvailable` is false (Requirement 8.4). */
  headline: string | null
  alignment: AlignmentLine[]
  alignmentNote: string
}

/** "about N m" for an alignment RMS in metres, rounded to the nearest metre. */
export function alignmentErrorText(rmsM: number): string {
  return `about ${Math.round(rmsM)} m`
}

/**
 * The headline statistic, or null when it is not available. The percentage is
 * `shareWithin100m` (0..1) as a whole number; the counts are shown alongside it.
 */
export function headlineText(stats: CityStats): string | null {
  if (!stats.headlineAvailable || stats.shareWithin100m === null) return null
  const pct = Math.round(stats.shareWithin100m * 100)
  return `${stats.floodPointsWithin100m} of ${stats.floodPoints} recorded flood-prone points (${pct}%) lie within 100 m of a traced former lake.`
}

export function proofModel(stats: CityStats, overlays: OverlayResult[], oldMaps: OldMapOverlay[]): ProofModel {
  const alignment: AlignmentLine[] = []
  for (const overlay of overlays) {
    if (!overlay.available || overlay.alignmentRmsM === null) continue
    const source = oldMaps.find((m) => m.id === overlay.id)
    if (!source) continue
    alignment.push({
      overlayId: overlay.id,
      mapLabel: `${source.year} · ${source.title}`,
      errorText: alignmentErrorText(overlay.alignmentRmsM),
    })
  }
  return {
    method: stats.method,
    lakesTracedText: `${stats.lakesTraced} ${stats.lakesTraced === 1 ? 'lake' : 'lakes'} traced`,
    headline: headlineText(stats),
    alignment,
    alignmentNote:
      'Old maps do not line up exactly with today’s streets. This is the approximate placement error of each old map, so traced lake edges may be off by about this much.',
  }
}

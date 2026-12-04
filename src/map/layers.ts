// Lake halos (ghost-map Requirement 6). Pure: geometry in, GeoJSON and layer specs out. No map,
// no DOM, no network.
//
// Each lake is drawn as three stacked, translucent cyan-teal fills, never as a hard outline
// (data-honesty rule 2):
//   - `bed`: the traced lake polygon itself (brightest, on top);
//   - `uncertainty`: the lake buffered outward by the `alignmentRmsM` of the overlay it was traced
//     from (Requirement 6.2);
//   - `near`: the lake buffered outward to NEAR_THRESHOLD_M, the verdict's "near" line (6.3).
// The bands are full buffers, not rings, so the overlapping fills fade outward: the bed is covered
// three times, the uncertainty band twice, the near band once. That fade is the feathered edge.
//
// The bands are buffer polygons in [lng, lat] (EPSG:4326), built with `turf.buffer` in metres, so
// MapLibre reprojects them every frame and their ground width is right at every zoom and latitude
// (Requirement 6.5). A screen-pixel `line-width`/`line-blur` would not be.
//
// Computed once when `CityData` loads (about 20 ms for Bengaluru's 11 lakes).
import { buffer } from '@turf/turf'
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import type { OverlayResult } from '../cities/types.ts'
import type { CityLake } from '../lib/data.ts'
import type { PlaceEvaluation } from '../lib/evaluate.ts'
import { NEAR_THRESHOLD_M } from '../lib/verdict.ts'
import type { LayerSpecification } from './style.ts'

export type HaloBandId = 'bed' | 'uncertainty' | 'near'

/** Properties on every halo feature. `lakeId` is the lake's `id`, used for emphasis (6.4). */
export interface HaloProps {
  lakeId: string
  band: HaloBandId
}

export type HaloFeature = Feature<Polygon | MultiPolygon, HaloProps>
export type HaloCollection = FeatureCollection<Polygon | MultiPolygon, HaloProps>

export interface HaloBands {
  bed: HaloCollection
  uncertainty: HaloCollection
  near: HaloCollection
}

function collection(features: HaloFeature[]): HaloCollection {
  return { type: 'FeatureCollection', features }
}

function bufferedFeature(lake: CityLake, metres: number, band: HaloBandId): HaloFeature | null {
  const out = buffer(lake.geometry, metres, { units: 'meters' })
  if (!out) return null
  return { type: 'Feature', properties: { lakeId: lake.id, band }, geometry: out.geometry }
}

/** The alignment error of the overlay a lake was traced from, or null when unknown. */
function alignmentFor(lake: CityLake, overlays: readonly OverlayResult[]): number | null {
  const overlay = overlays.find((o) => o.id === lake.sourceMap)
  const rms = overlay?.alignmentRmsM
  return typeof rms === 'number' && Number.isFinite(rms) && rms > 0 ? rms : null
}

/**
 * Builds the three halo bands for every lake. A lake whose `sourceMap` matches no overlay, or
 * whose overlay has no `alignmentRmsM`, gets no uncertainty band (its error is unknown, so no
 * width would be honest); its bed and 100 m near band are still drawn.
 */
export function haloBands(lakes: readonly CityLake[], overlays: readonly OverlayResult[]): HaloBands {
  const bed: HaloFeature[] = []
  const uncertainty: HaloFeature[] = []
  const near: HaloFeature[] = []

  for (const lake of lakes) {
    bed.push({
      type: 'Feature',
      properties: { lakeId: lake.id, band: 'bed' },
      geometry: lake.geometry,
    })

    const rms = alignmentFor(lake, overlays)
    if (rms !== null) {
      const f = bufferedFeature(lake, rms, 'uncertainty')
      if (f) uncertainty.push(f)
    }

    const n = bufferedFeature(lake, NEAR_THRESHOLD_M, 'near')
    if (n) near.push(n)
  }

  return { bed: collection(bed), uncertainty: collection(uncertainty), near: collection(near) }
}

// ---- Layer specs -------------------------------------------------------------------------------

export type FillLayerSpecification = Extract<LayerSpecification, { type: 'fill' }>
export type FillOpacity = NonNullable<NonNullable<FillLayerSpecification['paint']>['fill-opacity']>

/** GeoJSON source id for each band. */
export const HALO_SOURCE_IDS: Readonly<Record<HaloBandId, string>> = {
  near: 'ghost-halo-near',
  uncertainty: 'ghost-halo-uncertainty',
  bed: 'ghost-halo-bed',
}

/** Spectral cyan-teal palette for the halos (`.kiro/steering/design.md`, "Ghost lakes"). */
export const HALO_COLOURS: Readonly<Record<HaloBandId, string>> = {
  near: '#2dd4bf',
  uncertainty: '#5eead4',
  bed: '#a5f3fc',
}

/** Resting and emphasised fill opacity per band. Stacked, these give the soft outward fade. */
export const HALO_OPACITY: Readonly<Record<HaloBandId, { rest: number; emphasis: number; surge: number }>> = {
  near: { rest: 0.12, emphasis: 0.2, surge: 0.3 },
  uncertainty: { rest: 0.2, emphasis: 0.32, surge: 0.48 },
  bed: { rest: 0.38, emphasis: 0.62, surge: 0.82 },
}

/** Brighter all-lake pulse used only when a selected place has a heavy-rain forecast. */
export const HALO_RAIN_OPACITY: Readonly<Record<HaloBandId, { low: number; high: number }>> = {
  near: { low: 0.2, high: 0.28 },
  uncertainty: { low: 0.32, high: 0.44 },
  bed: { low: 0.56, high: 0.72 },
}

export function haloRainOpacity(band: HaloBandId, bright: boolean): FillOpacity {
  const rain = HALO_RAIN_OPACITY[band]
  return bright ? rain.high : rain.low
}

/** Bottom to top: the faintest, widest band first so the bed sits brightest on top. */
export const HALO_BAND_ORDER: readonly HaloBandId[] = ['near', 'uncertainty', 'bed']

/**
 * Fill opacity for one band: the emphasised value for the lake with `emphasisLakeId`, the resting
 * value otherwise. Keyed on the `lakeId` property, so emphasis never rebuilds geometry.
 */
export function haloOpacity(band: HaloBandId, emphasisLakeId: string | null): FillOpacity {
  const { rest, emphasis } = HALO_OPACITY[band]
  if (emphasisLakeId === null) return rest
  return ['case', ['==', ['get', 'lakeId'], emphasisLakeId], emphasis, rest]
}

/** A short brighter state for an on-bed verdict reveal; geometry and lake choice stay unchanged. */
export function haloSurgeOpacity(band: HaloBandId, lakeId: string): FillOpacity {
  const { rest, surge } = HALO_OPACITY[band]
  return ['case', ['==', ['get', 'lakeId'], lakeId], surge, rest]
}

/** One all-lake pulse at the historical endpoint. */
export function haloShimmerOpacity(band: HaloBandId): FillOpacity {
  return HALO_OPACITY[band].emphasis
}

/**
 * The three fill layers, bottom to top. No line layer: lake edges are never hard lines. Fill
 * antialiasing is off so no crisp 1 px edge appears where a band ends.
 */
export function haloLayerSpecs(emphasisLakeId: string | null = null): FillLayerSpecification[] {
  return HALO_BAND_ORDER.map((band) => ({
    id: haloLayerId(band),
    type: 'fill',
    source: HALO_SOURCE_IDS[band],
    paint: {
      'fill-color': HALO_COLOURS[band],
      'fill-opacity': haloOpacity(band, emphasisLakeId),
      'fill-antialias': false,
    },
  }))
}

/** The fill layer id for one band. */
export function haloLayerId(band: HaloBandId): string {
  return `ghost-halo-${band}-fill`
}

/**
 * Pure: the lake whose halo is emphasised for a Selected_Place (Requirement 6.4), or `null`.
 * Only a Nearest_Lake within the `on` or `near` range is emphasised; `not-near` and
 * `not-traced` places emphasise nothing. The result card names the same lake in text (12.4).
 */
export function emphasisLakeIdFor(
  evaluation: Pick<PlaceEvaluation, 'verdict' | 'nearest'> | null,
): string | null {
  if (!evaluation?.nearest) return null
  const kind = evaluation.verdict.kind
  return kind === 'on' || kind === 'near' ? evaluation.nearest.lake.id : null
}

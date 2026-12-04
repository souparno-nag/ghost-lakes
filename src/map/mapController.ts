// Map_View logic with no React and no MapLibre import (ghost-map Requirements 1.1, 1.4–1.6,
// 14.1, 14.3). `MapView.tsx` is a thin effect wrapper around `createMapController`, and the
// real MapLibre map sits behind the small `MapLike` interface (see `maplibreAdapter.ts`), so
// tests drive the camera, marker and click rules with a plain mock object: no WebGL, no DOM.
//
// Later tasks extend this module rather than the component: the old-map image source
// (task 9.3) and the lake halo layers (task 10.3, Requirements 6.1, 6.4) add methods to
// `MapLike` and the controller.
// All positions are [lng, lat] (GeoJSON order).
import { bbox } from '@turf/turf'
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import type { CityConfig, OverlayResult } from '../cities/types.ts'
import type { CityCoverage } from '../lib/data.ts'
import type { LngLat } from '../lib/geo.ts'
import {
  HALO_BAND_ORDER,
  HALO_SOURCE_IDS,
  haloLayerId,
  haloLayerSpecs,
  haloOpacity,
  haloRainOpacity,
  haloShimmerOpacity,
  haloSurgeOpacity,
  type FillLayerSpecification,
  type FillOpacity,
  type HaloBands,
  type HaloCollection,
} from './layers.ts'
import { darkStyleTransform } from './style.ts'
import type { SelectionEffect } from './selectionEffect.ts'

/** OpenFreeMap "liberty" vector style: free, CORS-enabled, no API key (Requirements 1.1, 1.2). */
export const LIBERTY_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'

/** Zoom the camera moves to for a searched or preset place: street level, lakes and halos legible. */
export const PLACE_ZOOM = 15

export type PlaceOrigin = 'search' | 'preset' | 'map'

/** The position the app is answering for, and how it was chosen. */
export interface SelectedPlace {
  lngLat: LngLat
  origin: PlaceOrigin
}

/** Options the map is created with. `transformStyle` applies the dark restyle (Requirement 1.1). */
export interface MapCreateOptions {
  container: HTMLElement
  style: string
  transformStyle: typeof darkStyleTransform
  center: LngLat
  zoom: number
}

/** What a map click reports: the clicked position and whether it landed on the map canvas. */
export interface MapClickInfo {
  lngLat: LngLat
  /** False when the click hit a control or anything else over the map, not the canvas itself. */
  onCanvas: boolean
}

export interface CameraTarget {
  center: LngLat
  zoom: number
  padding?: MapPadding
}

/** Coverage extent as southwest and northeast [lng, lat] corners. */
export type CoverageBounds = readonly [LngLat, LngLat]
export interface MapPadding {
  top: number
  right: number
  bottom: number
  left: number
}
/** Padding around the traced coverage when it becomes available. */
export const COVERAGE_FIT_PADDING_PX = 40
/** Base map padding plus room for either desktop rail or mobile bottom sheet. */
export function coverageFitPadding(
  bottomSheetHeight: number,
  desktopLeftPadding = 0,
): number | MapPadding {
  if (bottomSheetHeight <= 0 && desktopLeftPadding <= 0) return COVERAGE_FIT_PADDING_PX
  return {
    top: COVERAGE_FIT_PADDING_PX,
    right: COVERAGE_FIT_PADDING_PX,
    bottom: COVERAGE_FIT_PADDING_PX + Math.max(0, bottomSheetHeight),
    left: desktopLeftPadding > 0 ? desktopLeftPadding : COVERAGE_FIT_PADDING_PX,
  }
}

/** The slice of a MapLibre map the controller uses. Implemented by `adaptMaplibreMap`. */
export interface MapLike {
  /** Subscribes to clicks; returns an unsubscribe function. */
  onClick(handler: (click: MapClickInfo) => void): () => void
  /** True while the camera is animating or the user is dragging, panning, zooming or rotating. */
  isMoving(): boolean
  /** Animated camera move. */
  flyTo(target: CameraTarget): void
  /** Instant camera move, used when reduced motion is preferred. */
  jumpTo(target: CameraTarget): void
  /** Fits all traced coverage in view after the coverage data loads. */
  fitBounds(bounds: CoverageBounds, padding: number | MapPadding): void
  /** Shows the Selected_Place marker at `lngLat`, or removes it when `null`. */
  setMarker(lngLat: LngLat | null): void
  /**
   * Shows the old-map image (`null` hides it) by fading its `raster-opacity` over `fadeMs`.
   * The image layer goes beneath the first existing layer in `image.beneathLayerIds`, so the
   * Lake_Layer halos stay above it. Hiding fades to 0 and then hides the layer.
   */
  setOldMapImage(image: OldMapImage | null, fadeMs: number): void
  /**
   * Shows the lake halos: one GeoJSON source per band and the fill layers on top, bottom to top.
   * A second call replaces the source data and keeps the layers. Applied once the style loads.
   */
  setHalos(sources: readonly HaloSource[], layers: readonly FillLayerSpecification[]): void
  /** Sets one halo layer's `fill-opacity`, transitioning over `transitionMs` (0 = instant). */
  setHaloOpacity(layerId: string, opacity: FillOpacity, transitionMs: number): void
  /** Sets or clears the cancellable sonar ripple, dotted line and existing display label. */
  setSelectionEffect(effect: SelectionEffect | null, reducedMotion: boolean): void
  remove(): void
}

/** One halo band's GeoJSON source. */
export interface HaloSource {
  id: string
  data: HaloCollection
}

/** An old-map image pinned to its four corners, as the MapLibre `image` source needs it. */
export interface OldMapImage {
  /** Overlay id; a change of id replaces the image source. */
  id: string
  url: string
  /** [TL, TR, BR, BL], each [lng, lat]. */
  coordinates: readonly [LngLat, LngLat, LngLat, LngLat]
  opacity: number
  /** Layer ids the image must sit beneath (the halo layers), first existing one wins. */
  beneathLayerIds: readonly string[]
}

/** Opacity of a shown old map: high enough to read, low enough to see the halos and streets. */
export const OLD_MAP_OPACITY = 0.85

/** Fade between the today view and an old map; 0 when reduced motion is preferred. */
export const OLD_MAP_FADE_MS = 600

/** Halo layer ids (bottom to top), which the old-map image must stay beneath (Req 7.3). */
export const HALO_LAYER_IDS: readonly string[] = haloLayerSpecs().map((layer) => layer.id)

/** Transition when the emphasised lake changes; 0 when reduced motion is preferred (12.3). */
export const HALO_EMPHASIS_MS = 300
/** Hold the brighter on-bed reveal before returning to the steady emphasis. */
export const HALO_SURGE_HOLD_MS = 600
/** Fast rise and gentle settle around the surge hold. */
export const HALO_SURGE_RISE_MS = 140
export const HALO_SURGE_SETTLE_MS = 260
/** One quick all-lake pulse when the scrubber reaches its historical endpoint. */
export const HALO_SHIMMER_HOLD_MS = 360
/** Slow opacity transition for the heavy-rain awareness effect. */
export const HALO_RAIN_RIPPLE_MS = 1_400

/** Pure: the three band sources, bottom to top, keyed by `HALO_SOURCE_IDS`. */
export function haloSources(bands: HaloBands): HaloSource[] {
  return HALO_BAND_ORDER.map((band) => ({ id: HALO_SOURCE_IDS[band], data: bands[band] }))
}

/**
 * Pure: the public URL of an overlay image. `image` is relative to `public/` (it already starts
 * with the city `dataPath`, e.g. "data/bangalore/oldmap-blr-1914.jpg"); `baseUrl` is Vite's
 * `BASE_URL` (ends in `/`).
 */
export function overlayImageUrl(baseUrl: string, image: string): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  return `${base}${image.replace(/^\/+/, '')}`
}

/**
 * Pure: the image to show for a Time_Slider step's overlay, or `null` for the today step or an
 * overlay with no image or corners.
 */
export function oldMapImageFor(
  overlay: OverlayResult | null,
  baseUrl: string,
  opacity = OLD_MAP_OPACITY,
): OldMapImage | null {
  if (!overlay || !overlay.available || !overlay.image || !overlay.coordinates) return null
  const [tl, tr, br, bl] = overlay.coordinates
  return {
    id: overlay.id,
    url: overlayImageUrl(baseUrl, overlay.image),
    coordinates: [
      [tl[0], tl[1]],
      [tr[0], tr[1]],
      [br[0], br[1]],
      [bl[0], bl[1]],
    ],
    opacity: Math.max(0, Math.min(OLD_MAP_OPACITY, opacity)),
    beneathLayerIds: HALO_LAYER_IDS,
  }
}

export type MapFactory = (options: MapCreateOptions) => MapLike

/** MapLibre uses its compact attribution control only on screens narrower than 600 px. */
export function compactAttributionForWidth(viewportWidth: number): boolean {
  return viewportWidth < 600
}

/** Pure: the creation options for a city (Requirements 1.1, 1.4). */
export function mapCreateOptions(container: HTMLElement, config: CityConfig): MapCreateOptions {
  return {
    container,
    style: LIBERTY_STYLE_URL,
    transformStyle: darkStyleTransform,
    center: [config.center[0], config.center[1]],
    zoom: config.zoom,
  }
}

/** Pure: bounds containing every traced coverage polygon, or null when none are available. */
export function coverageBounds(coverage: readonly CityCoverage[]): CoverageBounds | null {
  if (coverage.length === 0) return null
  const collection: FeatureCollection<Polygon | MultiPolygon> = {
    type: 'FeatureCollection',
    features: coverage.map((item) => ({
      type: 'Feature',
      properties: {},
      geometry: item.geometry,
    })),
  }
  const [west, south, east, north] = bbox(collection)
  if ([west, south, east, north].some((value) => !Number.isFinite(value))) return null
  return [
    [west, south],
    [east, north],
  ]
}

/**
 * Pure: the position a click selects, or `null` when the click must be ignored. Clicks on a
 * control, or that arrive while the map is moving (the tail of a drag, pan or zoom gesture),
 * select nothing. MapLibre already drops a click whose pointer moved past its click tolerance.
 */
export function clickSelection(click: MapClickInfo, mapIsMoving: boolean): LngLat | null {
  if (!click.onCanvas || mapIsMoving) return null
  return [click.lngLat[0], click.lngLat[1]]
}

/** Pure: where the camera goes for a place, or `null` when it must stay put (map clicks, Req 14.3). */
export function cameraTargetFor(place: SelectedPlace, desktopLeftPadding = 0): CameraTarget | null {
  if (place.origin === 'map') return null
  return {
    center: [place.lngLat[0], place.lngLat[1]],
    zoom: PLACE_ZOOM,
    ...(desktopLeftPadding > 0
      ? {
          padding: { top: 0, right: 0, bottom: 0, left: desktopLeftPadding },
        }
      : {}),
  }
}

export interface MapControllerOptions {
  /** Called with the clicked [lng, lat] for every Map_Click that selects a place. */
  onMapClick: (lngLat: LngLat) => void
  /** Read at each camera move and fade, so a change to the OS setting needs no reload. */
  prefersReducedMotion: () => boolean
  /** Site base URL for overlay images (Vite's `BASE_URL`). Defaults to `/`. */
  baseUrl?: string
}

export interface MapController {
  /** Fits the initial map view to all traced coverage polygons and clears an overlaid bottom sheet. */
  fitCoverage(
    coverage: readonly CityCoverage[],
    bottomSheetHeight?: number,
    desktopLeftPadding?: number,
  ): void
  /** Places (or clears) the marker and moves the camera for search and preset selections. */
  showPlace(place: SelectedPlace | null, desktopLeftPadding?: number): void
  /** Sets the old-map image; an explicit opacity follows the continuous slider with no transition. */
  showOldMap(overlay: OverlayResult | null, opacity?: number): void
  /** Draws the lake halo bands (Requirement 6.1); geometry is computed once by `haloBands`. */
  showHalos(bands: HaloBands): void
  /**
   * Brightens the halo of the lake with this id, or rests every halo for `null` (6.4). Only the
   * `fill-opacity` paint changes; the geometry is never rebuilt.
   */
  emphasiseLake(lakeId: string | null): void
  /** Briefly brightens the selected on-bed lake, then restores the current steady emphasis. */
  surgeLake(lakeId: string | null): void
  /** Pulses all lake halos once when active, or restores them when cancelled. */
  shimmerHalos(active: boolean): void
  /** Brightens and gently pulses all halos for a heavy forecast; reduced motion stays static. */
  setRainHaunting(active: boolean): void
  /** Starts or clears the selected-place sonar presentation. */
  showSelectionEffect(effect: SelectionEffect | null): void
  destroy(): void
}

export function createMapController(
  container: HTMLElement,
  config: CityConfig,
  createMap: MapFactory,
  options: MapControllerOptions,
): MapController {
  const map = createMap(mapCreateOptions(container, config))
  let emphasis: string | null = null
  let surgeTimer: ReturnType<typeof setTimeout> | undefined
  let shimmerTimer: ReturnType<typeof setTimeout> | undefined
  let rainTimer: ReturnType<typeof setTimeout> | undefined
  let rainActive = false

  const applyRainPulse = (bright: boolean) => {
    for (const band of HALO_BAND_ORDER) {
      map.setHaloOpacity(haloLayerId(band), haloRainOpacity(band, bright), HALO_RAIN_RIPPLE_MS)
    }
    rainTimer = setTimeout(() => applyRainPulse(!bright), HALO_RAIN_RIPPLE_MS)
  }

  const unsubscribeClick = map.onClick((click) => {
    const lngLat = clickSelection(click, map.isMoving())
    if (lngLat) options.onMapClick(lngLat)
  })

  return {
    fitCoverage(coverage, bottomSheetHeight = 0, desktopLeftPadding = 0) {
      const bounds = coverageBounds(coverage)
      if (bounds) {
        map.fitBounds(bounds, coverageFitPadding(bottomSheetHeight, desktopLeftPadding))
      }
    },
    showPlace(place, desktopLeftPadding = 0) {
      map.setMarker(place ? [place.lngLat[0], place.lngLat[1]] : null)
      if (!place) return
      const target = cameraTargetFor(place, desktopLeftPadding)
      if (!target) return
      if (options.prefersReducedMotion()) map.jumpTo(target)
      else map.flyTo(target)
    },
    showOldMap(overlay, opacity) {
      const fadeMs = opacity !== undefined || options.prefersReducedMotion() ? 0 : OLD_MAP_FADE_MS
      map.setOldMapImage(oldMapImageFor(overlay, options.baseUrl ?? '/', opacity), fadeMs)
    },
    showHalos(bands) {
      map.setHalos(haloSources(bands), haloLayerSpecs(emphasis))
    },
    emphasiseLake(lakeId) {
      if (lakeId === emphasis) return
      emphasis = lakeId
      if (rainActive) return
      const transitionMs = options.prefersReducedMotion() ? 0 : HALO_EMPHASIS_MS
      for (const band of HALO_BAND_ORDER) {
        map.setHaloOpacity(haloLayerId(band), haloOpacity(band, lakeId), transitionMs)
      }
    },
    surgeLake(lakeId) {
      clearTimeout(surgeTimer)
      surgeTimer = undefined
      if (rainActive) return
      const reduced = options.prefersReducedMotion()
      if (!lakeId || reduced) {
        for (const band of HALO_BAND_ORDER) {
          map.setHaloOpacity(haloLayerId(band), haloOpacity(band, emphasis), reduced ? 0 : HALO_SURGE_SETTLE_MS)
        }
        return
      }
      for (const band of HALO_BAND_ORDER) {
        map.setHaloOpacity(haloLayerId(band), haloSurgeOpacity(band, lakeId), HALO_SURGE_RISE_MS)
      }
      surgeTimer = setTimeout(() => {
        surgeTimer = undefined
        for (const band of HALO_BAND_ORDER) {
          map.setHaloOpacity(haloLayerId(band), haloOpacity(band, emphasis), HALO_SURGE_SETTLE_MS)
        }
      }, HALO_SURGE_HOLD_MS)
    },
    shimmerHalos(active) {
      clearTimeout(shimmerTimer)
      shimmerTimer = undefined
      if (rainActive) return
      const reduced = options.prefersReducedMotion()
      if (!active || reduced) {
        for (const band of HALO_BAND_ORDER) {
          map.setHaloOpacity(haloLayerId(band), haloOpacity(band, emphasis), reduced ? 0 : HALO_SURGE_SETTLE_MS)
        }
        return
      }
      for (const band of HALO_BAND_ORDER) {
        map.setHaloOpacity(haloLayerId(band), haloShimmerOpacity(band), HALO_SURGE_RISE_MS)
      }
      shimmerTimer = setTimeout(() => {
        shimmerTimer = undefined
        for (const band of HALO_BAND_ORDER) {
          map.setHaloOpacity(haloLayerId(band), haloOpacity(band, emphasis), HALO_SURGE_SETTLE_MS)
        }
      }, HALO_SHIMMER_HOLD_MS)
    },
    setRainHaunting(active) {
      if (active === rainActive) return
      rainActive = active
      clearTimeout(rainTimer)
      rainTimer = undefined
      if (!active) {
        const transitionMs = options.prefersReducedMotion() ? 0 : HALO_EMPHASIS_MS
        for (const band of HALO_BAND_ORDER) {
          map.setHaloOpacity(haloLayerId(band), haloOpacity(band, emphasis), transitionMs)
        }
        return
      }
      if (options.prefersReducedMotion()) {
        for (const band of HALO_BAND_ORDER) {
          map.setHaloOpacity(haloLayerId(band), haloRainOpacity(band, true), 0)
        }
        return
      }
      applyRainPulse(true)
    },
    showSelectionEffect(effect) {
      map.setSelectionEffect(effect, options.prefersReducedMotion())
    },
    destroy() {
      clearTimeout(surgeTimer)
      clearTimeout(shimmerTimer)
      clearTimeout(rainTimer)
      unsubscribeClick()
      map.remove()
    },
  }
}

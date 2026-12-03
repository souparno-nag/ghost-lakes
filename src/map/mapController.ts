// Map_View logic with no React and no MapLibre import (ghost-map Requirements 1.1, 1.4–1.6,
// 14.1, 14.3). `MapView.tsx` is a thin effect wrapper around `createMapController`, and the
// real MapLibre map sits behind the small `MapLike` interface (see `maplibreAdapter.ts`), so
// tests drive the camera, marker and click rules with a plain mock object: no WebGL, no DOM.
//
// Later tasks extend this module rather than the component: the old-map image source
// (task 9.3) and the lake halo layers (task 10.3) add methods to `MapLike` and the controller.
// All positions are [lng, lat] (GeoJSON order).
import type { CityConfig } from '../cities/types.ts'
import type { LngLat } from '../lib/geo.ts'
import { darkStyleTransform } from './style.ts'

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
  /** Shows the Selected_Place marker at `lngLat`, or removes it when `null`. */
  setMarker(lngLat: LngLat | null): void
  remove(): void
}

export type MapFactory = (options: MapCreateOptions) => MapLike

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
export function cameraTargetFor(place: SelectedPlace): CameraTarget | null {
  if (place.origin === 'map') return null
  return { center: [place.lngLat[0], place.lngLat[1]], zoom: PLACE_ZOOM }
}

export interface MapControllerOptions {
  /** Called with the clicked [lng, lat] for every Map_Click that selects a place. */
  onMapClick: (lngLat: LngLat) => void
  /** Read at each camera move, so a change to the OS setting takes effect without a reload. */
  prefersReducedMotion: () => boolean
}

export interface MapController {
  /** Places (or clears) the marker and moves the camera for search and preset selections. */
  showPlace(place: SelectedPlace | null): void
  destroy(): void
}

export function createMapController(
  container: HTMLElement,
  config: CityConfig,
  createMap: MapFactory,
  options: MapControllerOptions,
): MapController {
  const map = createMap(mapCreateOptions(container, config))

  const unsubscribeClick = map.onClick((click) => {
    const lngLat = clickSelection(click, map.isMoving())
    if (lngLat) options.onMapClick(lngLat)
  })

  return {
    showPlace(place) {
      map.setMarker(place ? [place.lngLat[0], place.lngLat[1]] : null)
      if (!place) return
      const target = cameraTargetFor(place)
      if (!target) return
      if (options.prefersReducedMotion()) map.jumpTo(target)
      else map.flyTo(target)
    },
    destroy() {
      unsubscribeClick()
      map.remove()
    },
  }
}

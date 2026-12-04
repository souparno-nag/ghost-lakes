// The real MapLibre GL JS map behind the `MapLike` interface used by `mapController.ts`.
// This is the only module that imports `maplibre-gl`; tests inject a mock `MapFactory` instead.
import * as maplibregl from 'maplibre-gl'
import type { FeatureCollection, LineString, Point } from 'geojson'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { THEME } from '../styles/theme.ts'
import type { LngLat } from '../lib/geo.ts'
import type { FillLayerSpecification, FillOpacity } from './layers.ts'
import type { SelectionEffect } from './selectionEffect.ts'
import { compactAttributionForWidth, OLD_MAP_OPACITY } from './mapController.ts'
import type {
  CoverageBounds,
  HaloSource,
  MapCreateOptions,
  MapFactory,
  MapLike,
  MapPadding,
  OldMapImage,
} from './mapController.ts'

const OLD_MAP_SOURCE_ID = 'ghost-old-map'
const OLD_MAP_LAYER_ID = 'ghost-old-map-raster'
const OLD_MAP_TINT_SOURCE_ID = 'ghost-old-map-tint-source'
const OLD_MAP_TINT_LAYER_ID = 'ghost-old-map-tint'
const SELECTION_SOURCE_ID = 'ghost-selection-effect'
const SELECTION_LINE_LAYER_ID = 'ghost-selection-line'
const SELECTION_ORIGIN_LAYER_ID = 'ghost-selection-origin'
const SONAR_PING_MS = 420
const SONAR_LINE_DELAY_MS = 300
const SONAR_LINE_MS = 680
// MapLibre 6 resolves its worker beside the library module. Vite combines that module into the
// app chunk, so point MapLibre at an emitted worker asset in both development and production.
maplibregl.setWorkerUrl(maplibreWorkerUrl)

function toTuple(lngLat: LngLat): [number, number] {
  return [lngLat[0], lngLat[1]]
}

function interpolatePosition(from: LngLat, to: LngLat, progress: number): LngLat {
  return [from[0] + (to[0] - from[0]) * progress, from[1] + (to[1] - from[1]) * progress]
}

interface SelectionProps {
  kind: 'line' | 'origin'
}

function selectionData(
  effect: SelectionEffect,
  progress: number,
): FeatureCollection<LineString | Point, SelectionProps> {
  const current = interpolatePosition(effect.origin, effect.lakeEdge, progress)
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { kind: 'line' },
        geometry: { type: 'LineString', coordinates: [toTuple(effect.origin), toTuple(current)] },
      },
      {
        type: 'Feature',
        properties: { kind: 'origin' },
        geometry: { type: 'Point', coordinates: toTuple(effect.origin) },
      },
    ],
  }
}

/** Wraps an existing MapLibre map. */
export function adaptMaplibreMap(map: maplibregl.Map): MapLike {
  let marker: maplibregl.Marker | null = null
  // A freshly created map has no style yet; `load` fires once it has.
  let styleReady = Boolean(map.isStyleLoaded())
  let latestOldMap: { image: OldMapImage | null; fadeMs: number } | null = null
  let shownOldMapId: string | null = null
  let hideTimer: ReturnType<typeof setTimeout> | undefined
  let fadeFrame: number | undefined
  let latestHalos: { sources: readonly HaloSource[]; layers: readonly FillLayerSpecification[] } | null = null
  let latestFit: { bounds: CoverageBounds; padding: number | MapPadding } | null = null
  let latestSelection: { effect: SelectionEffect | null; reducedMotion: boolean } | null = null
  let selectionFrame: number | undefined
  let selectionLabelMarker: maplibregl.Marker | null = null
  // Latest opacity per halo layer, replayed after the halos are first added on `load`.
  const haloOpacities = new Map<string, FillOpacity>()

  if (!styleReady) {
    map.once('load', () => {
      styleReady = true
      if (latestHalos) applyHalos(latestHalos.sources, latestHalos.layers)
      if (latestOldMap) applyOldMap(latestOldMap.image, latestOldMap.fadeMs)
      if (latestFit) applyFit(latestFit.bounds, latestFit.padding)
      if (latestSelection) applySelectionEffect(latestSelection.effect, latestSelection.reducedMotion)
    })
  }

  return {
    onClick(handler) {
      const listener = (event: maplibregl.MapMouseEvent) => {
        handler({
          lngLat: [event.lngLat.lng, event.lngLat.lat],
          onCanvas: event.originalEvent.target === map.getCanvas(),
        })
      }
      map.on('click', listener)
      return () => {
        map.off('click', listener)
      }
    },
    isMoving: () => map.isMoving(),
    flyTo: (target) => {
      map.flyTo({ center: toTuple(target.center), zoom: target.zoom })
    },
    jumpTo: (target) => {
      map.jumpTo({ center: toTuple(target.center), zoom: target.zoom })
    },
    fitBounds: (bounds, padding) => {
      latestFit = { bounds, padding }
      if (styleReady) applyFit(bounds, padding)
    },
    setMarker(lngLat) {
      if (!lngLat) {
        marker?.remove()
        marker = null
        return
      }
      if (!marker) marker = new maplibregl.Marker({ color: THEME.marker })
      marker.setLngLat(toTuple(lngLat)).addTo(map)
    },
    setOldMapImage(image, fadeMs) {
      latestOldMap = { image, fadeMs }
      if (styleReady) applyOldMap(image, fadeMs)
    },
    setHalos(sources, layers) {
      latestHalos = { sources, layers }
      if (styleReady) applyHalos(sources, layers)
    },
    setHaloOpacity(layerId, opacity, transitionMs) {
      haloOpacities.set(layerId, opacity)
      if (!styleReady || !map.getLayer(layerId)) return
      map.setPaintProperty(layerId, 'fill-opacity-transition', { duration: transitionMs, delay: 0 })
      map.setPaintProperty(layerId, 'fill-opacity', opacity)
    },
    setSelectionEffect(effect, reducedMotion) {
      latestSelection = { effect, reducedMotion }
      if (styleReady) applySelectionEffect(effect, reducedMotion)
    },
    remove() {
      clearTimeout(hideTimer)
      if (fadeFrame !== undefined) cancelAnimationFrame(fadeFrame)
      if (selectionFrame !== undefined) cancelAnimationFrame(selectionFrame)
      selectionLabelMarker?.remove()
      selectionLabelMarker = null
      marker?.remove()
      marker = null
      map.remove()
    },
  }

  function applyFit(bounds: CoverageBounds, padding: number | MapPadding) {
    const options =
      typeof padding === 'number'
        ? { padding, duration: 0 }
        : {
            padding: padding.top,
            // MapLibre applies the fit offset symmetrically while calculating the camera. A
            // quarter of the covered height shifts the fitted bounds by half that height,
            // centring them in the visible area above the sheet.
            offset: [0, -(padding.bottom - padding.top) / 4] as [number, number],
            duration: 0,
          }
    map.fitBounds([toTuple(bounds[0]), toTuple(bounds[1])], options)
  }

  // Lake halos (Requirements 6.1, 6.4). Added on top of the style; the old-map raster is inserted
  // beneath the first halo layer, so the halos stay above it whichever arrives first.
  function applyHalos(sources: readonly HaloSource[], layers: readonly FillLayerSpecification[]) {
    for (const source of sources) {
      const existing = map.getSource(source.id)
      if (existing && existing.type === 'geojson') {
        ;(existing as maplibregl.GeoJSONSource).setData(source.data)
      } else {
        map.addSource(source.id, { type: 'geojson', data: source.data })
      }
    }
    for (const layer of layers) {
      if (map.getLayer(layer.id)) continue
      map.addLayer(layer)
      const opacity = haloOpacities.get(layer.id)
      if (opacity !== undefined) map.setPaintProperty(layer.id, 'fill-opacity', opacity)
    }
  }

  function applySelectionEffect(effect: SelectionEffect | null, reducedMotion: boolean) {
    if (selectionFrame !== undefined) cancelAnimationFrame(selectionFrame)
    selectionFrame = undefined
    selectionLabelMarker?.remove()
    selectionLabelMarker = null

    if (!effect) {
      if (map.getLayer(SELECTION_LINE_LAYER_ID)) {
        map.setLayoutProperty(SELECTION_LINE_LAYER_ID, 'visibility', 'none')
      }
      if (map.getLayer(SELECTION_ORIGIN_LAYER_ID)) {
        map.setLayoutProperty(SELECTION_ORIGIN_LAYER_ID, 'visibility', 'none')
      }
      return
    }

    const initialData = selectionData(effect, reducedMotion ? 1 : 0)
    const existing = map.getSource(SELECTION_SOURCE_ID)
    if (existing && existing.type === 'geojson') {
      ;(existing as maplibregl.GeoJSONSource).setData(initialData)
    } else {
      map.addSource(SELECTION_SOURCE_ID, { type: 'geojson', data: initialData })
    }
    if (!map.getLayer(SELECTION_LINE_LAYER_ID)) {
      map.addLayer({
        id: SELECTION_LINE_LAYER_ID,
        type: 'line',
        source: SELECTION_SOURCE_ID,
        filter: ['==', ['get', 'kind'], 'line'],
        paint: {
          'line-color': THEME.accent,
          'line-width': 2,
          'line-opacity': 0.9,
          'line-dasharray': [1.2, 1.8],
        },
      })
    }
    if (!map.getLayer(SELECTION_ORIGIN_LAYER_ID)) {
      map.addLayer({
        id: SELECTION_ORIGIN_LAYER_ID,
        type: 'circle',
        source: SELECTION_SOURCE_ID,
        filter: ['==', ['get', 'kind'], 'origin'],
        paint: {
          'circle-radius': 10,
          'circle-color': THEME.bg,
          'circle-opacity': 0.25,
          'circle-stroke-color': THEME.spectralBright,
          'circle-stroke-width': 2,
          'circle-stroke-opacity': 0.9,
        },
      })
    }
    map.setLayoutProperty(SELECTION_LINE_LAYER_ID, 'visibility', 'visible')
    map.setLayoutProperty(SELECTION_ORIGIN_LAYER_ID, 'visibility', 'visible')

    const labelElement = document.createElement('div')
    labelElement.className = 'selection-effect__label'
    labelElement.textContent = effect.label
    labelElement.setAttribute('aria-hidden', 'true')
    selectionLabelMarker = new maplibregl.Marker({ element: labelElement, anchor: 'bottom', offset: [0, -10] })
      .setLngLat(toTuple(reducedMotion ? effect.lakeEdge : effect.origin))
      .addTo(map)

    if (reducedMotion) {
      settleSelectionEffect(effect)
      return
    }

    const startedAt = performance.now()
    const animate = (now: number) => {
      const elapsed = now - startedAt
      const pingProgress = Math.min(1, elapsed / SONAR_PING_MS)
      const lineProgress = Math.max(0, Math.min(1, (elapsed - SONAR_LINE_DELAY_MS) / SONAR_LINE_MS))
      map.setPaintProperty(SELECTION_ORIGIN_LAYER_ID, 'circle-radius', 10 + pingProgress * 32)
      map.setPaintProperty(SELECTION_ORIGIN_LAYER_ID, 'circle-stroke-opacity', 0.9 * (1 - pingProgress))
      updateSelectionLine(effect, lineProgress)
      if (lineProgress < 1) selectionFrame = requestAnimationFrame(animate)
      else {
        selectionFrame = undefined
        settleSelectionEffect(effect)
      }
    }
    selectionFrame = requestAnimationFrame(animate)
  }

  function updateSelectionLine(effect: SelectionEffect, progress: number) {
    const source = map.getSource(SELECTION_SOURCE_ID)
    if (!source || source.type !== 'geojson') return
    ;(source as maplibregl.GeoJSONSource).setData(selectionData(effect, progress))
    const current = interpolatePosition(effect.origin, effect.lakeEdge, progress)
    selectionLabelMarker?.setLngLat(toTuple(current))
  }

  function settleSelectionEffect(effect: SelectionEffect) {
    updateSelectionLine(effect, 1)
    map.setPaintProperty(SELECTION_ORIGIN_LAYER_ID, 'circle-radius', 10)
    map.setPaintProperty(SELECTION_ORIGIN_LAYER_ID, 'circle-stroke-opacity', 0.9)
  }

  // Old-map image (Requirements 7.3, 7.5, 7.6). Sources and layers can only be added once the
  // style has loaded, so the latest request is kept and applied on `load`.
  function applyOldMap(image: OldMapImage | null, fadeMs: number) {
    clearTimeout(hideTimer)
    if (fadeFrame !== undefined) cancelAnimationFrame(fadeFrame)
    fadeFrame = undefined
    const transition = { duration: fadeMs, delay: 0 }

    if (!image) {
      if (!map.getLayer(OLD_MAP_LAYER_ID)) return
      map.setPaintProperty(OLD_MAP_LAYER_ID, 'raster-opacity-transition', transition)
      map.setPaintProperty(OLD_MAP_LAYER_ID, 'raster-opacity', 0)
      if (map.getLayer(OLD_MAP_TINT_LAYER_ID)) {
        map.setPaintProperty(OLD_MAP_TINT_LAYER_ID, 'fill-opacity-transition', transition)
        map.setPaintProperty(OLD_MAP_TINT_LAYER_ID, 'fill-opacity', 0)
      }
      hideTimer = setTimeout(() => {
        if (map.getLayer(OLD_MAP_LAYER_ID)) map.setLayoutProperty(OLD_MAP_LAYER_ID, 'visibility', 'none')
        if (map.getLayer(OLD_MAP_TINT_LAYER_ID)) {
          map.setLayoutProperty(OLD_MAP_TINT_LAYER_ID, 'visibility', 'none')
        }
      }, fadeMs)
      return
    }

    if (shownOldMapId !== image.id) {
      if (map.getLayer(OLD_MAP_TINT_LAYER_ID)) map.removeLayer(OLD_MAP_TINT_LAYER_ID)
      if (map.getLayer(OLD_MAP_LAYER_ID)) map.removeLayer(OLD_MAP_LAYER_ID)
      if (map.getSource(OLD_MAP_TINT_SOURCE_ID)) map.removeSource(OLD_MAP_TINT_SOURCE_ID)
      if (map.getSource(OLD_MAP_SOURCE_ID)) map.removeSource(OLD_MAP_SOURCE_ID)
      map.addSource(OLD_MAP_SOURCE_ID, {
        type: 'image',
        url: image.url,
        // MapLibre wants [TL, TR, BR, BL] as [lng, lat], the order the pipeline writes.
        coordinates: image.coordinates.map(toTuple) as [
          [number, number],
          [number, number],
          [number, number],
          [number, number],
        ],
      })
      map.addSource(OLD_MAP_TINT_SOURCE_ID, {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [[...image.coordinates.map(toTuple), toTuple(image.coordinates[0])]],
          },
        },
      })
      const beneath = image.beneathLayerIds.find((id) => map.getLayer(id) !== undefined)
      map.addLayer(
        {
          id: OLD_MAP_LAYER_ID,
          type: 'raster',
          source: OLD_MAP_SOURCE_ID,
          paint: {
            'raster-opacity': 0,
            'raster-fade-duration': 0,
            'raster-saturation': -0.35,
            'raster-contrast': 0.18,
          },
        },
        beneath,
      )
      map.addLayer(
        {
          id: OLD_MAP_TINT_LAYER_ID,
          type: 'fill',
          source: OLD_MAP_TINT_SOURCE_ID,
          paint: {
            'fill-color': THEME.sepia,
            'fill-opacity': 0,
            'fill-antialias': false,
          },
        },
        beneath,
      )
      shownOldMapId = image.id
    }
    map.setLayoutProperty(OLD_MAP_LAYER_ID, 'visibility', 'visible')
    map.setLayoutProperty(OLD_MAP_TINT_LAYER_ID, 'visibility', 'visible')
    map.setPaintProperty(OLD_MAP_LAYER_ID, 'raster-opacity-transition', transition)
    map.setPaintProperty(OLD_MAP_TINT_LAYER_ID, 'fill-opacity-transition', transition)
    // Set target opacity on the next frame, so just-added layers fade in from 0.
    fadeFrame = requestAnimationFrame(() => {
      fadeFrame = undefined
      if (map.getLayer(OLD_MAP_LAYER_ID)) map.setPaintProperty(OLD_MAP_LAYER_ID, 'raster-opacity', image.opacity)
      if (map.getLayer(OLD_MAP_TINT_LAYER_ID)) {
        map.setPaintProperty(
          OLD_MAP_TINT_LAYER_ID,
          'fill-opacity',
          0.1 * (image.opacity / OLD_MAP_OPACITY),
        )
      }
    })
  }
}

/** Default `MapFactory`: a MapLibre map with the dark liberty style and the attribution control. */
export const createMaplibreMap: MapFactory = (options: MapCreateOptions) =>
  adaptMaplibreMap(
    new maplibregl.Map({
      container: options.container,
      style: options.style,
      transformStyle: options.transformStyle,
      center: toTuple(options.center),
      zoom: options.zoom,
      attributionControl: { compact: compactAttributionForWidth(window.innerWidth) },
    }),
  )

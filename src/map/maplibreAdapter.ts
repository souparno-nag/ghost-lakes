// The real MapLibre GL JS map behind the `MapLike` interface used by `mapController.ts`.
// This is the only module that imports `maplibre-gl`; tests inject a mock `MapFactory` instead.
import * as maplibregl from 'maplibre-gl'
import type { LngLat } from '../lib/geo.ts'
import type { MapCreateOptions, MapFactory, MapLike, OldMapImage } from './mapController.ts'

const OLD_MAP_SOURCE_ID = 'ghost-old-map'
const OLD_MAP_LAYER_ID = 'ghost-old-map-raster'

function toTuple(lngLat: LngLat): [number, number] {
  return [lngLat[0], lngLat[1]]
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

  if (!styleReady) {
    map.once('load', () => {
      styleReady = true
      if (latestOldMap) applyOldMap(latestOldMap.image, latestOldMap.fadeMs)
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
    setMarker(lngLat) {
      if (!lngLat) {
        marker?.remove()
        marker = null
        return
      }
      if (!marker) marker = new maplibregl.Marker({ color: '#7ee8e0' })
      marker.setLngLat(toTuple(lngLat)).addTo(map)
    },
    setOldMapImage(image, fadeMs) {
      latestOldMap = { image, fadeMs }
      if (styleReady) applyOldMap(image, fadeMs)
    },
    remove() {
      clearTimeout(hideTimer)
      if (fadeFrame !== undefined) cancelAnimationFrame(fadeFrame)
      marker?.remove()
      marker = null
      map.remove()
    },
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
      hideTimer = setTimeout(() => {
        if (map.getLayer(OLD_MAP_LAYER_ID)) map.setLayoutProperty(OLD_MAP_LAYER_ID, 'visibility', 'none')
      }, fadeMs)
      return
    }

    if (shownOldMapId !== image.id) {
      if (map.getLayer(OLD_MAP_LAYER_ID)) map.removeLayer(OLD_MAP_LAYER_ID)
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
      const beneath = image.beneathLayerIds.find((id) => map.getLayer(id) !== undefined)
      map.addLayer(
        {
          id: OLD_MAP_LAYER_ID,
          type: 'raster',
          source: OLD_MAP_SOURCE_ID,
          paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 },
        },
        beneath,
      )
      shownOldMapId = image.id
    }
    map.setLayoutProperty(OLD_MAP_LAYER_ID, 'visibility', 'visible')
    map.setPaintProperty(OLD_MAP_LAYER_ID, 'raster-opacity-transition', transition)
    // Set the target opacity on the next frame, so a just-added layer fades in from 0.
    fadeFrame = requestAnimationFrame(() => {
      fadeFrame = undefined
      if (map.getLayer(OLD_MAP_LAYER_ID)) map.setPaintProperty(OLD_MAP_LAYER_ID, 'raster-opacity', image.opacity)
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
      attributionControl: { compact: true },
    }),
  )

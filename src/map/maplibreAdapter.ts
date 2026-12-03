// The real MapLibre GL JS map behind the `MapLike` interface used by `mapController.ts`.
// This is the only module that imports `maplibre-gl`; tests inject a mock `MapFactory` instead.
import * as maplibregl from 'maplibre-gl'
import type { LngLat } from '../lib/geo.ts'
import type { MapCreateOptions, MapFactory, MapLike } from './mapController.ts'

function toTuple(lngLat: LngLat): [number, number] {
  return [lngLat[0], lngLat[1]]
}

/** Wraps an existing MapLibre map. */
export function adaptMaplibreMap(map: maplibregl.Map): MapLike {
  let marker: maplibregl.Marker | null = null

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
    remove() {
      marker?.remove()
      marker = null
      map.remove()
    },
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

// Thin, effect-only Map_View (ghost-map Requirements 1.1, 1.4–1.6, 14.1, 14.3). It creates
// the map once per city through `createMapController` and forwards the Selected_Place to it;
// every camera, marker and click rule lives in `mapController.ts`.
import { useEffect, useEffectEvent, useRef } from 'react'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { CityConfig } from '../cities/types.ts'
import type { LngLat } from '../lib/geo.ts'
import { createMaplibreMap } from './maplibreAdapter.ts'
import {
  createMapController,
  type MapController,
  type MapFactory,
  type SelectedPlace,
} from './mapController.ts'

export interface MapViewProps {
  config: CityConfig
  selected: SelectedPlace | null
  /** Receives the clicked [lng, lat]; the parent sets it as the Selected_Place with origin 'map'. */
  onMapClick: (lngLat: LngLat) => void
  /** Injected in tests; defaults to a real MapLibre map. */
  createMap?: MapFactory
  className?: string
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function MapView({
  config,
  selected,
  onMapClick,
  createMap = createMaplibreMap,
  className,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const controllerRef = useRef<MapController | null>(null)
  const handleMapClick = useEffectEvent((lngLat: LngLat) => onMapClick(lngLat))

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const controller = createMapController(container, config, createMap, {
      onMapClick: (lngLat) => handleMapClick(lngLat),
      prefersReducedMotion,
    })
    controllerRef.current = controller
    return () => {
      controller.destroy()
      controllerRef.current = null
    }
  }, [config, createMap])

  useEffect(() => {
    controllerRef.current?.showPlace(selected)
  }, [selected, config, createMap])

  return <div ref={containerRef} className={className ?? 'map-view'} />
}

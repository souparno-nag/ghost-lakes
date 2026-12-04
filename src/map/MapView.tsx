// Thin, effect-only Map_View (ghost-map Requirements 1.1, 1.4–1.6, 6.1, 6.4, 7.3–7.6, 14.1,
// 14.3). It creates the map once per city through `createMapController` and forwards the
// Selected_Place, the Time_Slider overlay, the lake halos and the emphasised lake to it; every camera, marker, click and image rule lives in
// `mapController.ts`. While an old map shows, a caption names its year, title and source.
import { useEffect, useEffectEvent, useRef } from 'react'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { CityConfig, OverlayResult } from '../cities/types.ts'
import type { CityCoverage } from '../lib/data.ts'
import type { LngLat } from '../lib/geo.ts'
import type { HaloBands } from './layers.ts'
import type { SelectionEffect } from './selectionEffect.ts'
import { createMaplibreMap } from './maplibreAdapter.ts'
import {
  createMapController,
  type MapController,
  type MapFactory,
  type SelectedPlace,
} from './mapController.ts'

/** The old map currently shown, with what its caption needs. */
export interface ShownOldMap {
  overlay: OverlayResult
  /** `"{year} · {title}"`, from the Time_Slider step. */
  label: string
  source: string
  license: string
  /** Continuous raster opacity controlled by the time slider, from 0 to 0.85. */
  opacity: number
}

export interface MapViewProps {
  config: CityConfig
  /** Traced map coverage; the initial camera fits this extent when data becomes ready. */
  coverage?: readonly CityCoverage[] | null
  /** Height of the mobile bottom sheet over the map, or 0 on larger screens. */
  bottomPadding?: number
  /** Desktop rail width plus its 24 px left gap, or 0 on phones. */
  desktopLeftPadding?: number
  selected: SelectedPlace | null
  /** The selected Time_Slider step's old map, or `null` for today. */
  oldMap?: ShownOldMap | null
  /** Lake halo bands from `haloBands`, computed once when the city data loads; `null` until then. */
  halos?: HaloBands | null
  /** The lake whose halo is emphasised (from `emphasisLakeIdFor`), or `null`. */
  emphasisLakeId?: string | null
  /** Matching lake for an on-bed verdict; each new selection restarts its short reveal surge. */
  surgeLakeId?: string | null
  /** True only at the historical scrubber endpoint; crossing it pulses all halos once. */
  shimmerAtHistoricalEnd?: boolean
  /** Heavy forecast awareness state: brighter rippling halos, static under reduced motion. */
  rainHaunting?: boolean
  /** Existing evaluated nearest lake rendered as a cancellable sonar line. */
  selectionEffect?: SelectionEffect | null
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
  coverage = null,
  bottomPadding = 0,
  desktopLeftPadding = 0,
  selected,
  oldMap = null,
  halos = null,
  emphasisLakeId = null,
  surgeLakeId = null,
  shimmerAtHistoricalEnd = false,
  rainHaunting = false,
  selectionEffect = null,
  onMapClick,
  createMap = createMaplibreMap,
  className,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const controllerRef = useRef<MapController | null>(null)
  const handleMapClick = useEffectEvent((lngLat: LngLat) => onMapClick(lngLat))
  const overlay = oldMap?.overlay ?? null
  const oldMapOpacity = oldMap?.opacity ?? 0

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const controller = createMapController(container, config, createMap, {
      onMapClick: (lngLat) => handleMapClick(lngLat),
      prefersReducedMotion,
      baseUrl: import.meta.env.BASE_URL,
    })
    controllerRef.current = controller
    return () => {
      controller.destroy()
      controllerRef.current = null
    }
  }, [config, createMap])

  useEffect(() => {
    if (coverage) controllerRef.current?.fitCoverage(coverage, bottomPadding, desktopLeftPadding)
  }, [coverage, bottomPadding, desktopLeftPadding, config, createMap])

  useEffect(() => {
    controllerRef.current?.showPlace(selected, desktopLeftPadding)
  }, [selected, desktopLeftPadding, config, createMap])

  useEffect(() => {
    controllerRef.current?.showOldMap(overlay, oldMapOpacity)
  }, [overlay, oldMapOpacity, config, createMap])

  useEffect(() => {
    if (halos) controllerRef.current?.showHalos(halos)
  }, [halos, config, createMap])

  useEffect(() => {
    controllerRef.current?.emphasiseLake(emphasisLakeId)
  }, [emphasisLakeId, config, createMap])

  useEffect(() => {
    controllerRef.current?.surgeLake(surgeLakeId)
  }, [surgeLakeId, selected, config, createMap])

  useEffect(() => {
    controllerRef.current?.shimmerHalos(shimmerAtHistoricalEnd)
  }, [shimmerAtHistoricalEnd, config, createMap])

  useEffect(() => {
    controllerRef.current?.setRainHaunting(rainHaunting)
  }, [rainHaunting, config, createMap])

  useEffect(() => {
    controllerRef.current?.showSelectionEffect(selectionEffect)
  }, [selectionEffect, config, createMap])

  return (
    <div className={className ?? 'map-view'}>
      <div ref={containerRef} className="map-view__canvas" />
      {oldMap && (
        <p className="map-view__caption">
          <span className="map-view__caption-label">{oldMap.label}</span>{' '}
          <a href={oldMap.source} target="_blank" rel="noreferrer">
            Source
          </a>
          , {oldMap.license}
        </p>
      )}
    </div>
  )
}

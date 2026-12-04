// Example tests for the Map_View camera, marker and Map_Click rules (ghost-map task 4.4,
// Requirements 1.4, 1.5, 1.6, 13.7, 14.1, 14.3) and the old-map image overlay (task 9.3,
// Requirements 7.3, 7.5, 7.6). `createMapController` is driven with a plain
// mock `MapLike` that records every call, so no WebGL, DOM or network is needed. The City_Config
// is the bundled src/cities/bangalore.json. All positions are [lng, lat].
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { CityConfig, OverlayResult } from '../src/cities/types.ts'
import type { LngLat } from '../src/lib/geo.ts'
import {
  HALO_LAYER_IDS,
  LIBERTY_STYLE_URL,
  OLD_MAP_FADE_MS,
  OLD_MAP_OPACITY,
  PLACE_ZOOM,
  cameraTargetFor,
  clickSelection,
  compactAttributionForWidth,
  COVERAGE_FIT_PADDING_PX,
  coverageBounds,
  coverageFitPadding,
  createMapController,
  type CoverageBounds,
  HALO_EMPHASIS_MS,
  HALO_RAIN_RIPPLE_MS,
  type CameraTarget,
  type HaloSource,
  type MapClickInfo,
  type MapCreateOptions,
  type MapLike,
  type MapPadding,
  type OldMapImage,
  oldMapImageFor,
  overlayImageUrl,
} from '../src/map/mapController.ts'
import {
  HALO_OPACITY,
  HALO_RAIN_OPACITY,
  HALO_SOURCE_IDS,
  emphasisLakeIdFor,
  haloBands,
  haloLayerSpecs,
  type FillLayerSpecification,
  type FillOpacity,
} from '../src/map/layers.ts'
import type { CityCoverage, CityLake } from '../src/lib/data.ts'
import { evaluatePlace } from '../src/lib/evaluate.ts'
import { darkStyleTransform } from '../src/map/style.ts'
import type { SelectionEffect } from '../src/map/selectionEffect.ts'

const config = JSON.parse(
  readFileSync(new URL('../src/cities/bangalore.json', import.meta.url), 'utf8'),
) as CityConfig

/** The controller never touches the container; it only passes it to the factory. */
const container = {} as HTMLElement

interface MockMap extends MapLike {
  created: MapCreateOptions | null
  flyCalls: CameraTarget[]
  jumpCalls: CameraTarget[]
  fitBoundsCalls: { bounds: CoverageBounds; padding: number | MapPadding }[]
  markers: (LngLat | null)[]
  oldMapCalls: { image: OldMapImage | null; fadeMs: number }[]
  haloCalls: { sources: readonly HaloSource[]; layers: readonly FillLayerSpecification[] }[]
  opacityCalls: { layerId: string; opacity: FillOpacity; transitionMs: number }[]
  selectionCalls: { effect: SelectionEffect | null; reducedMotion: boolean }[]
  moving: boolean
  removed: boolean
  unsubscribed: boolean
  click(info: MapClickInfo): void
}

function mockMap(): MockMap {
  let handler: ((click: MapClickInfo) => void) | null = null
  const map: MockMap = {
    created: null,
    flyCalls: [],
    jumpCalls: [],
    fitBoundsCalls: [],
    markers: [],
    oldMapCalls: [],
    haloCalls: [],
    opacityCalls: [],
    selectionCalls: [],
    moving: false,
    removed: false,
    unsubscribed: false,
    onClick(h) {
      handler = h
      return () => {
        map.unsubscribed = true
        handler = null
      }
    },
    isMoving: () => map.moving,
    flyTo: (target) => map.flyCalls.push(target),
    jumpTo: (target) => map.jumpCalls.push(target),
    fitBounds: (bounds, padding) => map.fitBoundsCalls.push({ bounds, padding }),
    setMarker: (lngLat) => map.markers.push(lngLat),
    setOldMapImage: (image, fadeMs) => map.oldMapCalls.push({ image, fadeMs }),
    setHalos: (sources, layers) => map.haloCalls.push({ sources, layers }),
    setHaloOpacity: (layerId, opacity, transitionMs) =>
      map.opacityCalls.push({ layerId, opacity, transitionMs }),
    setSelectionEffect: (effect, reducedMotion) =>
      map.selectionCalls.push({ effect, reducedMotion }),
    remove() {
      map.removed = true
    },
    click(info) {
      handler?.(info)
    },
  }
  return map
}

function setup(reducedMotion = false) {
  const map = mockMap()
  const clicks: LngLat[] = []
  const controller = createMapController(
    container,
    config,
    (options) => {
      map.created = options
      return map
    },
    {
      onMapClick: (lngLat) => clicks.push(lngLat),
      prefersReducedMotion: () => reducedMotion,
      baseUrl: '/ghost-lakes/',
    },
  )
  return { map, clicks, controller }
}

const majestic = config.presets[0]!
const tracedCoverage: CityCoverage[] = [
  {
    sourceMap: 'blr-1914',
    sourceYear: 1914,
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [77.56, 12.95],
          [77.63, 12.95],
          [77.63, 13.01],
          [77.56, 13.01],
          [77.56, 12.95],
        ],
      ],
    },
  },
]

describe('initial camera (1.1, 1.4)', () => {
  it('creates the map at the City_Config centre and zoom with the dark liberty style', () => {
    const { map } = setup()
    expect(map.created).not.toBeNull()
    expect(map.created!.container).toBe(container)
    expect(map.created!.center).toEqual([77.5986, 12.9766])
    expect(map.created!.center).toEqual([config.center[0], config.center[1]])
    expect(map.created!.zoom).toBe(config.zoom)
    expect(map.created!.style).toBe(LIBERTY_STYLE_URL)
    expect(map.created!.transformStyle).toBe(darkStyleTransform)
  })

  it('uses compact attribution below 600 px only', () => {
    expect(compactAttributionForWidth(360)).toBe(true)
    expect(compactAttributionForWidth(599)).toBe(true)
    expect(compactAttributionForWidth(600)).toBe(false)
    expect(compactAttributionForWidth(1280)).toBe(false)
  })

  it('does not move the camera or place a marker before a place is chosen', () => {
    const { map } = setup()
    expect(map.flyCalls).toEqual([])
    expect(map.jumpCalls).toEqual([])
    expect(map.markers).toEqual([])
  })
  it('fits the loaded traced coverage instead of leaving the camera at the city centre', () => {
    const { map, controller } = setup()
    expect(coverageBounds(tracedCoverage)).toEqual([
      [77.56, 12.95],
      [77.63, 13.01],
    ])
    controller.fitCoverage(tracedCoverage)
    expect(map.fitBoundsCalls).toEqual([
      {
        bounds: [
          [77.56, 12.95],
          [77.63, 13.01],
        ],
        padding: COVERAGE_FIT_PADDING_PX,
      },
    ])
  })

  it('adds the mobile bottom-sheet height to the lower fit padding', () => {
    const { map, controller } = setup()
    controller.fitCoverage(tracedCoverage, 320)
    expect(coverageFitPadding(320)).toEqual({ top: 40, right: 40, bottom: 360, left: 40 })
    expect(map.fitBoundsCalls[0]!.padding).toEqual({ top: 40, right: 40, bottom: 360, left: 40 })
  })

  it('uses the desktop rail width plus gap as asymmetric left padding', () => {
    const { map, controller } = setup()
    controller.fitCoverage(tracedCoverage, 0, 404)
    expect(coverageFitPadding(0, 404)).toEqual({ top: 40, right: 40, bottom: 40, left: 404 })
    expect(map.fitBoundsCalls[0]!.padding).toEqual({ top: 40, right: 40, bottom: 40, left: 404 })
  })

  it('does not fit bounds when no coverage polygons loaded', () => {
    const { map, controller } = setup()
    controller.fitCoverage([])
    expect(map.fitBoundsCalls).toEqual([])
  })
})

describe('search and preset selections move the camera (1.5, 1.6)', () => {
  it('a preset selection flies to its [lng, lat] at PLACE_ZOOM and marks it', () => {
    const { map, controller } = setup()
    controller.showPlace({ lngLat: majestic.lngLat, origin: 'preset' })
    expect(map.flyCalls).toEqual([{ center: [77.5721851, 12.9781847], zoom: PLACE_ZOOM }])
    expect(map.markers).toEqual([[77.5721851, 12.9781847]])
  })

  it('a search result flies to its [lng, lat], longitude first', () => {
    const { map, controller } = setup()
    const place: LngLat = [77.6191669, 12.9823891]
    controller.showPlace({ lngLat: place, origin: 'search' })
    const [target] = map.flyCalls
    expect(target!.center[0]).toBe(77.6191669) // lng (≈77 in Bengaluru)
    expect(target!.center[1]).toBe(12.9823891) // lat (≈13 in Bengaluru)
    expect(map.markers).toEqual([[77.6191669, 12.9823891]])
  })

  it('applies the desktop rail padding to a selection flight', () => {
    const { map, controller } = setup()
    controller.showPlace({ lngLat: majestic.lngLat, origin: 'preset' }, 404)
    expect(map.flyCalls[0]!.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 404 })
  })

  it('uses an instant jump instead of a flight when reduced motion is preferred (12.3)', () => {
    const { map, controller } = setup(true)
    controller.showPlace({ lngLat: majestic.lngLat, origin: 'preset' })
    expect(map.flyCalls).toEqual([])
    expect(map.jumpCalls).toEqual([{ center: [77.5721851, 12.9781847], zoom: PLACE_ZOOM }])
  })

  it('clearing the place removes the marker and moves nothing', () => {
    const { map, controller } = setup()
    controller.showPlace(null)
    expect(map.markers).toEqual([null])
    expect(map.flyCalls).toEqual([])
  })

  it('cameraTargetFor gives no target for a map-click origin (14.3)', () => {
    expect(cameraTargetFor({ lngLat: [77.6, 12.97], origin: 'map' })).toBeNull()
    expect(cameraTargetFor({ lngLat: [77.6, 12.97], origin: 'search' })).toEqual({
      center: [77.6, 12.97],
      zoom: PLACE_ZOOM,
    })
  })
})

describe('Map_Click (14.1, 14.3)', () => {
  it('a canvas click reports the clicked [lng, lat] as the Selected_Place', () => {
    const { map, clicks } = setup()
    map.click({ lngLat: [77.59, 12.97], onCanvas: true })
    expect(clicks).toEqual([[77.59, 12.97]])
  })

  it('showing a clicked place sets the marker but changes no camera property', () => {
    const { map, clicks, controller } = setup()
    map.click({ lngLat: [77.59, 12.97], onCanvas: true })
    controller.showPlace({ lngLat: clicks[0]!, origin: 'map' })
    expect(map.markers).toEqual([[77.59, 12.97]])
    expect(map.flyCalls).toEqual([])
    expect(map.jumpCalls).toEqual([])
  })

  it('a click at the end of a drag, pan or zoom (map still moving) selects nothing', () => {
    const { map, clicks } = setup()
    map.moving = true
    map.click({ lngLat: [77.59, 12.97], onCanvas: true })
    expect(clicks).toEqual([])
    expect(map.markers).toEqual([])
  })

  it('a click on a map control selects nothing', () => {
    const { map, clicks } = setup()
    map.click({ lngLat: [77.59, 12.97], onCanvas: false })
    expect(clicks).toEqual([])
  })

  it('clickSelection keeps [lng, lat] order and ignores moving or off-canvas clicks', () => {
    expect(clickSelection({ lngLat: [77.59, 12.97], onCanvas: true }, false)).toEqual([77.59, 12.97])
    expect(clickSelection({ lngLat: [77.59, 12.97], onCanvas: true }, true)).toBeNull()
    expect(clickSelection({ lngLat: [77.59, 12.97], onCanvas: false }, false)).toBeNull()
  })
})

describe('destroy', () => {
  it('unsubscribes the click handler and removes the map', () => {
    const { map, clicks, controller } = setup()
    controller.destroy()
    expect(map.unsubscribed).toBe(true)
    expect(map.removed).toBe(true)
    map.click({ lngLat: [77.59, 12.97], onCanvas: true })
    expect(clicks).toEqual([])
  })
})

const overlays = JSON.parse(
  readFileSync(new URL('../public/data/bangalore/overlays.json', import.meta.url), 'utf8'),
) as OverlayResult[]
const blr1914 = overlays[0]!

describe('old-map image overlay (7.3, 7.5, 7.6)', () => {
  it('builds the image URL from the site base and the public-relative image path', () => {
    expect(overlayImageUrl('/', 'data/bangalore/oldmap-blr-1914.jpg')).toBe(
      '/data/bangalore/oldmap-blr-1914.jpg',
    )
    expect(overlayImageUrl('/ghost-lakes', '/data/bangalore/oldmap-blr-1914.jpg')).toBe(
      '/ghost-lakes/data/bangalore/oldmap-blr-1914.jpg',
    )
  })

  it('pins the image to its four corners in [TL, TR, BR, BL] order as [lng, lat]', () => {
    const image = oldMapImageFor(blr1914, '/')!
    expect(image.id).toBe('blr-1914')
    expect(image.url).toBe('/data/bangalore/oldmap-blr-1914.jpg')
    expect(image.coordinates).toEqual([
      [77.5612264, 12.9995215],
      [77.6275012, 13.0097908],
      [77.6363758, 12.9525168],
      [77.5701009, 12.9422476],
    ])
    // TL is west of TR and north of BL: longitude first, latitude second.
    expect(image.coordinates[0][0]).toBeLessThan(image.coordinates[1][0])
    expect(image.coordinates[0][1]).toBeGreaterThan(image.coordinates[3][1])
  })

  it('keeps the halo layers above the image', () => {
    const image = oldMapImageFor(blr1914, '/')!
    expect(image.beneathLayerIds).toEqual(haloLayerSpecs().map((layer) => layer.id))
    expect(HALO_LAYER_IDS.length).toBeGreaterThan(0)
  })

  it('gives no image for today, an unavailable overlay or one with no corners', () => {
    expect(oldMapImageFor(null, '/')).toBeNull()
    expect(oldMapImageFor({ ...blr1914, available: false }, '/')).toBeNull()
    expect(oldMapImageFor({ ...blr1914, coordinates: null }, '/')).toBeNull()
    expect(oldMapImageFor({ ...blr1914, image: null }, '/')).toBeNull()
  })

  it('an Overlay_Step fades the image in; the today step fades it out', () => {
    const { map, controller } = setup()
    controller.showOldMap(blr1914)
    controller.showOldMap(null)
    expect(map.oldMapCalls).toHaveLength(2)
    expect(map.oldMapCalls[0]!.image!.url).toBe('/ghost-lakes/data/bangalore/oldmap-blr-1914.jpg')
    expect(map.oldMapCalls[0]!.image!.opacity).toBe(OLD_MAP_OPACITY)
    expect(map.oldMapCalls[0]!.fadeMs).toBe(OLD_MAP_FADE_MS)
    expect(map.oldMapCalls[1]).toEqual({ image: null, fadeMs: OLD_MAP_FADE_MS })
  })

  it('maps continuous thumb opacity directly to the raster with no lag', () => {
    const { map, controller } = setup()
    controller.showOldMap(blr1914, OLD_MAP_OPACITY / 2)
    expect(map.oldMapCalls[0]!.image!.opacity).toBe(0.425)
    expect(map.oldMapCalls[0]!.fadeMs).toBe(0)

    controller.showOldMap(null, 0)
    expect(map.oldMapCalls[1]).toEqual({ image: null, fadeMs: 0 })
  })

  it('switches without a fade when reduced motion is preferred (12.3)', () => {
    const { map, controller } = setup(true)
    controller.showOldMap(blr1914)
    expect(map.oldMapCalls[0]!.fadeMs).toBe(0)
  })

  it('showing an old map moves no camera and no marker', () => {
    const { map, controller } = setup()
    controller.showOldMap(blr1914)
    expect(map.flyCalls).toEqual([])
    expect(map.jumpCalls).toEqual([])
    expect(map.markers).toEqual([])
  })
})

// ---- Lake halos and emphasis (task 10.3, Requirements 6.1, 6.4, 12.3) -------------------------

/** A ~110 m square lake near the city centre, traced from the 1914 overlay. */
function squareLake(id: string, west: number, south: number): CityLake {
  const d = 0.001
  return {
    id,
    name: null,
    sourceMap: 'blr-1914',
    sourceYear: 1914,
    confidence: 'high',
    areaM2: 0,
    existsToday: false,
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [west, south],
          [west + d, south],
          [west + d, south + d],
          [west, south + d],
          [west, south],
        ],
      ],
    },
  }
}

const lakeA = squareLake('lake-a', 77.6, 12.97)
const lakeB = squareLake('lake-b', 77.62, 12.97)
const lakes = [lakeA, lakeB]
const bands = haloBands(lakes, overlays)
const cityGeo = {
  lakes,
  coverage: [
    {
      geometry: {
        type: 'Polygon' as const,
        coordinates: [
          [
            [77.5, 12.9],
            [77.7, 12.9],
            [77.7, 13.05],
            [77.5, 13.05],
            [77.5, 12.9],
          ],
        ],
      },
    },
  ],
  bbox: config.bbox,
}

describe('halo layers (6.1)', () => {
  it('adds one GeoJSON source per band and the three fill layers, bottom to top', () => {
    const { map, controller } = setup()
    controller.showHalos(bands)
    expect(map.haloCalls).toHaveLength(1)
    const { sources, layers } = map.haloCalls[0]!
    expect(sources.map((s) => s.id)).toEqual([
      HALO_SOURCE_IDS.near,
      HALO_SOURCE_IDS.uncertainty,
      HALO_SOURCE_IDS.bed,
    ])
    expect(sources[2]!.data).toBe(bands.bed)
    expect(layers).toEqual(haloLayerSpecs())
    expect(layers.map((l) => l.id)).toEqual(HALO_LAYER_IDS)
    // Soft halos, never hard outlines.
    expect(layers.every((l) => l.type === 'fill')).toBe(true)
  })

  it('showing halos moves no camera and no marker', () => {
    const { map, controller } = setup()
    controller.showHalos(bands)
    expect(map.flyCalls).toEqual([])
    expect(map.jumpCalls).toEqual([])
    expect(map.markers).toEqual([])
  })
})

describe('nearest-lake emphasis (6.4)', () => {
  it('emphasises the nearest lake for an on or near place only', () => {
    const inside = evaluatePlace([77.6005, 12.9705], cityGeo)
    expect(inside.verdict.kind).toBe('on')
    expect(emphasisLakeIdFor(inside)).toBe('lake-a')

    // About 50 m east of lake A's east edge.
    const near = evaluatePlace([77.6015, 12.9705], cityGeo)
    expect(near.verdict.kind).toBe('near')
    expect(emphasisLakeIdFor(near)).toBe('lake-a')

    const far = evaluatePlace([77.61, 12.9705], cityGeo)
    expect(far.verdict.kind).toBe('not-near')
    expect(emphasisLakeIdFor(far)).toBeNull()

    // Outside coverage: not-traced, even though a lake is close.
    const untraced = evaluatePlace([77.6005, 12.9705], { ...cityGeo, coverage: [] })
    expect(untraced.verdict.kind).toBe('not-traced')
    expect(emphasisLakeIdFor(untraced)).toBeNull()

    expect(emphasisLakeIdFor(null)).toBeNull()
  })

  it('updates only the fill-opacity paint, keyed on the lake id, without new geometry', () => {
    const { map, controller } = setup()
    controller.showHalos(bands)
    controller.emphasiseLake('lake-b')
    expect(map.haloCalls).toHaveLength(1)
    expect(map.opacityCalls.map((c) => c.layerId)).toEqual(HALO_LAYER_IDS)
    const bed = map.opacityCalls.find((c) => c.layerId === 'ghost-halo-bed-fill')!
    expect(bed.opacity).toEqual([
      'case',
      ['==', ['get', 'lakeId'], 'lake-b'],
      HALO_OPACITY.bed.emphasis,
      HALO_OPACITY.bed.rest,
    ])
    expect(bed.transitionMs).toBe(HALO_EMPHASIS_MS)
  })

  it('clearing the emphasis rests every band; repeating the same id does nothing', () => {
    const { map, controller } = setup()
    controller.emphasiseLake('lake-a')
    controller.emphasiseLake('lake-a')
    expect(map.opacityCalls).toHaveLength(3)
    controller.emphasiseLake(null)
    expect(map.opacityCalls.slice(3).map((c) => c.opacity)).toEqual([
      HALO_OPACITY.near.rest,
      HALO_OPACITY.uncertainty.rest,
      HALO_OPACITY.bed.rest,
    ])
  })

  it('halos added after an emphasis carry it in their layer specs', () => {
    const { map, controller } = setup()
    controller.emphasiseLake('lake-a')
    controller.showHalos(bands)
    expect(map.haloCalls[0]!.layers).toEqual(haloLayerSpecs('lake-a'))
  })

  it('changes emphasis instantly when reduced motion is preferred (12.3)', () => {
    const { map, controller } = setup(true)
    controller.emphasiseLake('lake-a')
    expect(map.opacityCalls.every((c) => c.transitionMs === 0)).toBe(true)
  })
})

describe('heavy-rain halo awareness', () => {
  it('starts every halo brighter with a gentle opacity transition', () => {
    const { map, controller } = setup(false)
    controller.setRainHaunting(true)
    expect(map.opacityCalls.map((call) => call.opacity)).toEqual([
      HALO_RAIN_OPACITY.near.high,
      HALO_RAIN_OPACITY.uncertainty.high,
      HALO_RAIN_OPACITY.bed.high,
    ])
    expect(map.opacityCalls.every((call) => call.transitionMs === HALO_RAIN_RIPPLE_MS)).toBe(true)
    controller.destroy()
  })

  it('uses a static brighter state when reduced motion is preferred', () => {
    const { map, controller } = setup(true)
    controller.setRainHaunting(true)
    expect(map.opacityCalls.map((call) => call.opacity)).toEqual([
      HALO_RAIN_OPACITY.near.high,
      HALO_RAIN_OPACITY.uncertainty.high,
      HALO_RAIN_OPACITY.bed.high,
    ])
    expect(map.opacityCalls.every((call) => call.transitionMs === 0)).toBe(true)
    controller.destroy()
  })
})

describe('selected-place sonar presentation', () => {
  const effect: SelectionEffect = {
    origin: [77.59, 12.97],
    lakeEdge: [77.591, 12.971],
    label: 'about 40 m',
  }

  it('forwards the existing result to the map without changing its coordinates or label', () => {
    const { map, controller } = setup(false)
    controller.showSelectionEffect(effect)
    expect(map.selectionCalls).toEqual([{ effect, reducedMotion: false }])
  })

  it('requests the complete final effect immediately under reduced motion', () => {
    const { map, controller } = setup(true)
    controller.showSelectionEffect(effect)
    expect(map.selectionCalls).toEqual([{ effect, reducedMotion: true }])
    expect(map.selectionCalls[0]!.effect?.lakeEdge).toEqual(effect.lakeEdge)
  })
})

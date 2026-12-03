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
  createMapController,
  type CameraTarget,
  type MapClickInfo,
  type MapCreateOptions,
  type MapLike,
  type OldMapImage,
  oldMapImageFor,
  overlayImageUrl,
} from '../src/map/mapController.ts'
import { haloLayerSpecs } from '../src/map/layers.ts'
import { darkStyleTransform } from '../src/map/style.ts'

const config = JSON.parse(
  readFileSync(new URL('../src/cities/bangalore.json', import.meta.url), 'utf8'),
) as CityConfig

/** The controller never touches the container; it only passes it to the factory. */
const container = {} as HTMLElement

interface MockMap extends MapLike {
  created: MapCreateOptions | null
  flyCalls: CameraTarget[]
  jumpCalls: CameraTarget[]
  markers: (LngLat | null)[]
  oldMapCalls: { image: OldMapImage | null; fadeMs: number }[]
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
    markers: [],
    oldMapCalls: [],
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
    setMarker: (lngLat) => map.markers.push(lngLat),
    setOldMapImage: (image, fadeMs) => map.oldMapCalls.push({ image, fadeMs }),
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

  it('does not move the camera or place a marker before a place is chosen', () => {
    const { map } = setup()
    expect(map.flyCalls).toEqual([])
    expect(map.jumpCalls).toEqual([])
    expect(map.markers).toEqual([])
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

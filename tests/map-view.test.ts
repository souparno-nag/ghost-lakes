// Example tests for the Map_View camera, marker and Map_Click rules (ghost-map task 4.4,
// Requirements 1.4, 1.5, 1.6, 13.7, 14.1, 14.3). `createMapController` is driven with a plain
// mock `MapLike` that records every call, so no WebGL, DOM or network is needed. The City_Config
// is the bundled src/cities/bangalore.json. All positions are [lng, lat].
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { CityConfig } from '../src/cities/types.ts'
import type { LngLat } from '../src/lib/geo.ts'
import {
  LIBERTY_STYLE_URL,
  PLACE_ZOOM,
  cameraTargetFor,
  clickSelection,
  createMapController,
  type CameraTarget,
  type MapClickInfo,
  type MapCreateOptions,
  type MapLike,
} from '../src/map/mapController.ts'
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
    { onMapClick: (lngLat) => clicks.push(lngLat), prefersReducedMotion: () => reducedMotion },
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

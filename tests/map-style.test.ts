// Example tests for the dark restyle of the OpenFreeMap `liberty` style (ghost-map task 4.2,
// Requirements 1.1–1.3). The style is an inline fixture shaped like liberty, so no network is used.
// The live liberty `openmaptiles` source has no inline `attribution` (it comes from the TileJSON at
// its `url`); the fixture adds one so the test can prove an inline credit would also survive.
import { describe, expect, it } from 'vitest'
import { darkStyleTransform, darkenStyle, MAP_PALETTE, type StyleSpecification } from '../src/map/style.ts'

const ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © OpenMapTiles Data from OpenStreetMap'

function fixtureStyle(): StyleSpecification {
  return {
    version: 8,
    name: 'Liberty fixture',
    sprite: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm',
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
        attribution: ATTRIBUTION,
      },
      ne2_shaded: {
        type: 'raster',
        tiles: ['https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 6,
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#f8f4f0' } },
      { id: 'natural_earth', type: 'raster', source: 'ne2_shaded', paint: { 'raster-opacity': 0.7 } },
      {
        id: 'water',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        paint: { 'fill-color': 'rgb(158,189,255)' },
      },
      {
        id: 'road_primary',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        paint: { 'line-color': '#fea', 'line-width': 2 },
      },
      {
        id: 'label_city',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        layout: { 'text-field': '{name}' },
        paint: { 'text-color': '#333', 'text-halo-color': '#fff' },
      },
    ],
  }
}

/** WCAG relative luminance of a `#rrggbb` colour (0 = black, 1 = white). */
function luminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`)
  const [r, g, b] = m.slice(1).map((h) => {
    const c = parseInt(h, 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Every URL string reachable from the style: sprite, glyphs, source `url` and `tiles`. */
function styleUrls(style: StyleSpecification): string[] {
  const urls: string[] = []
  if (typeof style.sprite === 'string') urls.push(style.sprite)
  if (style.glyphs) urls.push(style.glyphs)
  for (const source of Object.values(style.sources)) {
    if ('url' in source && typeof source.url === 'string') urls.push(source.url)
    if ('tiles' in source && Array.isArray(source.tiles)) urls.push(...source.tiles)
  }
  return urls
}

describe('darkenStyle', () => {
  it('makes the background layer dark', () => {
    const out = darkenStyle(fixtureStyle())
    const bg = out.layers.find((l) => l.type === 'background')
    expect(bg?.type).toBe('background')
    const color = bg?.type === 'background' ? bg.paint?.['background-color'] : undefined
    expect(color).toBe(MAP_PALETTE.background)
    expect(luminance(String(color))).toBeLessThan(0.02)
  })

  it('keeps the openmaptiles source and its attribution string unchanged', () => {
    const input = fixtureStyle()
    const out = darkenStyle(input)
    expect(out.sources.openmaptiles).toEqual(fixtureStyle().sources.openmaptiles)
    const omt = out.sources.openmaptiles
    expect('attribution' in omt ? omt.attribution : undefined).toBe(ATTRIBUTION)
  })

  it('keeps the source list unchanged', () => {
    const out = darkenStyle(fixtureStyle())
    expect(Object.keys(out.sources)).toEqual(['openmaptiles', 'ne2_shaded'])
    expect(out.sources).toEqual(fixtureStyle().sources)
  })

  it('does not mutate the input style', () => {
    const input = fixtureStyle()
    darkenStyle(input)
    expect(input).toEqual(fixtureStyle())
  })

  it('adds no key or token to any URL', () => {
    const out = darkenStyle(fixtureStyle())
    expect(styleUrls(out)).toEqual(styleUrls(fixtureStyle()))
    for (const url of styleUrls(out)) {
      expect(url).not.toMatch(/[?&](key|api_?key|access_?token|token)=/i)
    }
  })
})

describe('darkStyleTransform', () => {
  it('returns the dark style for the next style, whatever the previous style', () => {
    const out = darkStyleTransform(undefined, fixtureStyle())
    expect(out).toEqual(darkenStyle(fixtureStyle()))
    expect(out.sources).toEqual(fixtureStyle().sources)
  })
})

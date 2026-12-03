/**
 * Dark restyle of the OpenFreeMap `liberty` style (Requirements 1.1–1.3).
 *
 * MapLibre calls `darkStyleTransform` through its `transformStyle` option after the
 * style is fetched and before it is committed. The transform only recolours layers:
 * - near-black background, ink-blue water and land fills, muted streets,
 *   lower-contrast labels (`.kiro/steering/design.md`, "Map");
 * - the `sources` object is passed through by reference and never edited, so the
 *   `openmaptiles` attribution string survives and no URL gains a key or token;
 * - the input style is never mutated: every changed layer is a fresh object.
 */
import type { TransformStyleFunction } from 'maplibre-gl'

export type StyleSpecification = ReturnType<TransformStyleFunction>
export type LayerSpecification = StyleSpecification['layers'][number]

/** Basemap palette. Lake halos (cyan/teal) are drawn on top and are not part of this. */
export const MAP_PALETTE = {
  background: '#070b14',
  land: '#0b1220',
  park: '#0c1724',
  water: '#0f2238',
  waterway: '#16304d',
  building: '#111a2b',
  buildingOutline: '#18233a',
  roadCasing: '#0a0f1a',
  road: '#1c2739',
  roadMajor: '#243149',
  rail: '#1a2435',
  boundary: '#2b3753',
  aeroway: '#141c2c',
  label: '#8592a8',
  waterLabel: '#5f86ad',
  labelHalo: '#070b14',
} as const

/** Opacity for the shaded-relief raster and for symbol icons (shields, POI icons). */
const RELIEF_OPACITY = 0.12
const ICON_OPACITY = 0.55

function sourceLayerOf(layer: LayerSpecification): string {
  return 'source-layer' in layer && typeof layer['source-layer'] === 'string'
    ? layer['source-layer']
    : ''
}

function fillColorFor(layer: LayerSpecification, sourceLayer: string): string {
  if (sourceLayer === 'water') return MAP_PALETTE.water
  if (sourceLayer === 'building') return MAP_PALETTE.building
  if (sourceLayer === 'aeroway') return MAP_PALETTE.aeroway
  if (sourceLayer === 'park' || layer.id.includes('wood') || layer.id.includes('grass')) {
    return MAP_PALETTE.park
  }
  if (sourceLayer === 'transportation') return MAP_PALETTE.road
  return MAP_PALETTE.land
}

function lineColorFor(layer: LayerSpecification, sourceLayer: string): string {
  if (sourceLayer === 'waterway') return MAP_PALETTE.waterway
  if (sourceLayer === 'boundary') return MAP_PALETTE.boundary
  if (sourceLayer === 'aeroway') return MAP_PALETTE.aeroway
  if (sourceLayer === 'park') return MAP_PALETTE.park
  if (layer.id.includes('casing')) return MAP_PALETTE.roadCasing
  if (layer.id.includes('rail')) return MAP_PALETTE.rail
  if (/motorway|trunk|primary/.test(layer.id)) return MAP_PALETTE.roadMajor
  return MAP_PALETTE.road
}

/** Returns a recoloured copy of one layer; the input layer is left untouched. */
export function darkenLayer(layer: LayerSpecification): LayerSpecification {
  const sourceLayer = sourceLayerOf(layer)
  switch (layer.type) {
    case 'background':
      return { ...layer, paint: { ...layer.paint, 'background-color': MAP_PALETTE.background } }
    case 'raster':
      return { ...layer, paint: { ...layer.paint, 'raster-opacity': RELIEF_OPACITY } }
    case 'fill': {
      // Liberty's pattern fills (wetland, road areas) are light sprites; replace them with a flat dark tint.
      const { 'fill-pattern': _pattern, ...paint } = layer.paint ?? {}
      void _pattern
      const color = fillColorFor(layer, sourceLayer)
      return {
        ...layer,
        paint: {
          ...paint,
          'fill-color': color,
          ...(paint['fill-outline-color'] !== undefined
            ? {
                'fill-outline-color':
                  sourceLayer === 'building' ? MAP_PALETTE.buildingOutline : color,
              }
            : {}),
        },
      }
    }
    case 'fill-extrusion':
      return {
        ...layer,
        paint: { ...layer.paint, 'fill-extrusion-color': MAP_PALETTE.building },
      }
    case 'line':
      return { ...layer, paint: { ...layer.paint, 'line-color': lineColorFor(layer, sourceLayer) } }
    case 'symbol': {
      const isWater = sourceLayer === 'water_name' || sourceLayer === 'waterway'
      return {
        ...layer,
        paint: {
          ...layer.paint,
          'text-color': isWater ? MAP_PALETTE.waterLabel : MAP_PALETTE.label,
          'text-halo-color': MAP_PALETTE.labelHalo,
          'text-halo-width': 1,
          'icon-opacity': ICON_OPACITY,
        },
      }
    }
    default:
      return layer
  }
}

/** Pure: returns a dark copy of `style`. `sources` is carried over unchanged. */
export function darkenStyle(style: StyleSpecification): StyleSpecification {
  return { ...style, layers: style.layers.map(darkenLayer) }
}

/** Drop-in for MapLibre's `transformStyle` option: `new Map({ transformStyle: darkStyleTransform })`. */
export const darkStyleTransform: TransformStyleFunction = (_previous, next) => darkenStyle(next)

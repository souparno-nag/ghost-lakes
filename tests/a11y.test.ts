// Accessibility smoke tests (ghost-map task 15.2, Requirements 12.1, 12.3, 12.4).
//
// The suite runs in Node with no DOM (no jsdom), so "focus order" is checked the way the browser
// derives it: from document order plus `tabindex`. Each component is rendered to static HTML with
// `react-dom/server`, the focusable elements are read off in document order, and the order of the
// components inside the app panel is read from `src/App.tsx`'s JSX. Visible focus is checked by
// parsing the stylesheets: a global `:focus-visible` outline exists, and any rule that removes an
// outline is paired with a `:focus-visible` rule that restores it. Reduced motion is checked on the
// map controller (camera, old-map fade, halo emphasis) and on the CSS media query.
import { readFileSync } from 'node:fs'
import { bbox } from '@turf/turf'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CityConfig, CityStats, OverlayResult } from '../src/cities/types.ts'
import { ProofPanel } from '../src/features/proof/ProofPanel.tsx'
import { proofModel } from '../src/features/proof/proof.ts'
import { ResultCard } from '../src/features/result-card/ResultCard.tsx'
import { formatResultCard } from '../src/features/result-card/format.ts'
import { PresetChips } from '../src/features/search/PresetChips.tsx'
import { SearchBox } from '../src/features/search/SearchBox.tsx'
import { SourcesPanel } from '../src/features/sources/SourcesPanel.tsx'
import { sourceCredits } from '../src/features/sources/sources.ts'
import { TimeSlider } from '../src/features/time-slider/TimeSlider.tsx'
import { sliderSteps } from '../src/features/time-slider/steps.ts'
import { parseCityData } from '../src/lib/data.ts'
import { evaluatePlace } from '../src/lib/evaluate.ts'
import type { LngLat } from '../src/lib/geo.ts'
import { HALO_BAND_ORDER, haloBands, haloOpacity, type FillOpacity } from '../src/map/layers.ts'
import {
  createMapController,
  type CameraTarget,
  type MapLike,
} from '../src/map/mapController.ts'
import { THEME, contrastRatio } from '../src/styles/theme.ts'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const readJson = (path: string): unknown => JSON.parse(read(path))

const config = readJson('../src/cities/bangalore.json') as CityConfig
const parsed = parseCityData(config, {
  overlays: readJson('./fixtures/city/overlays.json'),
  lakes: readJson('./fixtures/city/lakes.geojson'),
  coverage: readJson('./fixtures/city/coverage.geojson'),
  stats: readJson('./fixtures/city/stats.json'),
})
if (!parsed.ok) throw new Error(parsed.reason)
const city = parsed.data
const overlays: OverlayResult[] = city.overlays
const stats: CityStats = city.stats

const noop = () => {}

// --- rendered components ---------------------------------------------------------------------

const PANEL_PARTS: Record<string, ReactElement> = {
  SearchBox: createElement(SearchBox, {
    text: 'MG Road',
    onTextChange: noop,
    onSubmit: noop,
    canSubmit: true,
    pending: false,
    cityName: config.name,
  }),
  PresetChips: createElement(PresetChips, { presets: config.presets, onSelect: noop }),
  TimeSlider: createElement(TimeSlider, {
    steps: sliderSteps(overlays, config.oldMaps),
    position: 0,
    onPositionChange: noop,
  }),
  ProofPanel: createElement(ProofPanel, { model: proofModel(stats, overlays, config.oldMaps) }),
  SourcesPanel: createElement(SourcesPanel, { credits: sourceCredits(stats) }),
}

/** Natively focusable elements, as `tag[type]`, in document order. */
const FOCUSABLE = /<(input|button|a|summary|select|textarea)\b([^>]*)>/g

function focusables(html: string): string[] {
  return [...html.matchAll(FOCUSABLE)]
    .filter(([, , attrs]) => !/\sdisabled(=|\s|$)/.test(attrs ?? '') && !/tabindex="-1"/.test(attrs ?? ''))
    .map(([, tag, attrs]) => {
      const type = /\stype="([^"]+)"/.exec(attrs ?? '')?.[1]
      return type && tag === 'input' ? `input[${type}]` : (tag as string)
    })
}

const html = (part: string) => renderToStaticMarkup(PANEL_PARTS[part]!)

describe('focus order (12.1)', () => {
  it('keeps primary controls in the panel and moves proof and sources into the drawer before the map', () => {
    const app = read('../src/App.tsx')
    const aside = app.slice(app.indexOf('<aside'), app.indexOf('</aside>'))
    const primaryOrder = ['<SearchBox', '<AboutTrigger', 'app__slot', '<PresetChips'].map((marker) =>
      aside.indexOf(marker),
    )
    expect(primaryOrder.every((i) => i >= 0)).toBe(true)
    expect([...primaryOrder].sort((a, b) => a - b)).toEqual(primaryOrder)
    expect(aside).not.toContain('<ProofPanel')
    expect(aside).not.toContain('<SourcesPanel')
    expect(aside).not.toContain('<TimeSlider')
    expect(app.indexOf('<TimeSlider')).toBeGreaterThan(app.indexOf('</aside>'))
    expect(app.indexOf('<TimeSlider')).toBeLessThan(app.indexOf('<AboutDrawer'))
    expect(app.indexOf('<AboutDrawer')).toBeGreaterThan(app.indexOf('</aside>'))
    expect(app.indexOf('<AboutDrawer')).toBeLessThan(app.indexOf('<MapView'))
  })

  it('each control is a native focusable element, in the expected order within its component', () => {
    expect(focusables(html('SearchBox'))).toEqual(['input[search]', 'button'])
    expect(focusables(html('PresetChips'))).toEqual(config.presets.map(() => 'button'))
    expect(focusables(html('TimeSlider'))).toEqual(['input[range]'])
    expect(focusables(html('ProofPanel'))[0]).toBe('summary')
    const sources = focusables(html('SourcesPanel'))
    expect(sources[0]).toBe('summary')
    expect(sources.slice(1).every((tag) => tag === 'a')).toBe(true)
  })

  it('no component or the app reorders tab stops with a positive tabindex', () => {
    for (const part of Object.keys(PANEL_PARTS)) expect(html(part)).not.toMatch(/tabindex="[1-9]/)
    for (const file of ['../src/App.tsx', '../src/features/states/NeerStatePanel.tsx']) {
      expect(read(file)).not.toMatch(/tabIndex=\{?["']?[1-9]/)
    }
  })

  it('every form control has an accessible label', () => {
    const search = html('SearchBox')
    const inputId = /<input[^>]*\sid="([^"]+)"/.exec(search)?.[1]
    expect(search).toContain(`for="${inputId}"`)
    const slider = html('TimeSlider')
    const sliderId = /<input[^>]*\sid="([^"]+)"/.exec(slider)?.[1]
    expect(slider).toContain(`for="${sliderId}"`)
    expect(slider).toMatch(/aria-valuetext="[^"]+"/)
  })
})

// --- visible focus ---------------------------------------------------------------------------

/** `{ selector, body }` for every top-level and media-nested CSS rule. */
function cssRules(css: string): { selector: string; body: string }[] {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: (selector ?? '').trim(),
    body: body ?? '',
  }))
}

const STYLESHEETS = ['../src/index.css', '../src/App.css'].map(read)
const RULES = STYLESHEETS.flatMap(cssRules)

describe('visible focus style (12.1)', () => {
  it('a global :focus-visible rule draws a 3 px outline in the focus colour', () => {
    const global = RULES.find((rule) => rule.selector === ':focus-visible')
    expect(global?.body).toMatch(/outline:\s*3px solid var\(--focus\)/)
  })

  it('the focus colour meets the 3:1 non-text minimum on the panel and the page background', () => {
    expect(contrastRatio(THEME.focus, THEME.panel)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(THEME.focus, THEME.bg)).toBeGreaterThanOrEqual(3)
  })

  it('every rule that removes an outline has a :focus-visible rule restoring it', () => {
    const removers = RULES.filter((rule) => /outline:\s*(none|0)\b/.test(rule.body))
    for (const rule of removers) {
      for (const selector of rule.selector.split(',').map((s) => s.trim())) {
        expect(selector).not.toMatch(/:focus-visible/)
        const base = selector.replace(/:focus\b.*$/, '')
        const restored = RULES.some(
          (other) =>
            other.selector.split(',').some((s) => s.trim().startsWith(`${base}:focus-visible`)) &&
            /outline:\s*\d+px solid/.test(other.body),
        )
        expect(restored, `${selector} hides the outline with no :focus-visible fallback`).toBe(true)
      }
    }
  })
})

// --- reduced motion --------------------------------------------------------------------------

interface MotionLog {
  flyTo: CameraTarget[]
  jumpTo: CameraTarget[]
  fadeMs: number[]
  haloTransitionMs: number[]
  haloOpacity: FillOpacity[]
}

function controllerWith(reducedMotion: boolean) {
  const log: MotionLog = { flyTo: [], jumpTo: [], fadeMs: [], haloTransitionMs: [], haloOpacity: [] }
  const map: MapLike = {
    onClick: () => noop,
    isMoving: () => false,
    flyTo: (t) => log.flyTo.push(t),
    jumpTo: (t) => log.jumpTo.push(t),
    fitBounds: noop,
    setMarker: noop,
    setOldMapImage: (_image, fadeMs) => log.fadeMs.push(fadeMs),
    setHalos: noop,
    setHaloOpacity: (_id, opacity, ms) => {
      log.haloOpacity.push(opacity)
      log.haloTransitionMs.push(ms)
    },
    setSelectionEffect: noop,
    remove: noop,
  }
  const controller = createMapController({} as HTMLElement, config, () => map, {
    onMapClick: noop,
    prefersReducedMotion: () => reducedMotion,
  })
  const preset = config.presets[0]!
  controller.showHalos(haloBands(city.lakes, overlays))
  controller.showPlace({ lngLat: preset.lngLat, origin: 'preset' })
  controller.showOldMap(overlays[0]!)
  controller.emphasiseLake(city.lakes[0]!.id)
  controller.surgeLake(city.lakes[0]!.id)
  controller.shimmerHalos(true)
  controller.destroy()
  return log
}

describe('reduced motion (12.3)', () => {
  it('animates the camera, old-map fade and halo emphasis normally', () => {
    const log = controllerWith(false)
    expect(log.flyTo).toHaveLength(1)
    expect(log.jumpTo).toHaveLength(0)
    expect(log.fadeMs.every((ms) => ms > 0)).toBe(true)
    expect(log.haloTransitionMs.every((ms) => ms > 0)).toBe(true)
  })

  it('with the reduced-motion flag, jumps the camera and makes every fade and halo change instant', () => {
    const log = controllerWith(true)
    expect(log.flyTo).toHaveLength(0)
    expect(log.jumpTo).toHaveLength(1)
    expect(log.fadeMs).toEqual([0])
    expect(log.haloTransitionMs.length).toBeGreaterThan(0)
    expect(log.haloTransitionMs.every((ms) => ms === 0)).toBe(true)
    expect(log.haloOpacity.slice(-HALO_BAND_ORDER.length)).toEqual(
      HALO_BAND_ORDER.map((band) => haloOpacity(band, city.lakes[0]!.id)),
    )
  })

  it('the stylesheet turns off every CSS animation and transition under prefers-reduced-motion', () => {
    const css = read('../src/index.css').replace(/\/\*[\s\S]*?\*\//g, '')
    const block = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?\})\s*\}/.exec(css)?.[1] ?? ''
    expect(block).toMatch(/\*\s*,/)
    expect(block).toMatch(/animation:\s*none\s*!important/)
    expect(block).toMatch(/transition:\s*none\s*!important/)
  })
})

// --- text alternative for the map -------------------------------------------------------------

describe('Result_Card as text (12.4)', () => {
  /** About 40 m east of Ulsoor Tank's easternmost extent, so the verdict carries a distance. */
  const ulsoor = city.lakes.find((lake) => lake.name === 'Ulsoor Tank')!
  const [, south, east, north] = bbox(ulsoor.geometry)
  const point: LngLat = [east + 0.0004, (south + north) / 2]

  it('states the verdict, the nearest lake and the distance in text', () => {
    const evaluation = evaluatePlace(point, city)
    const model = formatResultCard(evaluation, config.oldMaps)
    expect(model).not.toBeNull()
    expect(model!.detailText).toMatch(/^about \d+ m from the edge/)
    const card = renderToStaticMarkup(createElement(ResultCard, { model: model! }))
    expect(card).toContain(`aria-label="${model!.label}"`)
    expect(card).toContain(model!.lake!.name)
    expect(card).toContain(model!.detailText!)
    expect(card).toContain(String(model!.lake!.sourceYear))
  })
})

// Example tests for the Time_Slider steps and the Earliest_Available_Overlay year
// (ghost-map task 9.2, Requirements 7.1, 7.2, 7.4, 10.10, 13.7).
// The Bengaluru case reads tests/fixtures/city/overlays.json and the bundled City_Config;
// the other cases build small inline overlays and oldMaps.
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CityConfig, OldMapOverlay, OverlayResult } from '../src/cities/types.ts'
import { TimeSlider } from '../src/features/time-slider/TimeSlider.tsx'
import {
  SLIDER_INCREMENT,
  TODAY_STEP_ID,
  earliestAvailableOverlayYear,
  nearestStepIndex,
  sliderSteps,
} from '../src/features/time-slider/steps.ts'

const read = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as unknown
const blrOverlays = read('./fixtures/city/overlays.json') as OverlayResult[]
const blrOldMaps = (read('../src/cities/bangalore.json') as CityConfig).oldMaps

const CORNERS: NonNullable<OverlayResult['coordinates']> = [
  [77.56, 13.0],
  [77.63, 13.01],
  [77.64, 12.95],
  [77.57, 12.94],
]

function overlay(id: string, available = true): OverlayResult {
  return {
    id,
    available,
    image: available ? `data/test/oldmap-${id}.jpg` : null,
    coordinates: available ? CORNERS : null,
    alignmentRmsM: available ? 50 : null,
  }
}

function oldMap(id: string, year: number, title = `Map ${id}`): OldMapOverlay {
  return {
    id,
    title,
    year,
    scale: '1:50,000',
    source: 'https://example.org/map',
    license: 'Public domain',
    imageFile: `data/raw/test/${id}.jpg`,
    worldFile: `data/raw/test/${id}.wld`,
    controlPointFile: `data/raw/test/${id}.jpg.points`,
    lakesFile: `data/traced/test/lakes-${id}.geojson`,
    coverageFile: `data/traced/test/coverage-${id}.geojson`,
  }
}

const oldMaps = [oldMap('a', 1955), oldMap('b', 1914), oldMap('c', 1932)]

describe('sliderSteps', () => {
  it('puts the today step first', () => {
    const steps = sliderSteps([overlay('a'), overlay('b')], oldMaps)
    expect(steps[0]).toEqual({ id: TODAY_STEP_ID, label: 'Today', overlay: null })
  })

  it('omits unavailable overlays', () => {
    const steps = sliderSteps([overlay('a'), overlay('b', false), overlay('c')], oldMaps)
    expect(steps.map((s) => s.id)).toEqual(['today', 'c', 'a'])
  })

  it('orders overlays oldest first whatever the input order', () => {
    const expected = ['today', 'b', 'c', 'a']
    const orders = [
      ['a', 'b', 'c'],
      ['c', 'a', 'b'],
      ['b', 'c', 'a'],
      ['a', 'c', 'b'],
    ]
    for (const order of orders) {
      const steps = sliderSteps(order.map((id) => overlay(id)), [...oldMaps].reverse())
      expect(steps.map((s) => s.id)).toEqual(expected)
    }
  })

  it('labels each overlay step "{year} · {title}" from oldMaps and carries the overlay', () => {
    const b = overlay('b')
    const [, step] = sliderSteps([b], [oldMap('b', 1914, 'Old city plan')])
    expect(step).toEqual({ id: 'b', label: '1914 · Old city plan', overlay: b })
  })

  it('labels the Bengaluru 1914 overlay from the City_Config', () => {
    const steps = sliderSteps(blrOverlays, blrOldMaps)
    expect(steps.map((s) => s.label)).toEqual([
      'Today',
      "1914 · Bangalore city map, Wagner & Debes, Leipzig (Baedeker's Indien, 1914)",
    ])
  })

  it('gives only the today step when every overlay is unavailable', () => {
    const steps = sliderSteps([overlay('a', false), overlay('b', false)], oldMaps)
    expect(steps).toEqual([{ id: TODAY_STEP_ID, label: 'Today', overlay: null }])
  })
})

describe('continuous TimeSlider', () => {
  const steps = sliderSteps(blrOverlays, blrOldMaps)

  it('uses fine native range increments while keeping keyboard range semantics', () => {
    const html = renderToStaticMarkup(
      createElement(TimeSlider, { steps, position: 0.37, onPositionChange: () => {} }),
    )
    expect(SLIDER_INCREMENT).toBe(0.01)
    expect(html).toContain('type="range"')
    expect(html).toContain('step="0.01"')
    expect(html).toContain('value="0.37"')
  })

  it('shows and announces the nearest discrete step', () => {
    expect(nearestStepIndex(0.49, 2)).toBe(0)
    expect(nearestStepIndex(0.5, 2)).toBe(1)
    const today = renderToStaticMarkup(
      createElement(TimeSlider, { steps, position: 0.49, onPositionChange: () => {} }),
    )
    const old = renderToStaticMarkup(
      createElement(TimeSlider, { steps, position: 0.51, onPositionChange: () => {} }),
    )
    expect(today).toContain('aria-valuetext="Today"')
    expect(today).toContain('>Today</output>')
    expect(old).toContain('aria-valuetext="1914 · ')
    expect(old).toContain('>1914 · ')
  })
})

describe('earliestAvailableOverlayYear', () => {
  it('gives 1914 for the Bengaluru fixture', () => {
    expect(earliestAvailableOverlayYear(blrOverlays, blrOldMaps)).toBe(1914)
  })

  it('skips unavailable overlays', () => {
    expect(earliestAvailableOverlayYear([overlay('a'), overlay('b', false)], oldMaps)).toBe(1955)
  })

  it('returns null when no overlay is available', () => {
    expect(earliestAvailableOverlayYear([overlay('a', false)], oldMaps)).toBeNull()
    expect(earliestAvailableOverlayYear([], oldMaps)).toBeNull()
  })
})

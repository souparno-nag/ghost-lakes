import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TimeSlider } from '../src/features/time-slider/TimeSlider.tsx'
import { yearAtPosition } from '../src/features/time-slider/display.ts'
import type { SliderStep } from '../src/features/time-slider/steps.ts'

const steps: SliderStep[] = [
  { id: 'today', label: 'Today', overlay: null },
  {
    id: 'old',
    label: '1914 · Old map',
    overlay: {
      id: 'old',
      available: true,
      image: 'old.jpg',
      coordinates: [
        [77, 13],
        [78, 13],
        [78, 12],
        [77, 12],
      ],
      alignmentRmsM: 60,
    },
  },
]

describe('Time scrubber odometer', () => {
  it('interpolates the visible calendar year continuously', () => {
    expect(yearAtPosition(0, 1, 2026, 1914)).toBe(2026)
    expect(yearAtPosition(0.5, 1, 2026, 1914)).toBe(1970)
    expect(yearAtPosition(1, 1, 2026, 1914)).toBe(1914)
  })

  it('renders the final interpolated year immediately for reduced motion', () => {
    const html = renderToStaticMarkup(
      createElement(TimeSlider, {
        steps,
        position: 0.5,
        onPositionChange: () => {},
        todayYear: 2026,
        reducedMotion: true,
      }),
    )
    expect(html).toContain('class="time-slider__year"')
    expect(html).toContain('>1970</span>')
    expect(html).not.toContain('opacity:0')
    expect(html).not.toContain('translateY(')
  })
})

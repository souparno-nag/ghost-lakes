import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { systemState } from '../src/content/states.ts'
import { NeerStatePanel } from '../src/features/states/NeerStatePanel.tsx'

const css = readFileSync(new URL('../src/App.css', import.meta.url), 'utf8')
const view = systemState('welcome', { cityName: 'Example City', oldestOverlayYear: 1914 })

describe('Neer reactions', () => {
  it('provides state-specific wave, buoy, shrug, offline and peek treatments', () => {
    expect(css).toContain(".neer-state[data-state='welcome']")
    expect(css).toContain(".neer-state[data-state='loading']")
    expect(css).toContain(".neer-state[data-state='no-results']")
    expect(css).toContain(".neer-state[data-state='offline']")
    expect(css).toContain(".neer-state[data-state='not-traced-yet']")
  })

  it('marks the normal search-submit state for the swoosh', () => {
    const html = renderToStaticMarkup(
      createElement(NeerStatePanel, {
        view,
        presets: [],
        onRetry: () => {},
        onPreset: () => {},
        swooshing: true,
        reducedMotion: false,
      }),
    )
    expect(html).toContain('data-swooshing="true"')
  })

  it('renders Neer in the complete settled state immediately for reduced motion', () => {
    const html = renderToStaticMarkup(
      createElement(NeerStatePanel, {
        view,
        presets: [],
        onRetry: () => {},
        onPreset: () => {},
        swooshing: true,
        reducedMotion: true,
      }),
    )
    expect(html).toContain('data-reduced-motion="true"')
    expect(html).not.toContain('data-swooshing')
    expect(html).not.toContain('opacity:0')
    expect(html).not.toContain('translateX(150px)')
    expect(html).toContain('class="neer-mark"')
  })
})

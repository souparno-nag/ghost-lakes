import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createSelectedPlaceMarker, type MarkerElement } from '../src/map/marker.ts'

describe('selected-place marker', () => {
  it('creates an aria-hidden ring element instead of a default pin', () => {
    const attributes = new Map<string, string>()
    const element: MarkerElement = {
      className: '',
      setAttribute: (name, value) => attributes.set(name, value),
    }
    const marker = createSelectedPlaceMarker({ createElement: () => element })
    expect(marker.className).toBe('selected-place-marker')
    expect(attributes.get('aria-hidden')).toBe('true')
  })

  it('styles the marker as a spectral circular ring', () => {
    const css = readFileSync(new URL('../src/App.css', import.meta.url), 'utf8')
    const rule = /\.selected-place-marker\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rule).toMatch(/border:\s*2px solid var\(--spectral-bright\)/)
    expect(rule).toMatch(/border-radius:\s*50%/)
    expect(rule).not.toMatch(/red/)
  })
})

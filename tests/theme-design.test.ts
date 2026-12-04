import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CONTRAST_PAIRS, THEME, contrastRatio, themeCssVariables } from '../src/styles/theme.ts'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('redesign foundation', () => {
  it('keeps every declared text and control pair at its required contrast', () => {
    for (const pair of CONTRAST_PAIRS) {
      expect(
        contrastRatio(THEME[pair.fg], THEME[pair.bg]),
        `${pair.use}: ${pair.fg} on ${pair.bg}`,
      ).toBeGreaterThanOrEqual(pair.min)
    }
  })

  it('exports every palette value as a CSS custom property', () => {
    const variables = themeCssVariables()
    expect(variables['--panel-raised']).toBe(THEME.panelRaised)
    expect(variables['--spectral-bright']).toBe(THEME.spectralBright)
    expect(variables['--sepia']).toBe(THEME.sepia)
    expect(variables['--verdict-muted']).toBe(THEME.verdictMuted)
  })

  it('loads only the selected local font weights and defines both families', () => {
    const main = read('../src/main.tsx')
    for (const weight of [400, 500, 600, 700]) {
      expect(main).toContain(`@fontsource/manrope/latin-${weight}.css`)
    }
    for (const weight of [500, 600]) {
      expect(main).toContain(`@fontsource/cormorant-garamond/latin-${weight}.css`)
    }
    const css = read('../src/index.css')
    expect(css).toContain("--font-ui: 'Manrope'")
    expect(css).toContain("--font-map: 'Cormorant Garamond'")
  })
})

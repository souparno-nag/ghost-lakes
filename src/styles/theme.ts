// Dark-theme colour tokens (ghost-map Requirement 12.2). This module is the only place UI colours
// are defined: `main.tsx` writes them onto `:root` as CSS custom properties (`--bg`, `--panel`, …)
// and every stylesheet reads those variables, so the stylesheets hold no colour literals of their
// own. `CONTRAST_PAIRS` lists each foreground/background pair the UI actually draws, with the WCAG
// AA minimum it must meet, and `contrastRatio` computes the WCAG 2.x ratio, so a test can check
// every pair. Pure: no DOM access except in `applyTheme`, which takes the element to write to.

/** UI colour tokens, all opaque `#rrggbb` so contrast is exact. */
export const THEME = {
  /** Page background behind the map. */
  bg: '#061018',
  /** Main floating surfaces. Opaque, so the map never lowers text contrast. */
  panel: '#0b1821',
  /** Raised controls and hover surfaces. */
  panelRaised: '#10232d',
  /** Text inputs and recessed tracks. */
  field: '#0c1d27',
  /** Disabled control fill. */
  disabled: '#20313a',
  /** Decorative dividers between panel sections (not a control boundary). */
  divider: '#264653',
  /** Boundary of a text input against the panel (WCAG 1.4.11 non-text contrast). */
  controlBorder: '#6f98a3',
  text: '#d8e8e8',
  textMuted: '#9cb4b8',
  textStrong: '#f2faf7',
  /** Links, primary buttons, ghost lakes and slider. */
  accent: '#63e6d6',
  /** Bright spectral highlight for focus and selected effects. */
  spectralBright: '#a4fff1',
  /** Text on an accent-filled button. */
  onAccent: '#06201d',
  /** Focus ring. */
  focus: '#a4fff1',
  /** Historical-map type and paper details. */
  sepia: '#d8b77a',
  /** Quiet accent for a not-near verdict. */
  verdictMuted: '#8da4af',
  /** Selected_Place marker on the map. */
  marker: '#a4fff1',
  /** Decorative map-edge vignette. */
  mapVignette: '#02080d',
} as const

export type ThemeToken = keyof typeof THEME

/** WCAG AA minimums: 4.5:1 for body text, 3:1 for UI component boundaries and focus indicators. */
export const AA_TEXT = 4.5
export const AA_NON_TEXT = 3

export interface ContrastPair {
  fg: ThemeToken
  bg: ThemeToken
  min: number
  /** Where the pair appears. */
  use: string
}

/** Every foreground/background pair the UI draws, with the AA minimum it must meet. */
export const CONTRAST_PAIRS: readonly ContrastPair[] = [
  { fg: 'text', bg: 'panel', min: AA_TEXT, use: 'body text in panels' },
  { fg: 'textMuted', bg: 'panel', min: AA_TEXT, use: 'labels and fact headings' },
  { fg: 'textStrong', bg: 'panel', min: AA_TEXT, use: 'verdict, headings, chip text, old-map caption' },
  { fg: 'accent', bg: 'panel', min: AA_TEXT, use: 'links in panels and the caption' },
  { fg: 'sepia', bg: 'panel', min: AA_TEXT, use: 'historical year and map captions' },
  { fg: 'verdictMuted', bg: 'panel', min: AA_TEXT, use: 'not-near verdict accent' },
  { fg: 'textStrong', bg: 'field', min: AA_TEXT, use: 'search input text' },
  { fg: 'onAccent', bg: 'accent', min: AA_TEXT, use: 'Search and Retry button text' },
  { fg: 'textMuted', bg: 'disabled', min: AA_TEXT, use: 'disabled Search button text' },
  { fg: 'controlBorder', bg: 'panel', min: AA_NON_TEXT, use: 'search input boundary' },
  { fg: 'accent', bg: 'panel', min: AA_NON_TEXT, use: 'preset chip border and slider' },
  { fg: 'focus', bg: 'panel', min: AA_NON_TEXT, use: 'focus ring on panel controls' },
  { fg: 'focus', bg: 'bg', min: AA_NON_TEXT, use: 'focus ring on the map canvas' },
]

function channel(hex: string, offset: number): number {
  const value = parseInt(hex.slice(offset, offset + 2), 16) / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

/** WCAG 2.x relative luminance of an opaque `#rrggbb` colour. */
export function relativeLuminance(hex: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new RangeError(`Expected #rrggbb, got ${hex}`)
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5)
}

/** WCAG 2.x contrast ratio between two opaque `#rrggbb` colours, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** `ThemeToken` → CSS custom property name, e.g. `textMuted` → `--text-muted`. */
export function cssVariableName(token: ThemeToken): string {
  return `--${token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`
}

/** The tokens as CSS custom properties. */
export function themeCssVariables(): Record<string, string> {
  return Object.fromEntries(
    (Object.keys(THEME) as ThemeToken[]).map((token) => [cssVariableName(token), THEME[token]]),
  )
}

/** Writes the tokens onto an element's style (`document.documentElement` at start-up). */
export function applyTheme(element: { style: { setProperty(name: string, value: string): void } }): void {
  for (const [name, value] of Object.entries(themeCssVariables())) element.style.setProperty(name, value)
}

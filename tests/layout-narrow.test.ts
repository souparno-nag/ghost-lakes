// Narrow-viewport layout test (ghost-map task 15.3, Requirement 12.5). The repo has no browser
// or jsdom runner, so the layout is checked in two honest halves instead of a pixel measurement:
//   1. Structure: the search box and card slot sit inside the one panel, while the Time_Slider
//      follows it as an independent map control. `App` is server-rendered for the first two; the
//      slider needs loaded overlays, so its position is read from App's JSX and it is rendered
//      on its own with the real Bengaluru steps.
//   2. Geometry: the real `src/App.css` and `src/index.css` are parsed, the rules that apply at a
//      360 px viewport are collected (base rules plus matching width media queries), and the
//      panel's box and every width-like declaration are evaluated at 360 px. Nothing may extend
//      past the viewport, and the rules that stop content from widening the page must be there.
import { readFileSync } from 'node:fs'
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CityConfig, OverlayResult } from '../src/cities/types.ts'
import { TimeSlider } from '../src/features/time-slider/TimeSlider.tsx'
import { sliderSteps } from '../src/features/time-slider/steps.ts'

const PHONE_PX = 360
const LAPTOP_PX = 1280

interface Rule {
  media: string | null
  selectors: string[]
  decls: Map<string, string>
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** Minimal parser for the flat CSS this app writes: plain rules and one level of @media.
 *  @keyframes bodies are skipped (they hold no layout). */
function parseCss(css: string): Rule[] {
  const src = stripComments(css)
  const rules: Rule[] = []
  let i = 0
  const readBlock = (start: number): [string, number] => {
    let depth = 1
    let j = start
    while (depth > 0 && j < src.length) {
      if (src[j] === '{') depth++
      else if (src[j] === '}') depth--
      j++
    }
    return [src.slice(start, j - 1), j]
  }
  const parseRules = (body: string, media: string | null) => {
    const re = /([^{}]+)\{([^{}]*)\}/g
    for (const m of body.matchAll(re)) {
      const decls = new Map<string, string>()
      for (const d of m[2].split(';')) {
        const k = d.indexOf(':')
        if (k > 0) decls.set(d.slice(0, k).trim(), d.slice(k + 1).trim())
      }
      rules.push({ media, selectors: m[1].split(',').map((s) => s.trim()), decls })
    }
  }
  // Rules are kept in source order, so a later rule wins in `declsFor` as in the browser cascade.
  while (i < src.length) {
    const at = src.indexOf('@', i)
    if (at < 0) {
      parseRules(src.slice(i), null)
      break
    }
    parseRules(src.slice(i, at), null)
    const open = src.indexOf('{', at)
    const prelude = src.slice(at, open).trim()
    const [body, next] = readBlock(open + 1)
    if (prelude.startsWith('@media')) parseRules(body, prelude.slice('@media'.length).trim())
    i = next
  }
  return rules
}

/** True when a media query applies at the viewport width. Only width features decide; any other
 *  feature (e.g. prefers-reduced-motion) is treated as not matching, since it is not layout. */
function mediaMatches(media: string | null, width: number): boolean {
  if (media === null) return true
  const features = [...media.matchAll(/\(\s*([a-z-]+)\s*:\s*([^)]+)\)/g)]
  if (features.length === 0) return false
  return features.every(([, name, value]) => {
    const px = parseFloat(value)
    if (name === 'max-width') return width <= px
    if (name === 'min-width') return width >= px
    return false
  })
}

const css = parseCss(
  readFileSync(new URL('../src/index.css', import.meta.url), 'utf8') +
    '\n' +
    readFileSync(new URL('../src/App.css', import.meta.url), 'utf8'),
)

/** The cascaded declarations for one selector at a viewport width (later rules win). */
function declsFor(selector: string, width: number): Map<string, string> {
  const out = new Map<string, string>()
  for (const rule of css) {
    if (!rule.selectors.includes(selector) || !mediaMatches(rule.media, width)) continue
    for (const [k, v] of rule.decls) out.set(k, v)
  }
  return out
}

/** Evaluates a CSS length (px, %, calc with + and -, min, max) against a containing size. */
function lengthPx(value: string, container: number): number {
  const v = value.trim()
  const fn = /^(calc|min|max)\((.*)\)$/.exec(v)
  if (fn) {
    const args = splitTopLevel(fn[2], fn[1] === 'calc' ? null : ',')
    if (fn[1] === 'min') return Math.min(...args.map((a) => lengthPx(a, container)))
    if (fn[1] === 'max') return Math.max(...args.map((a) => lengthPx(a, container)))
    return calcPx(fn[2], container)
  }
  if (v.endsWith('%')) return (parseFloat(v) / 100) * container
  if (v.endsWith('px')) return parseFloat(v)
  if (v === '0') return 0
  throw new Error(`unsupported length: ${value}`)
}

function calcPx(expr: string, container: number): number {
  const terms = splitTopLevel(expr, null)
  let total = lengthPx(terms[0], container)
  for (let t = 1; t < terms.length; t += 2) {
    const n = lengthPx(terms[t + 1], container)
    total = terms[t] === '-' ? total - n : total + n
  }
  return total
}

/** Splits on a separator (or on whitespace when null) outside parentheses. */
function splitTopLevel(s: string, sep: string | null): string[] {
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    const isSep = depth === 0 && (sep === null ? /\s/.test(ch) : ch === sep)
    if (isSep) {
      if (cur.trim()) parts.push(cur.trim())
      cur = ''
    } else cur += ch
  }
  if (cur.trim()) parts.push(cur.trim())
  return parts
}

function panelBox(width: number): { left: number; right: number } {
  const d = declsFor('.app__panel', width)
  const left = lengthPx(d.get('left') ?? '0', width)
  return { left, right: left + lengthPx(d.get('width') ?? '100%', width) }
}

describe('narrow-viewport layout at 360 px (Requirement 12.5)', () => {
  it('renders the search box and the card slot inside the one panel', async () => {
    // A non-literal specifier keeps `tsc -b` (node project) from compiling App's browser-only
    // imports (CSS, import.meta.env); Vite/Vitest transform them at run time.
    const appModule = '../src/App.tsx'
    const { default: App } = (await import(/* @vite-ignore */ appModule)) as { default: ComponentType }
    const html = renderToStaticMarkup(createElement(App))
    const panel = /<aside class="app__panel"[\s\S]*?<\/aside>/.exec(html)?.[0] ?? ''
    const order = ['class="search-box"', 'class="app__slot"'].map((c) => panel.indexOf(c))
    expect(panel).toContain('<h1 class="wordmark" aria-label="Ghost Lakes">')
    expect(panel).toContain('<p class="app-header__tagline">Find the lakes your city forgot.</p>')
    expect(order.every((at) => at >= 0)).toBe(true)
    expect(order[0]).toBeLessThan(order[1]!)
  })

  // The Time_Slider renders only once overlays have loaded, which a server render never reaches.
  // So its place in the panel is read from App's JSX, and the slider itself is rendered with the
  // real Bengaluru steps.
  it('places the Time_Slider outside the panel, after it and before the drawer', () => {
    const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
    const aside = /<aside[^>]*className="app__panel"[\s\S]*?<\/aside>/.exec(app)?.[0] ?? ''
    expect(aside.indexOf('<SearchBox')).toBeGreaterThanOrEqual(0)
    expect(aside.indexOf('className="app__slot"')).toBeGreaterThan(aside.indexOf('<SearchBox'))
    expect(aside).not.toContain('<TimeSlider')
    expect(app.indexOf('<TimeSlider')).toBeGreaterThan(app.indexOf('</aside>'))
    expect(app.indexOf('<TimeSlider')).toBeLessThan(app.indexOf('<AboutDrawer'))

    const config = JSON.parse(
      readFileSync(new URL('../src/cities/bangalore.json', import.meta.url), 'utf8'),
    ) as CityConfig
    const overlays = JSON.parse(
      readFileSync(new URL('../public/data/bangalore/overlays.json', import.meta.url), 'utf8'),
    ) as OverlayResult[]
    const steps = sliderSteps(overlays, config.oldMaps)
    const html = renderToStaticMarkup(
      createElement(TimeSlider, { steps, position: 0, onPositionChange: () => {} }),
    )
    expect(html).toContain('class="time-slider"')
    expect(html).toContain('class="time-slider__input"')
  })

  it('becomes a bottom sheet that fits inside a 360 px viewport', () => {
    const d = declsFor('.app__panel', PHONE_PX)
    const { left, right } = panelBox(PHONE_PX)
    expect(left).toBeGreaterThanOrEqual(0)
    expect(right).toBeLessThanOrEqual(PHONE_PX)
    expect(d.get('top')).toBe('auto')
    expect(lengthPx(d.get('bottom') ?? '', PHONE_PX)).toBeGreaterThanOrEqual(0)
    // The sheet body scrolls vertically inside a bounded panel, so the map stays visible above it.
    expect(d.get('max-height')).toMatch(/%$/)
    expect(parseFloat(d.get('max-height') ?? '100')).toBeLessThan(100)
    expect(d.get('overflow')).toBe('visible')
    expect(declsFor('.app__panel-body', PHONE_PX).get('overflow-y')).toBe('auto')
  })

  it('switches from phone sheet to desktop rail at 600 px', () => {
    expect(declsFor('.app__panel', 599).get('top')).toBe('auto')
    expect(declsFor('.bottom-sheet__handle', 599).get('display')).toBe('grid')
    expect(declsFor('.app__panel', 600).get('top')).toBe('24px')
    expect(declsFor('.app__panel', 600).get('left')).toBe('24px')
    expect(declsFor('.bottom-sheet__handle', 600).get('display')).toBe('none')
  })

  it('keeps the laptop panel inside the viewport too', () => {
    const { left, right } = panelBox(LAPTOP_PX)
    expect(left).toBeGreaterThanOrEqual(0)
    expect(right).toBeLessThanOrEqual(LAPTOP_PX)
    expect(right - left).toBeLessThanOrEqual(400)
  })

  it('has no width-like declaration wider than 360 px at that viewport', () => {
    const offenders: string[] = []
    for (const rule of css) {
      if (!mediaMatches(rule.media, PHONE_PX)) continue
      for (const prop of ['width', 'min-width', 'flex-basis']) {
        const value = rule.decls.get(prop)
        if (!value || !/px|%/.test(value)) continue
        const resolved = declsFor(rule.selectors[0], PHONE_PX).get(prop) ?? value
        if (lengthPx(resolved, PHONE_PX) > PHONE_PX) offenders.push(`${rule.selectors[0]} ${prop}: ${resolved}`)
      }
      const maxW = declsFor(rule.selectors[0], PHONE_PX).get('max-width')
      if (maxW && maxW !== 'none' && lengthPx(maxW, PHONE_PX) > PHONE_PX) {
        offenders.push(`${rule.selectors[0]} max-width: ${maxW}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('stops long text and the search input from widening the page', () => {
    expect(declsFor('.app', PHONE_PX).get('overflow')).toBe('hidden')
    expect(declsFor('.app__panel', PHONE_PX).get('overflow-wrap')).toBe('anywhere')
    const input = declsFor('.search-box__input', PHONE_PX)
    expect(input.get('min-width')).toBe('0')
    expect(input.get('flex')).toBe('1')
    expect(declsFor('.time-slider__input', PHONE_PX).get('width')).toBe('100%')
    expect(declsFor('.preset-chips', PHONE_PX).get('flex-wrap')).toBe('nowrap')
    expect(declsFor('*', PHONE_PX).get('box-sizing')).toBe('border-box')
  })

  it('pins the old-map caption across the top, clear of the bottom sheet and attribution', () => {
    const d = declsFor('.map-view__caption', PHONE_PX)
    const left = lengthPx(d.get('left') ?? '', PHONE_PX)
    const right = lengthPx(d.get('right') ?? '', PHONE_PX)
    expect(left).toBeGreaterThanOrEqual(0)
    expect(right).toBeGreaterThanOrEqual(0)
    expect(d.get('max-width')).toBe('none')
    expect(lengthPx(d.get('top') ?? '', PHONE_PX)).toBe(72)
    expect(declsFor('.maplibregl-ctrl-bottom-right', PHONE_PX).get('top')).toBe('0')
  })
})

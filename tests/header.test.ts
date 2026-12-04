import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AboutTrigger, AppHeader } from '../src/features/header/AppHeader.tsx'

const css = readFileSync(new URL('../src/App.css', import.meta.url), 'utf8')

describe('AppHeader', () => {
  it('keeps one accessible title while styling both wordmark halves', () => {
    const html = renderToStaticMarkup(createElement(AppHeader))
    expect(html).toContain('<h1 class="wordmark" aria-label="Ghost Lakes">')
    expect(html).toContain('class="wordmark__ghost"')
    expect(html).toContain('class="wordmark__lakes"')
  })

  it('uses the UI face for Ghost and the glowing map face for Lakes', () => {
    expect(css).toMatch(/\.wordmark__ghost\s*\{[^}]*font-family:\s*var\(--font-ui\)/s)
    expect(css).toMatch(/\.wordmark__lakes\s*\{[^}]*font-family:\s*var\(--font-map\)/s)
    expect(css).toMatch(/\.wordmark__lakes\s*\{[^}]*text-shadow:/s)
  })

  it('renders the quiet evidence trigger as a native dialog button', () => {
    const html = renderToStaticMarkup(createElement(AboutTrigger, { onOpen: () => {} }))
    expect(html).toContain('<button class="app-header__about"')
    expect(html).toContain('aria-haspopup="dialog"')
  })
})

import { createElement, createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AboutDrawer } from '../src/features/about/AboutDrawer.tsx'
import type { ProofModel } from '../src/features/proof/proof.ts'

const proof: ProofModel = {
  method: 'Method',
  lakesTracedText: '1 lake traced',
  headline: null,
  alignment: [],
  alignmentNote: 'Alignment note',
}

const renderDrawer = (open: boolean, reducedMotion = true) =>
  renderToStaticMarkup(
    createElement(AboutDrawer, {
      open,
      onClose: () => {},
      proof,
      credits: [],
      returnFocusRef: createRef<HTMLElement>(),
      reducedMotion,
    }),
  )

describe('AboutDrawer', () => {
  it('is absent while closed and exposes a labelled modal while open', () => {
    expect(renderDrawer(false)).toBe('')
    const html = renderDrawer(true)
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('aria-labelledby="about-drawer-title"')
    expect(html).toContain('class="proof-panel__method"')
    expect(html).toContain('sources-panel__list')
    expect(html).not.toContain('<details')
    expect(html).not.toContain('<summary')
  })

  it('renders the complete final drawer immediately for reduced motion', () => {
    const html = renderDrawer(true, true)
    expect(html).toContain('class="about-drawer"')
    expect(html).not.toContain('translateX(100%)')
    expect(html).not.toContain('opacity:0')
    expect(html).toContain('docs/TRACE_YOUR_CITY.md')
    expect(html).toContain('docs/kiro-log.md')
  })
})

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ResultCard } from '../src/features/result-card/ResultCard.tsx'
import type { ResultCardModel } from '../src/features/result-card/format.ts'
import { RESULT_REVEAL, resultRevealDurationMs } from '../src/features/result-card/reveal.ts'

const model: ResultCardModel = {
  label: 'Near a former lake bed',
  detailText: 'about 40 m from the edge of the nearest traced lake',
  alignmentNote: 'The old map may be off by about 60 m.',
  lake: {
    name: 'Example Tank',
    sourceMapTitle: 'Example map',
    sourceMapText: 'Example map (1914)',
    sourceYear: 1914,
    confidenceText: 'clearly drawn',
    todayText: "No longer a lake on today's map",
  },
}

describe('ResultCard reveal', () => {
  it('renders words and the ripple as separate reveal elements', () => {
    const html = renderToStaticMarkup(
      createElement(ResultCard, { model, verdictKind: 'near', reducedMotion: false }),
    )
    expect(html.match(/result-card__word/g)).toHaveLength(model.label.split(' ').length + 1)
    expect(html).toContain('result-card__ripple')
  })

  it('starts the heading before the body and finishes within 700 ms', () => {
    expect(RESULT_REVEAL.bodyDelayS).toBeGreaterThan(0)
    expect(resultRevealDurationMs(model.label.split(' ').length)).toBeLessThanOrEqual(700)
  })

  it('does not repeat the serif lake heading as a fact row', () => {
    const html = renderToStaticMarkup(
      createElement(ResultCard, { model, verdictKind: 'near', reducedMotion: true }),
    )
    expect(html).toContain('class="result-card__lake"')
    expect(html).not.toContain('<dt>Nearest traced lake</dt>')
    expect(html.match(/<dt>/g)).toHaveLength(3)
  })

  it('renders the complete final card immediately for reduced motion', () => {
    const html = renderToStaticMarkup(
      createElement(ResultCard, {
        model,
        verdictKind: 'near',
        reducedMotion: true,
        onOpenAbout: () => {},
      }),
    )
    expect(html).toContain(`aria-label="${model.label}"`)
    expect(html).not.toContain('opacity:0')
    expect(html).not.toContain('translateY(')
    expect(html).toContain('result-card__ripple')
    expect(html).toContain('result-card__about')
  })
})

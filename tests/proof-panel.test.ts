// Example tests for the Proof_Panel (ghost-map task 11.4, Requirements 8.1–8.5, 13.7).
// `proofModel` is pure, and `ProofPanel` is called as a plain function whose element tree is
// walked for its text, so no DOM is needed. City data comes from tests/fixtures/city/.
import { readFileSync } from 'node:fs'
import { isValidElement, type ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import type { CityConfig, CityStats, OverlayResult } from '../src/cities/types.ts'
import { ProofPanel } from '../src/features/proof/ProofPanel.tsx'
import { proofModel } from '../src/features/proof/proof.ts'

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T
}

const stats = readJson<CityStats>('./fixtures/city/stats.json')
const overlays = readJson<OverlayResult[]>('./fixtures/city/overlays.json')
const config = readJson<CityConfig>('../src/cities/bangalore.json')

const BANNED = /will flood|unsafe|illegal|encroach/i

const HEADLINE_STATS: CityStats = {
  ...stats,
  floodPoints: 40,
  floodPointsWithin100m: 26,
  shareWithin100m: 0.65,
  headlineAvailable: true,
}

/** Concatenate every text node in a rendered element tree, one entry per node. */
function textNodes(node: ReactNode): string[] {
  if (node === null || node === undefined || typeof node === 'boolean') return []
  if (typeof node === 'string' || typeof node === 'number') return [String(node)]
  if (Array.isArray(node)) return node.flatMap(textNodes)
  if (isValidElement<{ children?: ReactNode }>(node)) return textNodes(node.props.children)
  return []
}

function renderedText(s: CityStats): string {
  return textNodes(ProofPanel({ model: proofModel(s, overlays, config.oldMaps) })).join('')
}

describe('Proof_Panel headline', () => {
  it('is hidden while headlineAvailable is false', () => {
    expect(stats.headlineAvailable).toBe(false)
    expect(proofModel(stats, overlays, config.oldMaps).headline).toBeNull()
    // The method text itself mentions "flood-prone points", so match the headline's own wording.
    expect(renderedText(stats)).not.toMatch(/recorded flood-prone points/)
  })

  it('is shown with its three numbers while headlineAvailable is true', () => {
    const headline = proofModel(HEADLINE_STATS, overlays, config.oldMaps).headline
    expect(headline).not.toBeNull()
    expect(headline).toContain('26')
    expect(headline).toContain('40')
    expect(headline).toContain('65%')
    expect(renderedText(HEADLINE_STATS)).toContain(headline as string)
  })
})

describe('Proof_Panel alignment, method and count', () => {
  it('renders the 1914 overlay RMS as "about 66 m"', () => {
    const model = proofModel(stats, overlays, config.oldMaps)
    expect(model.alignment).toHaveLength(1)
    expect(model.alignment[0].errorText).toBe('about 66 m')
    expect(renderedText(stats)).toContain('about 66 m')
  })

  it('presents the alignment error as approximate placement uncertainty', () => {
    expect(proofModel(stats, overlays, config.oldMaps).alignmentNote).toMatch(/approximate/i)
  })

  it('shows the method text and the lake count', () => {
    const text = renderedText(stats)
    expect(text).toContain(stats.method)
    expect(text).toContain('4 lakes traced')
  })

  it('contains no banned phrase with or without the headline', () => {
    expect(renderedText(stats)).not.toMatch(BANNED)
    expect(renderedText(HEADLINE_STATS)).not.toMatch(BANNED)
  })
})

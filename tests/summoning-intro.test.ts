import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SummoningIntro } from '../src/features/intro/SummoningIntro.tsx'
import {
  INTRO_STORAGE_KEY,
  introForced,
  introWasSeen,
  rememberIntro,
  type IntroStorage,
} from '../src/features/intro/introState.ts'

class MemoryStorage implements IntroStorage {
  readonly values = new Map<string, string>()
  getItem(key: string) {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.values.set(key, value)
  }
}

describe('SummoningIntro', () => {
  it('uses the supplied data count for the final accessible count and lake marks', () => {
    const html = renderToStaticMarkup(
      createElement(SummoningIntro, {
        cityName: 'Example City',
        lakeCount: 11,
        onComplete: () => {},
        reducedMotion: false,
      }),
    )
    expect(html).toContain('aria-label="11 lost lakes found"')
    expect(html.match(/class="summoning-intro__lake"/g)).toHaveLength(11)
    expect(html).toContain('role="dialog"')
  })

  it('skips the overlay entirely and exposes the final app state immediately for reduced motion', () => {
    const html = renderToStaticMarkup(
      createElement(SummoningIntro, {
        cityName: 'Example City',
        lakeCount: 11,
        onComplete: () => {},
        reducedMotion: true,
      }),
    )
    expect(html).toBe('')
  })

  it('forces a replay only for the explicit intro=1 query', () => {
    expect(introForced('?intro=1')).toBe(true)
    expect(introForced('?intro=0')).toBe(false)
    expect(introForced('?other=1')).toBe(false)
  })

  it('remembers a completed first visit without storing a search or address', () => {
    const storage = new MemoryStorage()
    expect(introWasSeen(storage)).toBe(false)
    rememberIntro(storage)
    expect(introWasSeen(storage)).toBe(true)
    expect([...storage.values.entries()]).toEqual([[INTRO_STORAGE_KEY, '1']])
  })
})

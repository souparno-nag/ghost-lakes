// Unit tests for the Web_Image resize rule (task 10.2, Requirement 5.8).
// Pure rule only: inline sizes, no sharp, no files.
import { describe, expect, it } from 'vitest'
import { WEB_IMAGE_MAX_SIDE_PX, webImageSize } from '../scripts/lib/paths.ts'

describe('webImageSize', () => {
  it('caps the long side at 2048 px', () => {
    expect(WEB_IMAGE_MAX_SIDE_PX).toBe(2048)
  })

  it.each([
    [2717, 2348, 2048, 1770], // landscape scans scale by width
    [2348, 2717, 1770, 2048], // portrait scans scale by height
    [2049, 2049, 2048, 2048], // square just over the cap
    [8192, 10, 2048, 3], // exact .5 tie rounds up, as sharp does
    [5000, 3, 2048, 1], // extreme aspect never drops below 1 px
  ])('resizes %i × %i to %i × %i', (w, h, ew, eh) => {
    expect(webImageSize(w, h)).toEqual({ widthPx: ew, heightPx: eh })
  })

  it.each([
    [2048, 2048],
    [2048, 1000],
    [1000, 2048],
    [640, 480],
    [1, 1],
  ])('leaves %i × %i unchanged', (w, h) => {
    expect(webImageSize(w, h)).toEqual({ widthPx: w, heightPx: h })
  })

  it('keeps the aspect ratio within 1 px of the short side', () => {
    for (const [w, h] of [
      [2717, 2348],
      [2348, 2717],
      [4000, 3001],
      [3333, 7777],
    ] as const) {
      const out = webImageSize(w, h)
      const long = Math.max(w, h)
      const exactShort = (Math.min(w, h) * 2048) / long
      expect(Math.abs(Math.min(out.widthPx, out.heightPx) - exactShort)).toBeLessThanOrEqual(1)
    }
  })

  it.each([0, 1.5, Number.NaN, -10])('throws a RangeError for a side of %s', (bad) => {
    expect(() => webImageSize(bad, 100)).toThrow(RangeError)
    expect(() => webImageSize(100, bad)).toThrow(RangeError)
  })
})

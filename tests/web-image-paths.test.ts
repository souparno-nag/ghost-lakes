import { describe, expect, it } from 'vitest'
import type { OverlayResult } from '../scripts/lib/types.ts'
import { withWebImagePaths } from '../scripts/lib/web-image.ts'

const available: OverlayResult = {
  id: 'blr-1914',
  available: true,
  image: null,
  coordinates: [
    [77.5, 13.0],
    [77.7, 13.0],
    [77.7, 12.9],
    [77.5, 12.9],
  ],
  alignmentRmsM: 40,
}
const pending: OverlayResult = { id: 'blr-1955', available: false, image: null, coordinates: null, alignmentRmsM: null }

describe('withWebImagePaths (Requirement 5.9)', () => {
  it('sets the public-relative Web_Image path on available overlays and leaves pending ones null', () => {
    const input = [available, pending]
    const out = withWebImagePaths('bangalore', input)
    expect(out).toEqual([{ ...available, image: 'data/bangalore/oldmap-blr-1914.jpg' }, pending])
    expect(input[0].image).toBeNull()
  })

  it('rejects an overlay id that is not a safe path segment', () => {
    expect(() => withWebImagePaths('bangalore', [{ ...available, id: '../x' }])).toThrow(RangeError)
  })
})

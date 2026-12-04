import { describe, expect, it } from 'vitest'
import { preloadOldMapImages, type PreloadImage } from '../src/map/preloadOldMaps.ts'

describe('old-map preload', () => {
  it('starts same-city image requests as soon as parsed overlays arrive', () => {
    const images: PreloadImage[] = []
    const urls = preloadOldMapImages(
      [
        { id: 'old', available: true, image: 'data/bangalore/oldmap-old.jpg' },
        { id: 'pending', available: false, image: null },
      ],
      { dataPath: 'data/bangalore' },
      '/ghost-lakes/',
      () => {
        const image: PreloadImage = { src: '' }
        images.push(image)
        return image
      },
    )
    expect(urls).toEqual(['/ghost-lakes/data/bangalore/oldmap-old.jpg'])
    expect(images).toEqual([{ src: '/ghost-lakes/data/bangalore/oldmap-old.jpg', decoding: 'async' }])
  })

  it('ignores external, parent and other-city image paths', () => {
    const made: PreloadImage[] = []
    const urls = preloadOldMapImages(
      [
        { available: true, image: 'https://example.com/old.jpg' },
        { available: true, image: 'data/bangalore/../secret.jpg' },
        { available: true, image: 'data/other/old.jpg' },
      ],
      { dataPath: 'data/bangalore' },
      '/',
      () => {
        const image = { src: '' }
        made.push(image)
        return image
      },
    )
    expect(urls).toEqual([])
    expect(made).toEqual([])
  })
})

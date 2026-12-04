import type { CityConfig } from '../cities/types.ts'
import { overlayImageUrl } from './mapController.ts'

export interface PreloadImage {
  src: string
  decoding?: 'async' | 'sync' | 'auto'
}

export type CreatePreloadImage = () => PreloadImage

/**
 * Starts browser image requests as soon as overlays.json has parsed. Paths must remain inside the
 * active city's generated data folder; malformed or external values are ignored until normal city
 * data validation reports them.
 */
export function preloadOldMapImages(
  rawOverlays: unknown,
  config: Pick<CityConfig, 'dataPath'>,
  baseUrl: string,
  createImage: CreatePreloadImage,
): string[] {
  if (!Array.isArray(rawOverlays)) return []
  const dataPrefix = `${config.dataPath.replace(/^\/+|\/+$/g, '')}/`
  const urls: string[] = []
  for (const item of rawOverlays) {
    if (!item || typeof item !== 'object') continue
    const overlay = item as Record<string, unknown>
    if (overlay.available !== true || typeof overlay.image !== 'string') continue
    const imagePath = overlay.image.replace(/^\/+/, '')
    if (!imagePath.startsWith(dataPrefix) || imagePath.includes('..')) continue
    const url = overlayImageUrl(baseUrl, imagePath)
    const image = createImage()
    image.decoding = 'async'
    image.src = url
    urls.push(url)
  }
  return urls
}

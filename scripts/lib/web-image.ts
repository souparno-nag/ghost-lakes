// Pure helper for the Web_Image step of `data:build` (Requirement 5.9). No IO: the build writes
// the JPEG itself and calls this to fill in `OverlayResult.image` before `overlays.json` is
// serialised.

import { webImagePath } from './paths.ts'
import type { OverlayResult } from './types.ts'

/**
 * A copy of `overlays` where every available overlay's `image` is its Web_Image path relative to
 * `public/` (`data/<city>/oldmap-<mapId>.jpg`). Pending overlays keep `image: null`. The input is
 * not modified and the order is kept. Throws a RangeError (from `webImagePath`) for an id that is
 * not a safe path segment.
 */
export function withWebImagePaths(cityId: string, overlays: readonly OverlayResult[]): OverlayResult[] {
  return overlays.map((o) => (o.available ? { ...o, image: webImagePath(cityId, o.id) } : { ...o, image: null }))
}

// Search_Module, pure parts (ghost-map Requirements 3.1, 3.5, 3.6, 3.10): build the Nominatim
// request URL and classify its response. No IO, no timers, no DOM. The `useNominatimSearch` hook
// owns the fetch, the 1 s submit disable and the 10 s timeout; network errors and timeouts never
// reach this module, the hook reports them as `unreachable` itself.
//
// `unreachable` is deliberately not called "offline": only `selectPanel`, which holds the online
// flag, decides whether an unreachable service means the visitor is offline or the service is down.
import type { LngLat } from './geo.ts'

export const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search'

/** City bbox as `[west, south, east, north]`, the City_Config order. */
export type Bbox = readonly [west: number, south: number, east: number, north: number]

export type SearchOutcome =
  | { kind: 'result'; lngLat: LngLat }
  | { kind: 'no-results' }
  | { kind: 'rate-limited' }
  | { kind: 'unreachable' }

/**
 * The Nominatim search URL for `text`, restricted to the city: `viewbox` is the bbox as
 * `<west>,<north>,<east>,<south>` (Nominatim's `x1,y1,x2,y2`) with `bounded=1`, and `limit=1`
 * because only the first result is used. The text is URL-encoded and never stored.
 */
export function buildNominatimUrl(text: string, bbox: Bbox): string {
  const [west, south, east, north] = bbox
  const params = new URLSearchParams({
    format: 'jsonv2',
    limit: '1',
    bounded: '1',
    viewbox: `${west},${north},${east},${south}`,
    q: text,
  })
  return `${NOMINATIM_SEARCH_URL}?${params.toString()}`
}

/** Parse one Nominatim coordinate (jsonv2 sends strings) to a finite number within `limit`. */
function coordinate(value: unknown, limit: number): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  if (typeof value === 'string' && value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null
}

/**
 * Classify a Nominatim response by HTTP status and parsed JSON body:
 * - 429 → `rate-limited`;
 * - 200 with an empty array → `no-results`;
 * - 200 with an array whose first item has valid `lon`/`lat` → `result` at `[lon, lat]`;
 * - any other status, or a 200 body that is not an array or whose first item lacks valid
 *   coordinates → `unreachable`.
 */
export function classifyNominatimResponse(status: number, body: unknown): SearchOutcome {
  if (status === 429) return { kind: 'rate-limited' }
  if (status !== 200 || !Array.isArray(body)) return { kind: 'unreachable' }
  if (body.length === 0) return { kind: 'no-results' }

  const first: unknown = body[0]
  if (typeof first !== 'object' || first === null) return { kind: 'unreachable' }
  const { lon, lat } = first as { lon?: unknown; lat?: unknown }
  const lng = coordinate(lon, 180)
  const latN = coordinate(lat, 90)
  if (lng === null || latN === null) return { kind: 'unreachable' }
  return { kind: 'result', lngLat: [lng, latN] }
}

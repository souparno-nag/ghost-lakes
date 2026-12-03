// Ghost-map task 6.2: example tests for the pure Nominatim URL builder and response classifier.
// Requirements 3.1, 3.5, 3.6, 3.10.
import { describe, expect, it } from 'vitest'
import {
  NOMINATIM_SEARCH_URL,
  buildNominatimUrl,
  classifyNominatimResponse,
  type Bbox,
} from '../src/lib/search.ts'

// Bengaluru City_Config bbox, [west, south, east, north].
const BBOX: Bbox = [77.45, 12.83, 77.79, 13.15]

describe('buildNominatimUrl', () => {
  const url = new URL(buildNominatimUrl('MG Road', BBOX))
  const params = url.searchParams

  it('targets the Nominatim search endpoint', () => {
    expect(`${url.origin}${url.pathname}`).toBe(NOMINATIM_SEARCH_URL)
  })

  it('sets viewbox as west,north,east,south from the bbox', () => {
    expect(params.get('viewbox')).toBe('77.45,13.15,77.79,12.83')
  })

  it('bounds results to the viewbox and asks for one jsonv2 result', () => {
    expect(params.get('bounded')).toBe('1')
    expect(params.get('limit')).toBe('1')
    expect(params.get('format')).toBe('jsonv2')
  })

  it('URL-encodes the search text', () => {
    const text = '12th Main & 80 Feet Rd, Indiranagar #2 ಬೆಂಗಳೂರು'
    const raw = buildNominatimUrl(text, BBOX)
    expect(new URL(raw).searchParams.get('q')).toBe(text)
    // Reserved characters must not appear literally in the query string.
    const query = raw.slice(raw.indexOf('?') + 1)
    expect(query).not.toMatch(/[ #ಬ]/)
    expect(query.split('&').filter((p) => p.startsWith('q='))).toHaveLength(1)
  })
})

describe('classifyNominatimResponse', () => {
  it('returns the first result as [lng, lat] for a one-result 200', () => {
    const body = [{ lat: '12.9756', lon: '77.6050', display_name: 'MG Road' }]
    expect(classifyNominatimResponse(200, body)).toEqual({
      kind: 'result',
      lngLat: [77.605, 12.9756],
    })
  })

  it('returns no-results for an empty 200', () => {
    expect(classifyNominatimResponse(200, [])).toEqual({ kind: 'no-results' })
  })

  it('returns rate-limited for a 429', () => {
    expect(classifyNominatimResponse(429, null)).toEqual({ kind: 'rate-limited' })
  })

  it('returns unreachable for a 500', () => {
    expect(classifyNominatimResponse(500, [])).toEqual({ kind: 'unreachable' })
  })

  it.each([
    ['an object instead of an array', { lat: '12.97', lon: '77.6' }],
    ['null', null],
    ['a string', '<html>error</html>'],
    ['a non-object first item', ['MG Road']],
    ['missing coordinates', [{ display_name: 'MG Road' }]],
    ['blank coordinates', [{ lat: '', lon: ' ' }]],
    ['non-numeric coordinates', [{ lat: 'north', lon: 'east' }]],
    ['out-of-range coordinates', [{ lat: '91', lon: '77.6' }]],
  ])('returns unreachable for a malformed 200 body: %s', (_label, body) => {
    expect(classifyNominatimResponse(200, body)).toEqual({ kind: 'unreachable' })
  })
})

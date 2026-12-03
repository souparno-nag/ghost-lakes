// Deterministic output serialisation (Requirements 4.7, 11.5 to 11.7). Pure: no IO.
// `roundNumber` was added early (task 7.6) because the statistics need it for
// `shareWithin100m` (10.4); `stableStringify`, `KEY_ORDERS` and `sortFeatures` were added by task 9.1.
//
// Decisions:
// - Every output file has a declared shape (`KEY_ORDERS`). `stableStringify` writes object keys in
//   the declared order, whatever order the input object has, so output never depends on how an
//   object was built.
// - Unknown keys throw. A key the shape does not list, or a listed key that is missing (undefined),
//   is a programmer error (schema drift between a converter and this file), so the build crashes
//   instead of silently dropping, reordering or inventing a field.
// - Coordinates are rounded here. A `coordinates` shape rounds every number in the nested arrays to
//   7 dp with `roundNumber` (4.7). Lake and coverage geometry is already rounded by
//   `geometry.roundCoords` (rounding again changes nothing), and overlay corners, which `config.ts`
//   leaves unrounded, reach 7 dp in `overlays.json` through the same rule. One rule in one place
//   covers every output coordinate.
// - `-0` is written as `0` everywhere, and a non-finite number throws (JSON.stringify would write
//   `null` without telling anyone).

/** The most decimals `roundNumber` accepts; beyond this a double cannot hold the digits. */
const MAX_DECIMALS = 15

/** Decimal places of every output coordinate (Requirement 4.7). */
export const COORDINATE_DECIMALS = 7

/**
 * `x` rounded to `decimals` decimal places, the same way on every machine.
 *
 * The rule: take the shortest decimal string JavaScript prints for `x` (the digits a reader sees,
 * e.g. `0.285`), round it half away from zero at `decimals` places, and read the result back as a
 * number. So `0.285` gives `0.29`, `1.005` gives `1.01` and `-0.285` gives `-0.29`, where
 * `Math.round(x * 100) / 100` and `x.toFixed(2)` both give `0.28` and `1` (they round the binary
 * value 0.28499999999999998 instead of 0.285). The shift by `10^decimals` is done on the decimal
 * exponent of the string, not by multiplying, so no float error is added. ECMAScript fixes the
 * shortest-string output exactly, so the result does not depend on the machine.
 *
 * A result of zero is always `0`, never `-0` (e.g. `-0.001` to 2 dp gives `0`).
 *
 * Throws a RangeError when `x` is not finite or `decimals` is not an integer in 0..15.
 */
export function roundNumber(x: number, decimals: number): number {
  if (!Number.isFinite(x)) throw new RangeError(`roundNumber: ${x} is not a finite number`)
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_DECIMALS) {
    throw new RangeError(`roundNumber: decimals must be an integer in 0..${MAX_DECIMALS}, got ${decimals}`)
  }
  // Math.round on a non-negative value rounds halves up, which is away from zero here.
  const magnitude = shiftDecimal(Math.round(shiftDecimal(Math.abs(x), decimals)), -decimals)
  const rounded = x < 0 ? -magnitude : magnitude
  // -0 === 0, so this also turns -0 into 0.
  return rounded === 0 ? 0 : rounded
}

/** `x × 10^places`, done by editing the exponent of `x`'s shortest decimal string. `x` ≥ 0. */
function shiftDecimal(x: number, places: number): number {
  // String(x) is e.g. "0.285", "1e-7" or "1.5e+21"; split off any exponent and add `places` to it.
  const [mantissa, exponent = '0'] = String(x).split('e')
  return Number(`${mantissa}e${Number(exponent) + places}`)
}

// ---------------------------------------------------------------------------
// Shapes and key orders.

/**
 * The declared shape of a JSON value, which `stableStringify` follows:
 *
 * - `'scalar'`: a string, finite number, boolean or null, written as is (`-0` as `0`).
 * - `'coordinates'`: a GeoJSON `coordinates` member, i.e. a number or nested arrays of numbers
 *   at any depth; every number is rounded to 7 dp. `null` is allowed (a pending overlay has no
 *   corners).
 * - `{ object: [[key, shape], ...] }`: an object with exactly these keys, written in this order.
 * - `{ array: shape }`: an array whose every item has `shape`; item order is kept.
 * - `{ nullable: shape }`: `null`, or a value of `shape`.
 */
export type KeyOrder =
  | 'scalar'
  | 'coordinates'
  | { readonly object: readonly (readonly [key: string, shape: KeyOrder])[] }
  | { readonly array: KeyOrder }
  | { readonly nullable: KeyOrder }

/** `type`, `coordinates`: every geometry written here (Point, LineString, Polygon, MultiPolygon). */
const GEOMETRY: KeyOrder = { object: [['type', 'scalar'], ['coordinates', 'coordinates']] }

/** A FeatureCollection whose Features have the given property keys, in that order. */
function featureCollection(propertyKeys: readonly string[]): KeyOrder {
  return {
    object: [
      ['type', 'scalar'],
      [
        'features',
        {
          array: {
            object: [
              ['type', 'scalar'],
              ['properties', { object: propertyKeys.map((k) => [k, 'scalar'] as const) }],
              ['geometry', GEOMETRY],
            ],
          },
        },
      ],
    ],
  }
}

/**
 * The shape and key order of each Output_File (Requirements 2, 7.1, 9, 10, 11.1, 15.1, 16.1).
 * Property orders match `LakeProperties`, `CoverageProperties`, `FloodPointProperties`,
 * `DrainProperties`, `OverlayResult` and `CityStats`.
 */
export const KEY_ORDERS = {
  /** `overlays.json`: `OverlayResult[]`. `coordinates` is TL, TR, BR, BL or null. */
  overlays: {
    array: {
      object: [
        ['id', 'scalar'],
        ['available', 'scalar'],
        ['image', 'scalar'],
        ['coordinates', 'coordinates'],
        ['alignmentRmsM', 'scalar'],
      ],
    },
  },
  /** `lakes.geojson`. */
  lakes: featureCollection(['id', 'name', 'sourceMap', 'sourceYear', 'confidence', 'areaM2', 'existsToday']),
  /** `coverage.geojson`. */
  coverage: featureCollection(['sourceMap', 'sourceYear']),
  /** `flood-points.geojson`. */
  floodPoints: featureCollection(['id', 'label', 'source', 'sourceYear', 'nearestLakeId', 'distanceToLakeM']),
  /** `drains.geojson`. */
  drains: featureCollection(['id', 'kind', 'source']),
  /** `stats.json`: `CityStats`, with no generation timestamp (11.6). */
  stats: {
    object: [
      ['lakesTraced', 'scalar'],
      ['floodPoints', 'scalar'],
      ['floodPointsWithin100m', 'scalar'],
      ['shareWithin100m', 'scalar'],
      ['headlineAvailable', 'scalar'],
      ['method', 'scalar'],
      [
        'sources',
        {
          array: {
            object: [
              ['title', 'scalar'],
              ['source', 'scalar'],
              ['license', 'scalar'],
              ['year', 'scalar'],
            ],
          },
        },
      ],
    ],
  },
} as const satisfies Record<string, KeyOrder>

/**
 * `value` as JSON text following `keyOrder`: keys in the declared order (independent of the
 * input's key order), coordinates rounded to 7 dp, `-0` written as `0`, 2-space indent and one
 * trailing newline. The same value always gives the same bytes; there are no timestamps or random
 * values (11.5 to 11.7). The input is not changed.
 *
 * Throws a TypeError, naming the JSON path (e.g. `$.features[3].properties.areaM2`), when the
 * value does not match the shape: an unknown key, a missing or undefined key, a wrong kind of
 * value, or a non-finite number.
 */
export function stableStringify(value: unknown, keyOrder: KeyOrder): string {
  return `${JSON.stringify(normalise(value, keyOrder, '$'), null, 2)}\n`
}

/** A plain copy of `value` built in the declared key order, ready for JSON.stringify. */
function normalise(value: unknown, shape: KeyOrder, path: string): unknown {
  if (shape === 'scalar') return scalar(value, path)
  if (shape === 'coordinates') return value === null ? null : coordinates(value, path)
  if ('nullable' in shape) return value === null ? null : normalise(value, shape.nullable, path)
  if ('array' in shape) {
    if (!Array.isArray(value)) throw mismatch(path, 'a list', value)
    return value.map((item, i) => normalise(item, shape.array, `${path}[${i}]`))
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw mismatch(path, 'an object', value)
  const record = value as Record<string, unknown>
  const declared = new Set(shape.object.map(([key]) => key))
  for (const key of Object.keys(record)) {
    if (!declared.has(key)) throw new TypeError(`stableStringify: ${path} has the undeclared key "${key}"`)
  }
  const out: Record<string, unknown> = {}
  for (const [key, inner] of shape.object) {
    // Integer-like keys would be moved to the front by JavaScript's own key order.
    if (/^(0|[1-9]\d*)$/.test(key)) throw new TypeError(`stableStringify: shape key "${key}" at ${path} is integer-like`)
    if (record[key] === undefined) throw new TypeError(`stableStringify: ${path} is missing the key "${key}"`)
    out[key] = normalise(record[key], inner, `${path}.${key}`)
  }
  return out
}

function scalar(value: unknown, path: string): string | number | boolean | null {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw mismatch(path, 'a finite number', value)
    return value === 0 ? 0 : value
  }
  throw mismatch(path, 'a string, number, true/false or null', value)
}

function coordinates(value: unknown, path: string): unknown {
  if (Array.isArray(value)) return value.map((item, i) => coordinates(item, `${path}[${i}]`))
  if (typeof value === 'number' && Number.isFinite(value)) return roundNumber(value, COORDINATE_DECIMALS)
  throw mismatch(path, 'a finite number or a list of coordinates', value)
}

function mismatch(path: string, expected: string, found: unknown): TypeError {
  const shown = found === undefined ? 'undefined' : (JSON.stringify(found) ?? String(found))
  const short = shown.length > 60 ? `${shown.slice(0, 60)}…` : shown
  return new TypeError(`stableStringify: ${path} must be ${expected}, found ${short}`)
}

// ---------------------------------------------------------------------------
// Feature order.

/** One part of a sort key: numbers compare numerically, strings by UTF-16 code unit (no locale). */
export type SortKeyPart = string | number

/**
 * A copy of `features` sorted by `keyFn`, compared part by part: numbers numerically, strings in
 * UTF-16 code-unit order, so the result does not depend on the locale or the input order. Parts
 * at the same position must have the same type.
 *
 * Throws a RangeError when two features have equal keys, because their order would then come from
 * the input order (e.g. two lakes with the same id). The input is not changed.
 */
export function sortFeatures<T>(features: readonly T[], keyFn: (feature: T) => readonly SortKeyPart[]): T[] {
  const keyed = features.map((feature) => ({ feature, key: keyFn(feature) }))
  keyed.sort((x, y) => {
    const c = compareKeys(x.key, y.key)
    if (c === 0) throw new RangeError(`sortFeatures: two features share the sort key ${JSON.stringify(x.key)}`)
    return c
  })
  return keyed.map((k) => k.feature)
}

function compareKeys(x: readonly SortKeyPart[], y: readonly SortKeyPart[]): number {
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const a = x[i]
    const b = y[i]
    if (typeof a !== typeof b) throw new TypeError(`sortFeatures: key part ${i} mixes ${typeof a} and ${typeof b}`)
    if (a < b) return -1
    if (a > b) return 1
  }
  return x.length - y.length
}

/** Sort keys for output features, read from their written properties (3.11, 15.1, 16.1). */
export const FEATURE_SORT_KEYS = {
  /** `lakes.geojson`: ascending `sourceYear`, then `id` (Requirement 3.11). */
  lakes: (f: { properties: { sourceYear: number; id: string } }): SortKeyPart[] => [f.properties.sourceYear, f.properties.id],
  /** `flood-points.geojson`: by `id`. */
  floodPoints: (f: { properties: { id: string } }): SortKeyPart[] => [f.properties.id],
  /** `drains.geojson`: by `id`. */
  drains: (f: { properties: { id: string } }): SortKeyPart[] => [f.properties.id],
} as const

// Deterministic number handling for output files (Requirements 11.5 to 11.7). Pure: no IO.
// Task 9.1 adds `stableStringify` and `sortFeatures` to this module; `roundNumber` was added
// early (task 7.6) because the statistics need it for `shareWithin100m` (10.4).

/** The most decimals `roundNumber` accepts; beyond this a double cannot hold the digits. */
const MAX_DECIMALS = 15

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

// Feature: ghost-map, Property 2: Every system state is usable
//
// For all city names and earliest-available-overlay years (or none), and for every one of the
// nine System_States in `src/content/states.ts`, the State_Copy is non-empty and contains no
// unfilled template placeholder, and every state except `loading` offers at least one Next_Action.
//
// Generated contexts are seeded with the real inputs: the `name` of every `src/cities/*.json`
// (the `_template.json` scaffold is skipped) and the Earliest_Available_Overlay year of every
// `public/data/*/overlays.json`, joined to its City_Config `oldMaps`.
//
// **Validates: Requirements 10.1, 10.3, 10.4, 10.7, 10.17, 13.4**
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { CityConfig, OverlayResult } from '../src/cities/types.ts'
import { SYSTEM_STATE_IDS, systemState, type StateContext } from '../src/content/states.ts'
import { earliestAvailableOverlayYear } from '../src/features/time-slider/steps.ts'

const ROOT = join(import.meta.dirname, '..')
const CITIES_DIR = join(ROOT, 'src', 'cities')

const realCities: CityConfig[] = readdirSync(CITIES_DIR)
  .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
  .map((f) => JSON.parse(readFileSync(join(CITIES_DIR, f), 'utf8')) as CityConfig)

const realCityNames = realCities.map((c) => c.name)

const realOverlayYears: (number | null)[] = realCities.flatMap((city) => {
  const file = join(ROOT, 'public', city.dataPath, 'overlays.json')
  if (!existsSync(file)) return []
  const overlays = JSON.parse(readFileSync(file, 'utf8')) as OverlayResult[]
  return [earliestAvailableOverlayYear(overlays, city.oldMaps)]
})

/** Any non-blank city name, mixed with the real City_Config names. */
const cityNameArb = fc.oneof(
  fc.constantFrom(...realCityNames),
  fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim().length > 0),
)

/** A plausible old-map year, none, or a real Earliest_Available_Overlay year. */
const yearArb = fc.oneof(
  fc.constantFrom(...realOverlayYears, null),
  fc.integer({ min: 1500, max: 2100 }),
  fc.constant(null),
)

const contextArb: fc.Arbitrary<StateContext> = fc.record({
  cityName: cityNameArb,
  oldestOverlayYear: yearArb,
})

/** A leftover `{…}` or `${…}` template placeholder. */
const PLACEHOLDER = /\$?\{[^}]*\}/

describe('Property 2: every system state is usable', () => {
  it('has real seeds to draw from', () => {
    expect(realCityNames.length).toBeGreaterThan(0)
    expect(realOverlayYears.length).toBeGreaterThan(0)
  })

  it('gives non-empty, fully filled copy and, except loading, a next action', () => {
    fc.assert(
      fc.property(contextArb, fc.constantFrom(...SYSTEM_STATE_IDS), (ctx, id) => {
        const view = systemState(id, ctx)
        expect(view.id).toBe(id)
        expect(view.copy.trim().length).toBeGreaterThan(0)
        // Only check the template, not text the generated city name brings in itself.
        const template = view.copy.split(ctx.cityName).join('')
        expect(template).not.toMatch(PLACEHOLDER)
        expect(template).not.toMatch(/\bundefined\b|\bnull\b|\bNaN\b/)
        if (id === 'loading') {
          expect(view.nextActions).toEqual([])
        } else {
          expect(view.nextActions.length).toBeGreaterThanOrEqual(1)
        }
      }),
      { numRuns: 200 },
    )
  })
})

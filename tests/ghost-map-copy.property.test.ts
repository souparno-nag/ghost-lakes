// Feature: ghost-map, Property 3: No app copy alarms the reader
//
// For all city names, no Verdict label, no Result_Card string and no State_Copy contains any
// Banned_Phrase ("will flood", "unsafe", "illegal", "encroach"), with State_Copy built from the
// `name` of every City_Config in `src/cities/` (the `_template.json` scaffold is skipped).
//
// Generated city names never contain a Banned_Phrase themselves: the property is about the copy
// the app writes, not about text a City_Config brings in. The real City_Config names are checked
// as they are. Result_Card models are built from the real traced lakes and `oldMaps` of every
// city, crossed with every confidence, present-day status, verdict kind and distance.
//
// **Validates: Requirements 11.1, 13.5**
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import fc from 'fast-check'
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import { describe, expect, it } from 'vitest'
import type { CityConfig, OldMapOverlay } from '../src/cities/types.ts'
import { SYSTEM_STATE_IDS, systemState } from '../src/content/states.ts'
import { formatResultCard, type ResultCardModel } from '../src/features/result-card/format.ts'
import type { CityLake } from '../src/lib/data.ts'
import type { PlaceEvaluation } from '../src/lib/evaluate.ts'
import { verdictFor } from '../src/lib/verdict.ts'

const BANNED = /will flood|unsafe|illegal|encroach/i

const ROOT = join(import.meta.dirname, '..')
const CITIES_DIR = join(ROOT, 'src', 'cities')
const realCities: CityConfig[] = readdirSync(CITIES_DIR)
  .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
  .map((f) => JSON.parse(readFileSync(join(CITIES_DIR, f), 'utf8')) as CityConfig)
const realCityNames = realCities.map((c) => c.name)

type LakeProps = Omit<CityLake, 'geometry'>
/** Every real traced lake (props + geometry) paired with its city's `oldMaps`. */
const realLakes: { lake: CityLake; oldMaps: OldMapOverlay[] }[] = realCities.flatMap((city) => {
  const file = join(ROOT, 'public', city.dataPath, 'lakes.geojson')
  if (!existsSync(file)) return []
  const fcol = JSON.parse(readFileSync(file, 'utf8')) as FeatureCollection<Polygon | MultiPolygon, LakeProps>
  return fcol.features.map((f) => ({ lake: { ...f.properties, geometry: f.geometry }, oldMaps: city.oldMaps }))
})

/** Any non-blank city name free of Banned_Phrases, mixed with the real City_Config names. */
const cityNameArb = fc.oneof(
  fc.constantFrom(...realCityNames),
  fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim().length > 0 && !BANNED.test(s)),
)
const yearArb = fc.oneof(fc.integer({ min: 1500, max: 2100 }), fc.constant(null))

/** A place evaluation for a real lake with any confidence, present-day status and verdict input. */
const evaluationArb = fc
  .record({
    pick: fc.constantFrom(...realLakes),
    confidence: fc.constantFrom<CityLake['confidence']>('high', 'medium', 'low'),
    existsToday: fc.boolean(),
    nameless: fc.boolean(),
    unknownSourceMap: fc.boolean(),
    inCoverage: fc.boolean(),
    distanceM: fc.oneof(fc.constant(0), fc.double({ min: 0, max: 50_000, noNaN: true })),
    noLakes: fc.boolean(),
  })
  .map(({ pick, confidence, existsToday, nameless, unknownSourceMap, inCoverage, distanceM, noLakes }) => {
    const lake: CityLake = {
      ...pick.lake,
      confidence,
      existsToday,
      name: nameless ? null : pick.lake.name,
      sourceMap: unknownSourceMap ? 'no-such-map' : pick.lake.sourceMap,
    }
    const d = noLakes ? null : distanceM
    const evaluation: PlaceEvaluation<CityLake> = {
      inBbox: true,
      inCoverage,
      distanceM: d,
      nearest: d === null ? null : { lake, distanceM: d },
      verdict: verdictFor({ inCoverage, distanceM: d }),
    }
    return { evaluation, oldMaps: pick.oldMaps }
  })

function cardStrings(model: ResultCardModel | null): string[] {
  if (!model) return []
  const out = [model.label]
  if (model.detailText) out.push(model.detailText)
  if (model.alignmentNote) out.push(model.alignmentNote)
  if (model.lake) {
    out.push(model.lake.name, model.lake.sourceMapTitle, String(model.lake.sourceYear))
    out.push(model.lake.confidenceText, model.lake.todayText)
  }
  return out
}

describe('Property 3: no app copy alarms the reader', () => {
  it('has real seeds to draw from', () => {
    expect(realCityNames.length).toBeGreaterThan(0)
    expect(realLakes.length).toBeGreaterThan(0)
  })

  it('keeps every verdict label, result-card string and state copy free of banned phrases', () => {
    fc.assert(
      fc.property(cityNameArb, yearArb, evaluationArb, (cityName, oldestOverlayYear, { evaluation, oldMaps }) => {
        const texts: string[] = [evaluation.verdict.label]
        if (evaluation.verdict.distanceText) texts.push(evaluation.verdict.distanceText)
        texts.push(...cardStrings(formatResultCard(evaluation, oldMaps)))
        for (const id of SYSTEM_STATE_IDS) {
          const view = systemState(id, { cityName, oldestOverlayYear })
          texts.push(view.copy)
          for (const action of view.nextActions) if (action.kind === 'link') texts.push(action.label)
        }
        for (const text of texts) expect(text).not.toMatch(BANNED)
      }),
      { numRuns: 200 },
    )
  })
})

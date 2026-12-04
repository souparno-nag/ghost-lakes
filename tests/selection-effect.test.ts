import { describe, expect, it } from 'vitest'
import type { CityLake } from '../src/lib/data.ts'
import { selectionEffectFor } from '../src/map/selectionEffect.ts'

const lake: CityLake = {
  id: 'lake-a',
  name: 'Example Tank',
  sourceMap: 'old',
  sourceYear: 1914,
  confidence: 'high',
  areaM2: 1,
  existsToday: false,
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [77, 12],
        [77.01, 12],
        [77.01, 12.01],
        [77, 12.01],
        [77, 12],
      ],
    ],
  },
}

describe('selectionEffectFor', () => {
  it('uses the supplied evaluated lake and display label, ending on its boundary', () => {
    const effect = selectionEffectFor([77.02, 12.005], lake, 'about 100 m')
    expect(effect?.origin).toEqual([77.02, 12.005])
    expect(effect?.label).toBe('about 100 m')
    expect(effect?.lakeEdge[0]).toBeCloseTo(77.01, 6)
    expect(effect?.lakeEdge[1]).toBeCloseTo(12.005, 3)
  })

  it('draws nothing when no evaluated nearest lake or existing label is available', () => {
    expect(selectionEffectFor([77.02, 12.005], null, 'about 100 m')).toBeNull()
    expect(selectionEffectFor([77.02, 12.005], lake, null)).toBeNull()
  })
})

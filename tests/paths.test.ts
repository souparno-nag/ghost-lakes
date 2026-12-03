import { describe, expect, it } from 'vitest'
import {
  OUTPUT_ROOT,
  bakDir,
  outputDir,
  planRecovery,
  tmpDir,
  webImageFileName,
  webImagePath,
  type RecoveryAction,
  type RecoveryState,
} from '../scripts/lib/paths.ts'

// Requirements 1.8, 5.9, 11.4. Pure functions; nothing here touches the file system.

describe('path builders', () => {
  it('build the bangalore paths', () => {
    expect(OUTPUT_ROOT).toBe('public/data')
    expect(outputDir('bangalore')).toBe('public/data/bangalore')
    expect(tmpDir('bangalore')).toBe('public/data/.tmp-bangalore')
    expect(bakDir('bangalore')).toBe('public/data/.bak-bangalore')
    expect(webImageFileName('blr-1914')).toBe('oldmap-blr-1914.jpg')
    expect(webImagePath('bangalore', 'blr-1914')).toBe('data/bangalore/oldmap-blr-1914.jpg')
  })

  it('keep the staging folders as siblings of the city folder', () => {
    const parent = (p: string) => p.slice(0, p.lastIndexOf('/'))
    expect(parent(tmpDir('bangalore'))).toBe(parent(outputDir('bangalore')))
    expect(parent(bakDir('bangalore'))).toBe(parent(outputDir('bangalore')))
  })

  const badIds = ['', '..', '.', '.tmp', 'a/b', 'a\\b', 'a\0b']

  it.each(badIds)('reject the city id %j with a RangeError', (id) => {
    expect(() => outputDir(id)).toThrow(RangeError)
    expect(() => tmpDir(id)).toThrow(RangeError)
    expect(() => bakDir(id)).toThrow(RangeError)
    expect(() => webImagePath(id, 'blr-1914')).toThrow(RangeError)
  })

  it.each(badIds)('reject the map id %j with a RangeError', (id) => {
    expect(() => webImageFileName(id)).toThrow(RangeError)
    expect(() => webImagePath('bangalore', id)).toThrow(RangeError)
  })
})

describe('planRecovery', () => {
  const DELETE_TMP: RecoveryAction = { kind: 'delete-tmp' }
  const RESTORE_BAK: RecoveryAction = { kind: 'restore-bak' }
  const DELETE_BAK: RecoveryAction = { kind: 'delete-bak' }

  const cases: [RecoveryState, RecoveryAction[]][] = [
    [{ tmpExists: false, bakExists: false, cityExists: false }, []],
    [{ tmpExists: false, bakExists: false, cityExists: true }, []],
    [{ tmpExists: false, bakExists: true, cityExists: false }, [RESTORE_BAK]],
    [{ tmpExists: false, bakExists: true, cityExists: true }, [DELETE_BAK]],
    [{ tmpExists: true, bakExists: false, cityExists: false }, [DELETE_TMP]],
    [{ tmpExists: true, bakExists: false, cityExists: true }, [DELETE_TMP]],
    [{ tmpExists: true, bakExists: true, cityExists: false }, [DELETE_TMP, RESTORE_BAK]],
    [{ tmpExists: true, bakExists: true, cityExists: true }, [DELETE_TMP, DELETE_BAK]],
  ]

  it.each(cases)('plans %j as %j', (state, expected) => {
    expect(planRecovery(state)).toEqual(expected)
  })

  it('covers all 8 flag combinations', () => {
    const seen = new Set(cases.map(([s]) => `${s.tmpExists}${s.bakExists}${s.cityExists}`))
    expect(seen.size).toBe(8)
  })
})

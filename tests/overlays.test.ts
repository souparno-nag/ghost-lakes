// Unit tests for overlay classification and the corner bbox check (task 2.6).
// Inline objects only: no reads from src/cities/, data/traced/ or data/raw/.
// Positions are [lng, lat]; bbox is [west, south, east, north].

import { describe, expect, it } from 'vitest'
import {
  classifyOverlay,
  cornersInBbox,
  OVERLAY_FILE_FIELDS,
  type OverlayClassification,
  type OverlayFileField,
  overlayInputFiles,
  requireAvailableOverlay,
} from '../scripts/lib/config.ts'
import { hasErrors, type IssueContext } from '../scripts/lib/result.ts'
import type { BBox, OldMapOverlay } from '../scripts/lib/types.ts'
import type { Corners } from '../scripts/lib/worldfile.ts'

const CITY = 'testville'
const CONFIG_FILE = 'src/cities/testville.json'
const WORLD_FILE = 'data/raw/testville/testville-1914.wld'

function makeOverlay(overrides: Partial<OldMapOverlay> = {}): OldMapOverlay {
  return {
    id: 'tv-1914',
    title: 'Testville city map, 1914',
    year: 1914,
    scale: '1:50,000',
    source: 'https://example.org/testville-1914',
    license: 'Public domain',
    imageFile: 'data/raw/testville/testville-1914.jpg',
    worldFile: WORLD_FILE,
    controlPointFile: 'data/raw/testville/testville-1914.jpg.points',
    lakesFile: 'data/traced/testville/lakes-1914.geojson',
    coverageFile: 'data/traced/testville/coverage-1914.geojson',
    ...overrides,
  }
}

/** A second overlay whose five paths differ from `makeOverlay()`'s. */
function makeOverlay1955(): OldMapOverlay {
  return makeOverlay({
    id: 'tv-1955',
    title: 'Testville AMS sheet, 1955',
    year: 1955,
    imageFile: 'data/raw/testville/ams-1955.jpg',
    worldFile: 'data/raw/testville/ams-1955.wld',
    controlPointFile: 'data/raw/testville/ams-1955.jpg.points',
    lakesFile: 'data/traced/testville/lakes-1955.geojson',
    coverageFile: 'data/traced/testville/coverage-1955.geojson',
  })
}

/** The set of existing paths when exactly the listed fields' files exist. */
function existingFor(overlay: OldMapOverlay, fields: readonly OverlayFileField[]): Set<string> {
  return new Set(fields.map((field) => overlay[field]))
}

const ALL_FIELDS = OVERLAY_FILE_FIELDS

describe('overlayInputFiles', () => {
  it('lists the five input paths in OVERLAY_FILE_FIELDS order', () => {
    const o = makeOverlay()
    expect(overlayInputFiles(o)).toEqual([
      o.imageFile,
      o.worldFile,
      o.controlPointFile,
      o.lakesFile,
      o.coverageFile,
    ])
  })
})

describe('classifyOverlay: all files present (2.1)', () => {
  it('classifies the overlay as available with no issues', () => {
    const o = makeOverlay()
    const c = classifyOverlay(o, new Set(overlayInputFiles(o)), CITY)
    expect(c.kind).toBe('available')
    expect(c.overlay).toBe(o)
    expect(c.issues).toEqual([])
  })

  it('ignores existing paths that belong to other overlays', () => {
    const o = makeOverlay()
    const existing = new Set([...overlayInputFiles(o), ...overlayInputFiles(makeOverlay1955())])
    expect(classifyOverlay(o, existing, CITY).kind).toBe('available')
  })
})

describe('classifyOverlay: no files present (2.2)', () => {
  it('classifies the overlay as pending with one Warning naming it', () => {
    const o = makeOverlay1955()
    const c = classifyOverlay(o, new Set(), CITY)
    expect(c.kind).toBe('pending')
    expect(c.issues).toHaveLength(1)
    const [issue] = c.issues
    expect(issue.severity).toBe('warning')
    expect(issue.rule).toBe('2.2')
    expect(issue.cityId).toBe(CITY)
    expect(issue.message).toContain('"tv-1955"')
    expect(issue.message).toContain('1955')
    expect(hasErrors(c.issues)).toBe(false)
  })

  it('stays pending when only another overlay’s files exist', () => {
    const o = makeOverlay1955()
    const c = classifyOverlay(o, new Set(overlayInputFiles(makeOverlay())), CITY)
    expect(c.kind).toBe('pending')
  })
})

describe('classifyOverlay: some files present (2.3)', () => {
  it('lists exactly the missing files, in field order, in the result and the error', () => {
    const o = makeOverlay()
    const present: OverlayFileField[] = ['imageFile', 'lakesFile']
    const absent: OverlayFileField[] = ['worldFile', 'controlPointFile', 'coverageFile']
    const c = classifyOverlay(o, existingFor(o, present), CITY)

    expect(c.kind).toBe('partial')
    if (c.kind !== 'partial') return
    expect(c.missing).toEqual(absent.map((field) => o[field]))

    expect(c.issues).toHaveLength(1)
    const [issue] = c.issues
    expect(issue.severity).toBe('error')
    expect(issue.rule).toBe('2.3')
    expect(issue.cityId).toBe(CITY)
    expect(issue.message).toContain('"tv-1914"')
    for (const field of absent) expect(issue.message).toContain(`${field} (${o[field]})`)
    // Paths overlap as prefixes (".jpg" and ".jpg.points"), so check by field label.
    for (const field of present) expect(issue.message).not.toContain(`${field} (`)
  })

  it.each(ALL_FIELDS.map((field) => [field]))('reports only %s when it is the one file missing', (field) => {
    const o = makeOverlay()
    const c = classifyOverlay(o, existingFor(o, ALL_FIELDS.filter((f) => f !== field)), CITY)
    expect(c.kind).toBe('partial')
    if (c.kind !== 'partial') return
    expect(c.missing).toEqual([o[field]])
    expect(c.issues.map((i) => i.rule)).toEqual(['2.3'])
    expect(c.issues[0].message).toContain(`${field} (${o[field]})`)
  })

  it('treats a path written differently from the config as missing (exact match)', () => {
    const o = makeOverlay()
    const existing = new Set([...overlayInputFiles(o).slice(1), `./${o.imageFile}`])
    const c = classifyOverlay(o, existing, CITY)
    expect(c.kind).toBe('partial')
    if (c.kind !== 'partial') return
    expect(c.missing).toEqual([o.imageFile])
  })
})

describe('requireAvailableOverlay (2.4)', () => {
  const ctx: IssueContext = { cityId: CITY, file: CONFIG_FILE }

  const available = (): OverlayClassification => {
    const o = makeOverlay()
    return classifyOverlay(o, new Set(overlayInputFiles(o)), CITY)
  }
  const pending = (): OverlayClassification => classifyOverlay(makeOverlay1955(), new Set(), CITY)
  const partial = (): OverlayClassification => {
    const o = makeOverlay()
    return classifyOverlay(o, existingFor(o, ['imageFile']), CITY)
  }

  it('returns no issues when at least one overlay is available', () => {
    expect(requireAvailableOverlay([pending(), available()], ctx)).toEqual([])
  })

  it('reports one error naming each overlay and its kind when none is available', () => {
    const issues = requireAvailableOverlay([partial(), pending()], ctx)
    expect(issues).toHaveLength(1)
    const [issue] = issues
    expect(issue.severity).toBe('error')
    expect(issue.rule).toBe('2.4')
    expect(issue.cityId).toBe(CITY)
    expect(issue.file).toBe(CONFIG_FILE)
    expect(issue.message).toContain('"tv-1914" (partial)')
    expect(issue.message).toContain('"tv-1955" (pending)')
  })

  it('reports one error when the city config lists no overlays', () => {
    const issues = requireAvailableOverlay([], ctx)
    expect(issues).toHaveLength(1)
    const [issue] = issues
    expect(issue.severity).toBe('error')
    expect(issue.rule).toBe('2.4')
    expect(issue.file).toBe(CONFIG_FILE)
    expect(issue.message).toContain('lists no old-map overlays')
  })
})

describe('cornersInBbox (5.7)', () => {
  const ctx: IssueContext = { cityId: CITY, file: WORLD_FILE }
  const BBOX: BBox = [77.45, 12.83, 77.79, 13.15]
  // The 1914 Bangalore corners (TL, TR, BR, BL) from the design's worked example, typed inline.
  const CORNERS: Corners = [
    [77.5612264, 12.9995215],
    [77.6275012, 13.0097908],
    [77.6363758, 12.9525168],
    [77.5701009, 12.9422476],
  ]

  it('returns no issues when all four corners are inside the bbox', () => {
    expect(cornersInBbox(CORNERS, BBOX, ctx)).toEqual([])
  })

  it('reports an error naming the corner that lies outside', () => {
    const corners: Corners = [CORNERS[0], CORNERS[1], [77.8, 12.9525168], CORNERS[3]]
    const issues = cornersInBbox(corners, BBOX, ctx)
    expect(issues).toHaveLength(1)
    const [issue] = issues
    expect(issue.severity).toBe('error')
    expect(issue.rule).toBe('5.7')
    expect(issue.cityId).toBe(CITY)
    expect(issue.file).toBe(WORLD_FILE)
    expect(issue.message).toContain('corner BR [77.8, 12.9525168]')
    expect(issue.message).toContain('77.45, 12.83, 77.79, 13.15')
  })

  it('reports one error per outside corner, in TL, TR, BR, BL order', () => {
    const corners: Corners = [[77.4, 13.2], CORNERS[1], CORNERS[2], [77.5701009, 12.8]]
    const issues = cornersInBbox(corners, BBOX, ctx)
    expect(issues.map((i) => i.rule)).toEqual(['5.7', '5.7'])
    expect(issues[0].message).toContain('corner TL')
    expect(issues[1].message).toContain('corner BL')
  })

  it('counts corners exactly on the bbox edge as inside', () => {
    // Each corner touches one side of this bbox: TL the west, TR the north, BR the east, BL the south.
    const tight: BBox = [77.5612264, 12.9422476, 77.6363758, 13.0097908]
    expect(cornersInBbox(CORNERS, tight, ctx)).toEqual([])
    // A corner sitting on a bbox vertex is inside too.
    const onVertex: Corners = [[77.45, 13.15], [77.79, 13.15], [77.79, 12.83], [77.45, 12.83]]
    expect(cornersInBbox(onVertex, BBOX, ctx)).toEqual([])
  })

  it('reports a corner 1e-7° past the edge as outside', () => {
    const tight: BBox = [77.5612265, 12.9422476, 77.6363758, 13.0097908]
    const issues = cornersInBbox(CORNERS, tight, ctx)
    expect(issues).toHaveLength(1)
    expect(issues[0].message).toContain('corner TL')
  })

  it('adds a projected-CRS hint when a corner is not valid degrees', () => {
    const projected: Corners = [
      [777000, 1438000],
      [784000, 1438000],
      [784000, 1432000],
      [777000, 1432000],
    ]
    const issues = cornersInBbox(projected, BBOX, ctx)
    expect(issues).toHaveLength(4)
    for (const issue of issues) expect(issue.message).toContain('projected CRS')
  })
})

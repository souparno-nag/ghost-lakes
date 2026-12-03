// CLI and reproducibility smoke tests (Requirements 11.5, 13.2, 13.3).
//
// 1. A fixture city is assembled in a temp root from `tests/fixtures/` plus a generated
//    solid-colour JPEG of the original scan's size. The pipeline runs on it twice and the
//    serialised Output_Files must be byte-identical (11.5).
// 2. `data:check` is spawned as the real entry point. A missing or unknown `--city` lists the
//    known city ids and exits non-zero (13.3); `--city bangalore` exits 0 (13.2). The script
//    reads the repo inputs itself; this test code never reads `data/`.

import { spawnSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { REPO_ROOT, runCityPipeline } from '../scripts/city-pipeline.ts'
import { buildOutputFiles, type OutputFile } from '../scripts/lib/outputs.ts'

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url))
const CITY_ID = 'fixturecity'
const OVERLAY_ID = 'fix-1914'

// Size of the 1914 scan the fixture world file and control points were made against.
const WIDTH_PX = 2717
const HEIGHT_PX = 2348

// The bbox holds the fixture coverage (77.58–77.62, 12.95–12.99), the lakes inside it and the
// 1914 corners (about 77.561–77.636, 12.942–13.000).
const config = {
  id: CITY_ID,
  name: 'Fixture City',
  center: [77.6, 12.97],
  zoom: 13,
  bbox: [77.5, 12.9, 77.7, 13.05],
  oldMaps: [
    {
      id: OVERLAY_ID,
      title: 'Fixture 1914 map',
      year: 1914,
      scale: '1:50,000',
      source: 'https://example.org/fixture-1914',
      license: 'Public domain',
      imageFile: 'data/raw/fixturecity/map-1914.jpg',
      worldFile: 'data/raw/fixturecity/map-1914.wld',
      controlPointFile: 'data/raw/fixturecity/map-1914.jpg.points',
      lakesFile: 'data/traced/fixturecity/lakes-1914.geojson',
      coverageFile: 'data/traced/fixturecity/coverage-1914.geojson',
    },
  ],
  presets: [{ name: 'Centre', lngLat: [77.6, 12.97] }],
  dataPath: 'data/fixturecity',
}

let root: string

async function copyFixture(name: string, repoPath: string): Promise<void> {
  const dest = join(root, repoPath)
  await mkdir(dirname(dest), { recursive: true })
  await copyFile(join(FIXTURES, name), dest)
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'ghost-lakes-cli-'))
  const [overlay] = config.oldMaps
  await mkdir(join(root, 'src/cities'), { recursive: true })
  await writeFile(join(root, `src/cities/${CITY_ID}.json`), JSON.stringify(config, null, 2))
  await copyFixture('bangalore-1914.wld', overlay.worldFile)
  await copyFixture('bangalore-1914.jpg.points', overlay.controlPointFile)
  await copyFixture('lakes-valid.geojson', overlay.lakesFile)
  await copyFixture('coverage-valid.geojson', overlay.coverageFile)
  await mkdir(dirname(join(root, overlay.imageFile)), { recursive: true })
  await sharp({ create: { width: WIDTH_PX, height: HEIGHT_PX, channels: 3, background: '#808080' } })
    .jpeg()
    .toFile(join(root, overlay.imageFile))
  await mkdir(join(root, 'docs'), { recursive: true })
  await writeFile(join(root, 'docs/ATTRIBUTION.md'), `# Data attribution\n\n- Overlay \`${OVERLAY_ID}\`.\n`)
  // The traced-data licence heading the pipeline requires (ghost-map 9.6); inline, not data/LICENSE.
  await writeFile(join(root, 'data/LICENSE'), 'Attribution 4.0 International\n\n=======\n')
})

afterAll(async () => {
  if (root !== undefined) await rm(root, { recursive: true, force: true })
})

async function buildOnce(): Promise<OutputFile[]> {
  const run = await runCityPipeline(CITY_ID, root)
  expect(run.issues.filter((i) => i.severity === 'error')).toEqual([])
  const { overlays, lakes, coverage, floodPoints, drains, stats } = run
  if (
    overlays === null ||
    lakes === null ||
    coverage === null ||
    floodPoints === null ||
    drains === null ||
    stats === null
  ) {
    throw new Error('pipeline produced no outputs')
  }
  return buildOutputFiles({ overlays, lakes, coverage, floodPoints, drains, stats })
}

describe('fixture city build', () => {
  it('serialises to the same bytes on two runs', async () => {
    const first = await buildOnce()
    const second = await buildOnce()
    expect(first.length).toBe(6)
    expect(first.find((f) => f.name === 'lakes.geojson')?.content).toContain('"features"')
    for (const [i, file] of first.entries()) {
      expect(second[i].name).toBe(file.name)
      expect(Buffer.from(second[i].content, 'utf8').equals(Buffer.from(file.content, 'utf8'))).toBe(true)
    }
  })
})

function runCheck(args: string[]): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/data-check.ts', ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 60_000,
  })
  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

describe('data:check CLI', () => {
  it('lists the known city ids and exits non-zero without --city', () => {
    const { status, output } = runCheck([])
    expect(status).not.toBe(0)
    expect(status).not.toBeNull()
    expect(output).toContain('bangalore')
  }, 60_000)

  it('lists the known city ids and exits non-zero for an unknown --city', () => {
    const { status, output } = runCheck(['--city', 'atlantis'])
    expect(status).not.toBe(0)
    expect(status).not.toBeNull()
    expect(output).toContain('bangalore')
  }, 60_000)

  it('exits 0 for --city bangalore', () => {
    const { status, output } = runCheck(['--city', 'bangalore'])
    expect(output).toContain('bangalore: no errors')
    expect(status).toBe(0)
  }, 60_000)
})

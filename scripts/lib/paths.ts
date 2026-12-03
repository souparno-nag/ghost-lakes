// Pure path builders and the stale-folder recovery plan for the atomic write.
// No fs, no process.cwd(): every function maps its arguments to a POSIX-style string or a plan.
//
// Path roots:
// - Repo-relative paths (outputDir, tmpDir, bakDir) start with `public/data/` and are used by the
//   entry points for fs calls run from the repo root.
// - App paths (webImagePath) are relative to `public/`, because that is how the deployed app
//   fetches them (Requirement 5.9: `OverlayResult.image`).
//
// outputDir decision: the Output_Directory is derived from the city id, not from the config's
// `dataPath`. The glossary defines it as `public/data/<city>/`, and the staging folders
// `.tmp-<city>/` and `.bak-<city>/` must be siblings of it so every rename stays inside
// `public/data/` (Requirement 1.8, design "Atomic write and stale-folder recovery"). Deriving all
// three from the same validated id guarantees that. `dataPath` stays the app-side value
// (`data/<city>`, relative to `public/`) and is expected to equal `data/<cityId>`.

/** Repo-relative folder that holds one Output_Directory per city. */
export const OUTPUT_ROOT = 'public/data'

/**
 * Throw a RangeError unless `value` is a single safe path segment: non-empty, no `/` or `\`,
 * no NUL, and no leading `.` (which rules out `.`, `..` and collisions with the `.tmp-` and
 * `.bak-` staging folders). A bad id can therefore never point outside `public/data/`.
 */
function assertSegment(value: string, label: string): void {
  if (
    value.length === 0 ||
    value.startsWith('.') ||
    value.includes('/') ||
    value.includes('\\') ||
    value.includes('\0')
  ) {
    throw new RangeError(
      `${label} ${JSON.stringify(value)} is not a safe path segment (must be non-empty, with no "/", "\\" or NUL, and not start with ".")`,
    )
  }
}

/** Output_Directory for a city, repo-relative: `public/data/<city>`. */
export function outputDir(cityId: string): string {
  assertSegment(cityId, 'city id')
  return `${OUTPUT_ROOT}/${cityId}`
}

/** Staging folder for a city's new outputs, repo-relative: `public/data/.tmp-<city>`. */
export function tmpDir(cityId: string): string {
  assertSegment(cityId, 'city id')
  return `${OUTPUT_ROOT}/.tmp-${cityId}`
}

/** Folder holding a city's previous outputs during the swap, repo-relative: `public/data/.bak-<city>`. */
export function bakDir(cityId: string): string {
  assertSegment(cityId, 'city id')
  return `${OUTPUT_ROOT}/.bak-${cityId}`
}

/** File name of an overlay's Web_Image inside the Output_Directory: `oldmap-<mapId>.jpg`. */
export function webImageFileName(mapId: string): string {
  assertSegment(mapId, 'map id')
  return `oldmap-${mapId}.jpg`
}

/**
 * Web_Image path relative to `public/`, used as `OverlayResult.image` (Requirement 5.9):
 * `data/<city>/oldmap-<mapId>.jpg`.
 */
export function webImagePath(cityId: string, mapId: string): string {
  assertSegment(cityId, 'city id')
  return `data/${cityId}/${webImageFileName(mapId)}`
}

/** Longest side, in pixels, of a Web_Image (Requirement 5.8). */
export const WEB_IMAGE_MAX_SIDE_PX = 2048

/**
 * Size of the Web_Image made from an Image_File of `widthPx` × `heightPx` (Requirement 5.8).
 *
 * When the long side exceeds WEB_IMAGE_MAX_SIDE_PX it becomes exactly that, and the short side is
 * scaled by the same factor and rounded with `Math.round` (never below 1 px). Otherwise the size is
 * unchanged. This matches sharp's
 * `resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })`, checked against
 * sharp 0.35 on sizes including 2717 × 2348 → 2048 × 1770, portrait images and exact .5 ties
 * (8192 × 10 → 2048 × 3), so the build output and this rule agree.
 *
 * Throws a RangeError unless both dimensions are integers of at least 1 px.
 */
export function webImageSize(widthPx: number, heightPx: number): { widthPx: number; heightPx: number } {
  if (!isPixelCount(widthPx) || !isPixelCount(heightPx)) {
    throw new RangeError(`webImageSize: image size must be whole pixels of at least 1, got ${widthPx} × ${heightPx}`)
  }
  const longSide = Math.max(widthPx, heightPx)
  if (longSide <= WEB_IMAGE_MAX_SIDE_PX) return { widthPx, heightPx }
  const scale = WEB_IMAGE_MAX_SIDE_PX / longSide
  const shortSide = Math.max(1, Math.round(Math.min(widthPx, heightPx) * scale))
  return widthPx >= heightPx
    ? { widthPx: WEB_IMAGE_MAX_SIDE_PX, heightPx: shortSide }
    : { widthPx: shortSide, heightPx: WEB_IMAGE_MAX_SIDE_PX }
}

function isPixelCount(n: number): boolean {
  return Number.isInteger(n) && n >= 1
}

/** Which of the three folders exist at the start of a city's build. */
export interface RecoveryState {
  tmpExists: boolean
  bakExists: boolean
  cityExists: boolean
}

/**
 * One step of stale-folder recovery:
 * - `delete-tmp`: remove `.tmp-<city>/`, an unfinished build.
 * - `restore-bak`: rename `.bak-<city>/` back to `<city>/`; a run crashed between the two swap renames.
 * - `delete-bak`: remove `.bak-<city>/`; the swap had finished but cleanup did not.
 */
export type RecoveryAction = { kind: 'delete-tmp' } | { kind: 'restore-bak' } | { kind: 'delete-bak' }

/**
 * Ordered recovery steps for a city, run before the pipeline (Requirements 1.8, 11.4).
 *
 * Order: `delete-tmp` always comes first, then at most one `.bak-` action. The staging folder
 * never holds anything worth keeping, so it is cleared before the previous outputs are touched.
 * `restore-bak` and `delete-bak` are mutually exclusive: restore only when `<city>/` is missing,
 * delete only when both exist. An empty list means nothing to recover.
 */
export function planRecovery(state: RecoveryState): RecoveryAction[] {
  const actions: RecoveryAction[] = []
  if (state.tmpExists) actions.push({ kind: 'delete-tmp' })
  if (state.bakExists) {
    actions.push(state.cityExists ? { kind: 'delete-bak' } : { kind: 'restore-bak' })
  }
  return actions
}

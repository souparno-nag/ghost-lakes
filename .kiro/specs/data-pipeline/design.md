# Design Document

## Overview

The data pipeline is an offline, pure-TypeScript toolchain that turns hand-traced QGIS exports (GeoJSON), a QGIS world file and control-point file, and — later — OpenCity KML into the clean, validated files the Ghost Lakes app loads from `public/data/<city>/`. It runs with `tsx` on Node 20+ through two commands:

- `npm run data:build` — build every city config under `src/cities/` (except the template) and write `public/data/<city>/`.
- `npm run data:check -- --city <id>` — run every validation for one city and write nothing.

The design follows three hard rules from the steering files and the requirements:

1. **Purity.** All parsing, cleaning, validation, geometry, corner, RMS and statistics logic lives in pure functions in `scripts/lib/`. File reading, file writing and `sharp` image work are confined to the two entry points (`scripts/build-data.ts` and the checker). This makes the logic unit- and property-testable without touching disk (Requirement 13.5).
2. **Honesty.** Old maps are misaligned by tens of metres, so the alignment RMS is computed from the repo's `.points` file (not typed in), distances use `turf.js` only, and no output text contains the banned phrases "will flood", "unsafe", "illegal", "encroach" (Requirements 6, 8.1, 10.8, `data-honesty.md`).
3. **Reproducibility and safety.** Identical inputs produce byte-identical outputs — no timestamps, no random values, deterministic key order and feature sorting (Requirement 11.5–11.7). Writes are atomic: the build assembles a city's outputs in a sibling staging folder `public/data/.tmp-<city>/` and only swaps it into place after every validation passes, so a failing build never corrupts existing outputs (Requirements 1.8, 11.4). See "Atomic write and stale-folder recovery" below.

### Worked example (1914 Bangalore, verified against the repo inputs)

Running the corner and RMS maths against the real inputs confirms the approach before any code is written:

- World file `bangalore-1914.wld` (A, D, B, E, C, F) with image size **2717 × 2348 px** (read with `sharp(path).metadata()`) gives corners (rounded to 7 dp), in TL, TR, BR, BL order:
  - TL `[77.5612264, 12.9995215]`, TR `[77.6275012, 13.0097908]`, BR `[77.6363758, 12.9525168]`, BL `[77.5701009, 12.9422476]`.
- The `.points` file has 11 rows, **6 enabled** (`enable = 1`). Pixel RMS of the `residual` column ≈ 24.47 px. The pixel size at the image centre is ≈ 2.68 m/px (col) and ≈ 2.74 m/px (row), giving **`alignmentRmsM` ≈ 66 m** — below the 150 m warning threshold.
- During inspection the traced lake file had attribute typos (a `confidence` value with a stray `e` prefix, a duplicated lake name). The maintainer is fixing these in QGIS, so the design does not describe them as current behaviour of the real data. The same cases are reproduced in a small test fixture (`tests/fixtures/lakes-typos.geojson`) so the error path (Requirement 3.1), the duplicate-name Warning (3.10) and the "Unnamed …" → `null` mapping (3.2) stay tested. Such values are always reported, never silently corrected.
- These numbers are asserted in unit tests against fixture copies of the world file and control-point file in `tests/fixtures/`, with the original image size 2717 × 2348 passed as a parameter. Tests never read `data/raw/` or `data/traced/` (see Testing Strategy).

### Library check: `@turf/turf` (checked 3 Dec 2026)

- Installed version: **`@turf/turf` 7.4.0** (`node_modules/@turf/turf/package.json` and `package-lock.json` both resolve `turf-7.4.0.tgz`).
- It **exports `pointToPolygonDistance`** (from `@turf/point-to-polygon-distance` 7.4.0). Its type signature takes a point and a Polygon/MultiPolygon with `{ units, method: "geodesic" | "planar" }`.
- Sign convention, confirmed by running it on a 0.01° square with a hole: a point inside the polygon returned **−222.4 m** (negative inside); a point inside the hole returned **+111.2 m** (holes count as exterior); a point outside returned **+1112.0 m**.
- The design therefore uses `turf.pointToPolygonDistance` for `lakeDistanceM`. The fallback (`booleanPointInPolygon` plus `pointToLineDistance` over `polygonToLine` rings) is not needed.

## Architecture

### Data flow

```mermaid
flowchart TD
    subgraph inputs [Inputs read-only]
      CC[src/cities/bangalore.json<br/>CityConfig]
      WLD[data/raw/.../*.wld World_File]
      PTS[data/raw/.../*.points Control_Point_File]
      JPG[data/raw/.../*.jpg Image_File]
      LGJ[data/traced/.../lakes-*.geojson]
      CGJ[data/traced/.../coverage-*.geojson]
      KML[(OpenCity KML - optional)]
    end

    subgraph entry [scripts/build-data.ts / checker - IO + sharp only]
      READ[read files, sharp metadata for image size]
      SHARP[sharp: web copy]
      WRITE[atomic write temp then rename]
    end

    subgraph lib [scripts/lib - pure functions]
      PARSE[parse world file / points / geojson / kml]
      VALIDATE[validate config + geometry]
      CLEAN[clean lakes / coverage]
      CORNERS[compute corners]
      RMS[compute alignment RMS]
      DIST[lake distance]
      STATS[compute stats]
      SERIAL[deterministic serialise]
    end

    CC --> READ
    WLD --> READ
    PTS --> READ
    JPG --> READ
    LGJ --> READ
    CGJ --> READ
    KML --> READ
    READ --> PARSE --> VALIDATE --> CLEAN --> CORNERS --> RMS --> DIST --> STATS --> SERIAL
    SERIAL --> WRITE
    READ --> SHARP --> WRITE
    WRITE --> OUT[public/data/city/<br/>overlays.json, lakes.geojson, coverage.geojson,<br/>flood-points.geojson, drains.geojson, stats.json,<br/>oldmap-mapId.jpg]
```

### Module layout

```
scripts/
  build-data.ts          CLI: npm run data:build (IO, sharp, orchestration)
  data-check.ts          CLI: npm run data:check -- --city <id> (IO, no writes)
  lib/
    types.ts             Pipeline-internal types; re-exports CityConfig/OldMapOverlay from src/cities/types.ts
    result.ts            Result<T>, Issue (error | warning), issue collectors
    config.ts            validateCityConfig, loadCityIds (pure validators)
    worldfile.ts         parseWorldFile, makeTransform, pixelToLngLat, lngLatToPixel, computeCorners
    points.ts            parseControlPoints, computeAlignmentRmsM
    geometry.ts          validateGeometry, normalizeRing, orientRings, roundCoords
    lakes.ts             cleanLakes, cleanCoverage, lakeId
    distance.ts          lakeDistanceM, nearestLake
    stats.ts             computeStats, methodSentence
    kml.ts               parseKml, kmlToFloodPoints, kmlToDrains (optional, Reqs 14-16)
    serialize.ts         stableStringify, roundNumber, sortFeatures
    paths.ts             pure path builders (webImagePath, outputDir, ...)
tests/
  fixtures/              small test inputs only (see Testing Strategy > Fixtures)
  *.test.ts              Vitest unit + fast-check property tests
```

The entry points and the pipeline IO layer they share own all side effects: `fs` reads/writes, reading the original image dimensions with `sharp(path).metadata()` (`width`, `height`), running `sharp` for the web copy, creating the `public/data/.tmp-<city>/` staging folder and swapping it into place. Everything they call in `scripts/lib/` is a pure function of its arguments.

### Shared types

`CityConfig` and `OldMapOverlay` are app-facing and already defined in `src/cities/types.ts` (Requirement 1, PROJECT_BRIEF section 7). The pipeline imports them rather than redefining them, so the config contract has a single source of truth. `OverlayResult` is the only computed type the app also consumes; it is defined in `src/cities/types.ts` next to the config types and re-exported from `scripts/lib/types.ts`. Pipeline-only types (`CleanLake`, `CleanCoverage`, `ControlPoint`, `WorldFileTransform`, issues) live in `scripts/lib/types.ts`.

## Components and Interfaces

All signatures are TypeScript. Positions are `[lng, lat]` (GeoJSON order), distances in metres, CRS EPSG:4326 (`geo-conventions.md`). Pure functions never throw for *expected* validation failures; they return issues through a `Result`. They may throw only for programmer errors (e.g. a malformed call), which the entry point reports as a crash.

### result.ts — error and warning model

```ts
export type Severity = "error" | "warning";

export interface Issue {
  severity: Severity;
  cityId: string;
  file?: string;        // input file path, when applicable
  fid?: number;         // feature id, when applicable
  line?: number;        // 1-based line number, when applicable
  rule: string;         // requirement reference, e.g. "3.1"
  message: string;      // plain, honest, no banned words
}

export interface Result<T> {
  value: T | null;      // null when a blocking error prevented production
  issues: Issue[];
}

export const error = (i: Omit<Issue, "severity">): Issue => ({ severity: "error", ...i });
export const warning = (i: Omit<Issue, "severity">): Issue => ({ severity: "warning", ...i });
export const hasErrors = (issues: Issue[]): boolean => issues.some((i) => i.severity === "error");
```

A `Validation_Error` is any `Issue` with `severity: "error"`; its presence makes the command exit non-zero and (for `build`) leaves existing outputs untouched. A `Warning` is printed and does not change the exit code or stop the build (Requirements glossary, 2.2, 3.10, 3.12, 6.5, 9.3).

### config.ts

```ts
export function loadCityIds(cityDir: string): string[]; // pure given a directory listing passed in
export function validateCityConfig(cfg: unknown, fileName: string): Result<CityConfig>;
```

`validateCityConfig` checks: `id` equals the file name (1.4); `bbox` has `west < east` and `south < north` (1.6); `center` and every preset `lngLat` lie inside `bbox` (1.5); every required field is present and typed (1.1, 1.2); each `OldMapOverlay` carries only input fields; each declared `floodPointSource`/`drainSource` has a non-empty `source` URL and `license` (12.1). The template is identified by a sentinel `id` and skipped by the caller (1.3, 1.7).

### worldfile.ts — the world-file maths

A QGIS world file has six numeric lines in order **A, D, B, E, C, F**, where for pixel column `col` and row `row`:

```
lng = A·col + B·row + C
lat = D·col + E·row + F
```

`(C, F)` is the centre of the top-left pixel, so the image's outer corners are at pixel positions `(-0.5, -0.5)`, `(W-0.5, -0.5)`, `(W-0.5, H-0.5)`, `(-0.5, H-0.5)` for an image `W × H` px (Requirement 5, `geo-conventions.md`, PROJECT_BRIEF 8.2).

```ts
export interface WorldFileTransform {
  a: number; d: number; b: number; e: number; c: number; f: number;
}

// Parse exactly six finite numeric lines in A,D,B,E,C,F order (5.1, 5.5).
export function parseWorldFile(text: string): Result<WorldFileTransform>;

// det = a·e - b·d; 0 => degenerate (5.6).
export function determinant(t: WorldFileTransform): number;

// Forward: pixel (col,row) -> [lng, lat].
export function pixelToLngLat(t: WorldFileTransform, col: number, row: number): [number, number];

// Inverse (used only for the round-trip property, 5.12). Requires det != 0.
// Solve the 2x2 linear system:
//   col = ( e·(lng - c) - b·(lat - f) ) / det
//   row = ( -d·(lng - c) + a·(lat - f) ) / det
export function lngLatToPixel(t: WorldFileTransform, lng: number, lat: number): [number, number];

// Corners in TL, TR, BR, BL order from the ORIGINAL image dimensions (5.3, 5.4).
export function computeCorners(
  t: WorldFileTransform,
  widthPx: number,
  heightPx: number,
): [[number, number], [number, number], [number, number], [number, number]];
```

`computeCorners` uses the original `widthPx`/`heightPx`, never the resized web-image size (5.4). The IO layer reads them with `sharp(path).metadata()` and passes them in; `sharp` is never imported in `scripts/lib/`, so the pure function stays disk-free.

### points.ts — alignment RMS

```ts
export interface ControlPoint {
  mapX: number; mapY: number; sourceX: number; sourceY: number;
  enable: number; dX: number; dY: number; residual: number;
}

// Skip lines starting with '#', read columns by header name (6.1).
export function parseControlPoints(text: string): Result<ControlPoint[]>;

// RMS of `residual` over enabled rows (enable === 1), converted pixels -> metres
// using the world-file pixel size at the image centre, measured with turf.distance.
// Error if fewer than 3 enabled rows (6.4). Rounded to nearest metre by the caller (6.3).
export function computeAlignmentRmsM(
  points: ControlPoint[],
  t: WorldFileTransform,
  widthPx: number,
  heightPx: number,
): Result<number>;
```

Pixel→metre conversion: at the image centre `(cx, cy)`, let `o = pixelToLngLat(t, cx, cy)`. The per-pixel ground size is `sx = turf.distance(o, pixelToLngLat(t, cx+1, cy))` and `sy = turf.distance(o, pixelToLngLat(t, cx, cy+1))` in metres. The residual (in px) is scaled by the mean `(sx + sy) / 2`. RMS = `sqrt(mean(residual_i²))` over enabled rows, then × mean pixel size. For the 1914 map this yields ≈ 66 m from 6 enabled points.

### geometry.ts

```ts
export type Ring = [number, number][];

// Reject non-Polygon/MultiPolygon (4.1), rings < 4 positions or unclosed (4.2),
// self-intersections via turf.kinks (4.3), non-finite / out-of-range lng,lat (4.4),
// positions outside bbox with a possible [lat,lng]-swap note (4.5).
export function validateGeometry(
  feature: GeoJSON.Feature, bbox: BBox, cityId: string, file: string,
): Issue[];

// Lake polygon must intersect at least one coverage polygon of the same overlay (4.6).
export function lakeWithinCoverage(lake: GeoJSON.Feature, coverage: GeoJSON.Feature[]): boolean;

// Round every coordinate to 7 dp, [lng,lat] order (4.7).
export function roundCoords<T extends GeoJSON.Geometry>(geom: T): T;

// Orient rings per RFC 7946: exterior CCW, holes CW (4.8) — via turf.rewind.
export function orientRings(geom: GeoJSON.Geometry): GeoJSON.Geometry;
```

Geometry uses `turf.kinks` for self-intersection, `turf.booleanIntersects` for coverage, and `turf.rewind` for orientation — no hand-rolled geometry (8.1, `geo-conventions.md`).

### lakes.ts

```ts
export function lakeId(cityId: string, mapId: string, fid: number): string;
// `${cityId}-${mapId}-${String(fid).padStart(3, "0")}`  (3.7)

export function cleanLakes(
  fc: GeoJSON.FeatureCollection, overlay: OldMapOverlay, cityId: string, bbox: BBox,
): Result<CleanLake[]>;

export function cleanCoverage(
  fc: GeoJSON.FeatureCollection, overlay: OldMapOverlay, cityId: string, bbox: BBox,
): Result<CleanCoverage[]>;
```

`cleanLakes` enforces Requirement 3: `confidence` trimmed + lower-cased must be `high`/`medium`/`low` else error (3.1); `name` null when empty or starting with `unnamed` (case-insensitive), else trimmed (3.2, 3.3); missing `exists_today` → `existsToday: false` (3.4); non-boolean `exists_today` → error (3.5); missing/duplicate integer `fid` → error (3.6); id assigned (3.7); `areaM2` via `turf.area` rounded to the nearest m² (3.8); `sourceMap`/`sourceYear` from the overlay (3.9); duplicate cleaned names kept with a Warning (3.10); zero features → Warning (3.12). It also runs `validateGeometry` per feature (Requirement 4).

### distance.ts — the shared distance function

```ts
// Distance in metres from a point to the nearest edge of the nearest lake polygon
// (including hole edges). 0 when inside a lake and outside its holes. turf only (8.1).
export function lakeDistanceM(point: [number, number], lakes: CleanLake[]): number;

// The lake with the minimum clamped distance; ties broken by lake id (lexicographic).
export function nearestLake(point: [number, number], lakes: CleanLake[]): CleanLake | null;

// Both values from one pass, so the id and distance can never disagree.
export function nearestLakeWithDistance(
  point: [number, number], lakes: CleanLake[],
): { lake: CleanLake; distanceM: number } | null;
```

Implemented with `turf.pointToPolygonDistance(point, lake.geometry, { method: "geodesic", units: "meters" })` from `@turf/turf` 7.4.0 (see the library check above). That function returns a **negative** value inside a polygon and treats holes as exterior, so a point in a hole gets a positive distance to the hole edge.

For each lake the pipeline computes the **clamped distance** `d = max(0, raw)`. Then:

- `lakeDistanceM` = the minimum `d` over all lakes.
- `nearestLake` = the lake with the minimum `d`. A lake that contains the point has `d = 0`, so it always wins over a lake whose edge is merely close. Ties (equal `d`, e.g. a point inside two overlapping lakes) are broken by lake `id` in lexicographic order, never by input order, so reordering the input cannot change the result (8.4).
- `nearestLakeWithDistance` returns both from the same loop. `lakeDistanceM` and `nearestLake` are thin wrappers over it, and flood points take `nearestLakeId` and `distanceToLakeM` from one call, so `nearestLakeId` is always the lake whose clamped distance equals `distanceToLakeM`.

The rule uses the clamped value on purpose. Ranking by raw signed value would pick the lake the point is deepest inside; ranking by absolute edge distance would pick lake B when a point inside lake A happens to be closer to B's edge than to A's. Neither matches the user-facing meaning "the lake this spot is nearest to, 0 m if it is on one".

### stats.ts

```ts
export function computeStats(
  lakes: CleanLake[], floodPoints: FloodPoint[], sources: SourceEntry[], overlays: OldMapOverlay[],
): CityStats;

export function methodSentence(hasFloodPoints: boolean, overlays: OldMapOverlay[]): string;
```

`computeStats` sets `lakesTraced` and `floodPoints` from the collection sizes (10.2); `floodPointsWithin100m` from the count with unrounded `lakeDistanceM ≤ 100` (10.3); when `floodPoints > 0`, `shareWithin100m = round(within/total, 2)` and `headlineAvailable = true` (10.4); when `floodPoints === 0`, `floodPointsWithin100m = 0`, `shareWithin100m = null`, `headlineAvailable = false`, and `method` states no flood-point data has been added yet (10.5). All `method` text and every output string avoids the banned phrases (10.8).

### serialize.ts — deterministic output

```ts
// Stable JSON: object keys in a fixed declared order, arrays preserved, 2-space indent,
// trailing newline. No Date, no Math.random, no absolute paths (11.5-11.7).
export function stableStringify(value: unknown, keyOrder: KeyOrder): string;

// Round a number to n decimals using a fixed rule (avoids -0 and float drift).
export function roundNumber(x: number, decimals: number): number;

// Sort features by the given comparator (e.g. sourceYear then id).
export function sortFeatures<T>(features: T[], cmp: (a: T, b: T) => number): T[];
```

Every output object is serialised through `stableStringify` with an explicit key order per file type, so two builds on identical inputs are byte-identical (11.5–11.7). Coordinates are rounded to 7 dp (4.7); `areaM2` to the nearest m² (3.8); `alignmentRmsM` to the nearest metre (6.3); `shareWithin100m` to 2 dp (10.4).

### kml.ts — optional (Requirements 14–16, scheduled last)

```ts
export function parseKml(text: string): Result<GeoJSON.FeatureCollection>; // [lng,lat] order (14.1, 14.2)
export function kmlToFloodPoints(fc: GeoJSON.FeatureCollection, src: SourceSpec, lakes: CleanLake[], bbox: BBox): Result<FloodPoint[]>;
export function kmlToDrains(fc: GeoJSON.FeatureCollection, src: SourceSpec): Result<Drain[]>;
```

`parseKml` wraps `@tmcw/togeojson` with `@xmldom/xmldom` (both already in `package.json`). It is tested against a hand-written fixture in `tests/fixtures/`, not a print/parse round trip, because no KML printer is built (Requirement 14.3, decision log 3 Dec). Until these are implemented, the entry point writes empty flood-point/drain collections and a Warning for any declared source (Requirement 9).

### Entry points

```ts
// scripts/build-data.ts
async function buildCity(cityId: string): Promise<Issue[]>;
async function main(): Promise<void>; // builds all cities, sets process.exitCode

// scripts/data-check.ts
async function checkCity(cityId: string): Promise<Issue[]>;
async function main(): Promise<void>; // one city, writes nothing
```

`buildCity` reads inputs, calls the pure pipeline, runs `sharp` for the web image, then if `!hasErrors` writes all outputs into the staging folder and swaps it into place as described in "Atomic write and stale-folder recovery". On any error it deletes the staging folder and leaves existing outputs untouched (11.4). The web image is generated with `sharp(input).resize({ width/height: longSide<=2048 ? scaled : original, withoutEnlargement: true }).jpeg({ quality: 80 })` writing `oldmap-<mapId>.jpg` as the only image copy in the output directory (5.8–5.11).

### Atomic write and stale-folder recovery

Staging folders are **siblings** of the city folder, with fixed names (no random suffix), so every path is deterministic:

- `public/data/.tmp-<city>/` — the new outputs being written.
- `public/data/.bak-<city>/` — the previous outputs during the swap.

Steps in `buildCity` for one city:

1. **Recover from a crashed earlier run.** If `.tmp-<city>/` exists, delete it (it is an unfinished build). If `.bak-<city>/` exists and `<city>/` is missing, a previous run crashed mid-swap: rename `.bak-<city>/` back to `<city>/`. If both `.bak-<city>/` and `<city>/` exist, the swap had finished, so delete `.bak-<city>/`.
2. Run the pure pipeline. If any Validation_Error was collected, stop here; nothing under `public/data/` has changed.
3. Create `.tmp-<city>/` and write every Output_File and the Web_Image into it.
4. **Swap.** If `<city>/` exists, rename it to `.bak-<city>/`. Rename `.tmp-<city>/` to `<city>/`. Delete `.bak-<city>/`.
5. On any failure before step 4 (error or thrown crash), delete `.tmp-<city>/` and leave `<city>/` untouched. If the second rename in step 4 fails, rename `.bak-<city>/` back to `<city>/` before reporting the error.

All renames are within `public/data/`, so they stay on one filesystem and each `rename` is atomic. The window in which `<city>/` is missing is the gap between the two renames; step 1 repairs it on the next run. The rename and delete calls live only in the entry point; the decision of what to do with stale folders is a pure function `planRecovery({ tmpExists, bakExists, cityExists })` in `scripts/lib/paths.ts`, so it is unit-tested without touching disk.

`.gitignore` gets two lines so staging folders are never committed:

```
public/data/.tmp-*/
public/data/.bak-*/
```

### Build and deploy

The generated `public/data/<city>/` outputs (GeoJSON, `overlays.json`, `stats.json` and the Web_Image) **are committed to git**. Deploys (Netlify, or the GitHub Pages fallback) run only `npm run build` for the Vite app and never run the data pipeline, so the deploy needs neither `sharp` nor the raw scans. A maintainer runs `npm run data:build` locally after changing traced data and commits the result with a `data:` commit. Because rebuilds on identical inputs are byte-identical (Requirements 11.5–11.7), re-running the pipeline without input changes produces no git diff, and a data commit shows only the features that actually changed.

## Data Models

Positions are `[lng, lat]`. These types live in `src/cities/types.ts` (config + overlay result, app-facing) and `scripts/lib/types.ts` (pipeline-internal), as noted above.

```ts
// src/cities/types.ts  (app-facing; pipeline imports these)
export interface CityConfig {
  id: string;
  name: string;
  center: [number, number];
  zoom: number;
  bbox: [number, number, number, number]; // [west, south, east, north]
  oldMaps: OldMapOverlay[];
  presets: { name: string; lngLat: [number, number] }[];
  dataPath: string;
  floodPointSource?: SourceSpec;
  drainSource?: SourceSpec;
}

export interface SourceSpec { file: string; title: string; source: string; license: string; }

export interface OldMapOverlay {
  id: string; title: string; year: number; scale: string;
  source: string; license: string;
  imageFile: string; worldFile: string; controlPointFile: string;
  lakesFile: string; coverageFile: string;
}

export interface OverlayResult {
  id: string;
  available: boolean;
  image: string | null;        // web copy path relative to public/, e.g. "data/bangalore/oldmap-blr-1914.jpg"
  coordinates: [[number, number], [number, number], [number, number], [number, number]] | null; // TL,TR,BR,BL
  alignmentRmsM: number | null;
}

// scripts/lib/types.ts (pipeline-internal)
export interface CleanLake {
  id: string; name: string | null; sourceMap: string; sourceYear: number;
  confidence: "high" | "medium" | "low"; areaM2: number; existsToday: boolean;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
}
export interface CleanCoverage { sourceMap: string; sourceYear: number; geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon; }
export interface FloodPoint { id: string; label: string; source: string; sourceYear: number; nearestLakeId: string | null; distanceToLakeM: number | null; geometry: GeoJSON.Point; }
export interface Drain { id: string; kind: "primary" | "secondary" | "tertiary" | "unknown"; source: string; geometry: GeoJSON.LineString; }

export interface CityStats {
  lakesTraced: number;
  floodPoints: number;
  floodPointsWithin100m: number;
  shareWithin100m: number | null;  // 0..1, 2 dp; null when floodPoints === 0
  headlineAvailable: boolean;
  method: string;
  sources: { title: string; source: string; license: string; year: number }[];
}
```

### Output files (`public/data/<city>/`)

| File | Shape | Key ordering notes |
|---|---|---|
| `overlays.json` | `OverlayResult[]` | sorted by overlay `year` asc then `id` (2.5); one per overlay (2.6) |
| `lakes.geojson` | FeatureCollection<Polygon/MultiPolygon> | features sorted by `sourceYear` then `id` (3.11); props per 11.1 |
| `coverage.geojson` | FeatureCollection<Polygon/MultiPolygon> | props `sourceMap`, `sourceYear` (7.1) |
| `flood-points.geojson` | FeatureCollection<Point> | empty collection when no source (9.1) |
| `drains.geojson` | FeatureCollection<LineString> | empty collection when no source (9.2) |
| `stats.json` | `CityStats` | no `generatedAt` (decision log, 11.6) |
| `oldmap-<mapId>.jpg` | JPEG | only image copy in output dir (5.11) |

### Validation pipeline order

Per city, the pipeline runs these stages and collects all issues (it does not stop at the first error, so one run reports every problem). A city is written only if no `error`-severity issue was collected:

1. Load and validate `CityConfig` (Requirement 1, 12.1).
2. For each `OldMapOverlay`, classify as Available (all five input files exist), Pending (none exist) or partial (error listing missing files) (2.1–2.3). Require at least one Available overlay (2.4).
3. For each Available overlay: parse world file (5), read image dimensions, compute corners and check they lie in bbox (5.7), parse control points and compute RMS (6, warn if > 150 m), validate + clean lakes (3, 4), validate + clean coverage (7).
4. Build combined lakes/coverage collections; compute distances (8).
5. Ingest flood points/drains if present and implemented, else empty + Warning (9).
6. Compute stats (10).
7. Check `docs/ATTRIBUTION.md` exists and lists every Available overlay id and declared source title (12.2–12.3).
8. If no errors: serialise deterministically and write atomically (11).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The acceptance-criteria prework (classifying each criterion as PROPERTY, EXAMPLE, EDGE_CASE, INTEGRATION or SMOKE) was run before writing this section. The pipeline is built from pure functions over structured geometric and numeric inputs, so property-based testing applies. The criteria that are concrete configuration checks, file-existence branches or single scenarios (e.g. 1.4, 2.3, 6.4, 9.3, 12.3, the CLI behaviours in Requirement 13) are covered by example-based unit tests in the Testing Strategy instead. After the initial analysis, redundant properties were consolidated: the "distance ≥ 0" and "distance is 0 iff inside" criteria (8.2, 8.3) combine into Property 3; the two reproducibility criteria (11.5, 11.7) combine into Property 8; the schema criteria (11.1, 11.3) combine into Property 7.

### Property 1: World-file transform round-trip

*For all* non-degenerate world-file transforms and all pixel positions, transforming pixel → `[lng, lat]` → pixel returns the original pixel within 1e-6 px.

**Validates: Requirements 5.12**

### Property 2: Corners are a distinct, correctly ordered quadrilateral

*For all* non-degenerate, north-up world-file transforms with rotation under 45° and all image dimensions of at least 1 × 1 px, `computeCorners` returns four distinct coordinates forming a clockwise quadrilateral in TL, TR, BR, BL order, with TL equal to the transform of pixel (−0.5, −0.5).

**Validates: Requirements 5.13**

### Property 3: Lake distance is non-negative and zero exactly inside

*For all* points and non-empty lake sets, `lakeDistanceM` is greater than or equal to 0, and equals 0 if and only if the point lies inside a lake polygon and outside its holes.

**Validates: Requirements 8.2, 8.3**

### Property 4: Lake distance is invariant under reordering

*For all* points and non-empty lake sets, reordering the lake features leaves `lakeDistanceM`, the nearest lake's id and its distance unchanged, and the nearest lake's clamped distance always equals `lakeDistanceM`.

**Validates: Requirements 8.4**

### Property 5: Lake distance is monotonic moving away from a convex lake

*For all* single convex lake polygons with every edge 1.4 km long or shorter, and points outside the polygon, moving the point farther along the ray from the polygon centroid through the point leaves `lakeDistanceM` unchanged or larger, within a tolerance of 0.01 m.

The edge cap comes from turf 7.4.0. Its geodesic `pointToPolygonDistance` measures to each edge as a great-circle arc, while `booleanPointInPolygon` and GeoJSON treat the edge as a straight `[lng, lat]` line. On an edge facing the pole the arc bows outward by about L² · tan(lat) / (8 · 6371 km). A point in that gap counts as outside, and its distance shrinks as it moves outward until it crosses the arc. The bow is 9 mm for a 1.4 km edge at lat 13.15° and 72 mm for a 4 km edge (a 4 km square at `[77.6, 13.0]` breaks the property by 7 cm). The longest edge in the 1914 tracing is 711 m (bow about 2.3 mm).

**Validates: Requirements 8.5**

### Property 6: Share is a valid proportion

*For all* flood-point sets with at least one point, `shareWithin100m` lies within 0..1 and equals `floodPointsWithin100m / floodPoints` rounded to 2 decimal places.

**Validates: Requirements 10.7**

### Property 7: Every lake output feature carries the required schema

*For all* generated valid traced-lake inputs, every `lakes.geojson` feature contains `id` (string), `name` (string or null), `sourceMap` (string), `sourceYear` (integer), `confidence` (one of high/medium/low), `areaM2` (number ≥ 0) and `existsToday` (boolean).

**Validates: Requirements 11.1, 11.3**

### Property 8: Builds are reproducible

*For all* generated valid city inputs, serialising the outputs twice produces byte-identical `overlays.json`, `lakes.geojson`, `coverage.geojson`, `flood-points.geojson`, `drains.geojson` and `stats.json` content.

**Validates: Requirements 11.5, 11.7**

### Property 9: KML fixture coordinates are preserved (optional)

*For all* placemarks in the KML fixture, `parseKml` returns one feature per placemark with the expected geometry type and every coordinate within 1e-7 degrees of the fixture value. (Implemented with the optional Requirement 14 work; a fixture example test, not a round trip.)

**Validates: Requirements 14.3**

## Error Handling

- **Expected validation failures** are returned as `Issue`s with `severity: "error"`, never thrown. Each error names the city id, the input file path, and the feature `fid` or line number where applicable, plus a requirement-referenced `rule` (glossary: Validation_Error). The command prints every collected error and exits non-zero.
- **Warnings** (`severity: "warning"`) are printed in the same format but do not change the exit code or stop the build: pending overlays (2.2), duplicate lake names (3.10), empty traced files (3.12), RMS > 150 m (6.5), and declared-but-unimplemented KML sources (9.3).
- **Atomic writes.** `buildCity` only writes after a city has zero errors, into `public/data/.tmp-<city>/`, then swaps it in via `public/data/.bak-<city>/`. On any error before the swap, including a thrown crash, the staging folder is deleted and existing outputs are left byte-for-byte unchanged (11.4). A stale `.tmp-` folder from a crashed run is deleted at the start of the next run; a stale `.bak-` folder is restored if the city folder is missing, else deleted.
- **Crashes** (unexpected exceptions, e.g. a corrupt JPEG that `sharp` cannot read) are caught at the entry point, reported against the city, and treated as a build failure for that city; other cities still build.
- **Honest copy.** Every generated message and `method` string is checked (in tests) to exclude "will flood", "unsafe", "illegal" and "encroach" (10.8, `data-honesty.md`).

## Testing Strategy

Tests use **Vitest** with **fast-check** in `tests/`, matching the existing dev dependencies. Property tests run **at least 100 generated cases** each (`fc.assert(fc.property(...), { numRuns: 100 })`) and carry a comment tag `Feature: data-pipeline, Property <n>: <text>` referencing the design property (Requirement 13.6).

### Property-based tests (one per correctness property)

| Property | Function under test | Generators |
|---|---|---|
| 1 | `pixelToLngLat` / `lngLatToPixel` | random non-degenerate transforms (reject `det ≈ 0`), random pixel coords |
| 2 | `computeCorners` | north-up transforms, rotation < 45°, dims ≥ 1×1 |
| 3 | `lakeDistanceM` | random points + non-empty polygon sets (incl. polygons with holes) |
| 4 | `lakeDistanceM`, `nearestLake` | as Property 3, with a shuffled copy of the lake array |
| 5 | `lakeDistanceM` | random convex polygon, exterior point, scalar ≥ 1 along the centroid ray |
| 6 | `computeStats` | random flood-point sets (≥ 1 point) and lake sets |
| 7 | `cleanLakes` | generated valid traced-lake FeatureCollections |
| 8 | serialise path | generated valid city inputs serialised twice |
| 9 | `parseKml` | the `tests/fixtures/sample.kml` fixture (optional work) |

### Fixtures

Unit and property tests **never read `data/traced/` or `data/raw/`**. The real data is being edited in QGIS, and the original scan is about 8 MB, so tests depending on it would break or slow down for reasons unrelated to the code. All file-based inputs live in `tests/fixtures/`:

| Fixture | Contents | Used for |
|---|---|---|
| `bangalore-1914.wld` | copy of the real world file | corner assertions (5.3), parse (5.1) |
| `bangalore-1914.jpg.points` | copy of the real control-point file (11 rows, 6 enabled) | RMS ≈ 66 m (6.3), header parse (6.1) |
| `lakes-valid.geojson` | 3–4 small valid lakes, one with a hole | cleaning, schema, distance examples |
| `lakes-typos.geojson` | a `confidence: "emedium"` feature, two features with the same name, an "Unnamed pond" | 3.1, 3.2, 3.10 |
| `coverage-valid.geojson` | one coverage polygon containing the valid lakes | 4.6, 7 |
| `sample.kml` | Point, LineString, MultiLineString placemarks (optional work) | 14.3 |

Image dimensions are never read from a JPEG in tests: `computeCorners` and `computeAlignmentRmsM` take `widthPx`/`heightPx` as parameters, and tests pass the original size **2717 × 2348**. Fixtures are small text files, kept well under the 10 MB repo limit.

### Example-based unit tests

- Config: id/file mismatch (1.4), bbox ordering (1.6), out-of-bbox center/preset (1.5), missing source/license (12.1).
- Overlay classification: all/none/partial file sets (2.1–2.3), no Available overlay (2.4), ordering (2.5, 2.6).
- Lake cleaning edge cases from `tests/fixtures/lakes-typos.geojson`: `confidence: "emedium"` error (3.1), an "Unnamed pond" → null (3.2), duplicate name warning (3.10), missing/duplicate `fid` (3.6).
- Nearest lake: a point inside lake A that is closer to lake B's edge than to A's own edge returns lake A with distance 0 (8.3, 8.4). Two overlapping lakes both containing the point return the one with the lexicographically smaller id.
- Stale-folder recovery: `planRecovery` for each combination of `tmpExists`, `bakExists`, `cityExists` returns the expected actions (delete tmp; restore bak when the city folder is missing; delete bak when both exist) (11.4).
- Geometry rejections: wrong type (4.1), short/unclosed ring (4.2), self-intersection (4.3), out-of-range and bbox/`[lat,lng]`-swap (4.4, 4.5), lake outside coverage (4.6), RFC 7946 orientation (4.8).
- World file: six-line parse (5.1), wrong line count / non-finite naming the line (5.5), degenerate determinant (5.6), corners outside bbox (5.7). Worked corners asserted against the 1914 values above, using `tests/fixtures/bangalore-1914.wld` and width/height 2717 × 2348 passed as parameters.
- RMS: fewer than 3 enabled rows error (6.4); `tests/fixtures/bangalore-1914.jpg.points` asserts ≈ 66 m, and a fixture with inflated residuals checks that the > 150 m branch warns (6.5).
- Stats empty path: `floodPoints === 0` → null share, `headlineAvailable: false`, honest `method` (10.5); banned-word exclusion across all output strings (10.8).
- Reproducibility smoke: run the serialise path twice on a fixture city built from `tests/fixtures/` and compare bytes (complements Property 8). Rebuilding the real `bangalore` data and checking for an empty `git diff` is a manual step for the maintainer, not a unit test.
- Attribution: missing file (12.3), missing overlay/source entry (12.2).
- CLI (integration, 1–3 examples): `data:build` builds all cities and writes outputs (13.1); `data:check` writes nothing and prints the summary on success (13.2, 13.4); missing/unknown `--city` prints known ids and exits non-zero (13.3).

### New dependencies

`package.json` already has `@turf/turf`, `@tmcw/togeojson`, `@xmldom/xmldom`, `tsx`, `vitest` and `fast-check`. The pipeline adds:

- **`sharp`** (runtime dependency) — resize the old-map scan to the web copy (5.8). The only new library needed.

Two npm scripts are added: `"data:build": "tsx scripts/build-data.ts"` and `"data:check": "tsx scripts/data-check.ts"`. A `"test": "vitest run"` script is also added so `npm run test` works per the conventions. No KML-specific new dependency is required; `@tmcw/togeojson` + `@xmldom/xmldom` cover Requirement 14.

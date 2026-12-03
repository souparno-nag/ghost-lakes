# Implementation Plan: Data Pipeline

## Overview

The plan builds the pipeline in TypeScript (Node 20+, `tsx`, Vitest + fast-check), in an order that makes a minimal end-to-end `npm run data:build` for `bangalore` work as early as possible. Task 1 creates the entry points, and each later task adds one stage to the same per-city pipeline and wires it in straight away. Until task 9 the build writes its outputs with a simple interim writer; task 9 replaces it with deterministic serialisation and the atomic staging swap.

**Commit rule (from `.kiro/steering/git-workflow.md`):** each top-level task ends with one Conventional Commit (`feat:`, `test:`, `data:`, `chore:` or `docs:`). Before committing, run `npm run lint` and `npx vitest run` and make sure both pass. Check `git status` and stage specific files only. Add a row to `docs/kiro-log.md` in the same commit.

**Test rule:** unit and property tests read inputs only from `tests/fixtures/`. They never read `data/traced/` or `data/raw/`. Tests pass the original image size 2717 × 2348 px as a parameter instead of reading a JPEG. Property tests run at least 100 cases (`{ numRuns: 100 }`) and carry the comment tag `Feature: data-pipeline, Property <n>: <text>`.

## Tasks

- [ ] 1. Types, city config, config validation and npm scripts
  - [ ] 1.1 Create shared types and the issue model
    - Create `src/cities/types.ts` with `CityConfig`, `SourceSpec`, `OldMapOverlay` (input fields only) and `OverlayResult`, exactly as in the design's Data Models section
    - Create `scripts/lib/types.ts` re-exporting those types and defining `CleanLake`, `CleanCoverage`, `ControlPoint`, `WorldFileTransform`, `FloodPoint`, `Drain`, `CityStats`, `BBox`
    - Create `scripts/lib/result.ts` with `Severity`, `Issue`, `Result<T>`, `error`, `warning`, `hasErrors`, and a pure `formatIssue(issue)` that prints city id, file, fid or line, rule and message
    - _Requirements: 1.1, 1.2, 13.5_

  - [ ] 1.2 Create the Bangalore config and the city template
    - Create `src/cities/bangalore.json` with `id: "bangalore"`, `name`, `center`, `zoom`, `bbox` `[west, south, east, north]`, `presets`, `dataPath`, and one `oldMaps` entry for the 1914 map (id `blr-1914`, year 1914, scale, Wikimedia Commons source URL, public-domain license, and the paths to `data/raw/bangalore/bangalore-1914.jpg`, `.wld`, `.jpg.points`, `data/traced/bangalore/lakes-1914.geojson`, `coverage-1914.geojson`)
    - Choose a `bbox` that contains the centre, every preset and the 1914 corners from the design's worked example
    - Optionally add a 1950s `oldMaps` entry whose files do not exist yet, so it is a Pending_Overlay
    - Create `src/cities/_template.json` with every field as a placeholder, the sentinel id `_template`, and one Pending_Overlay example
    - _Requirements: 1.1, 1.2, 1.7, 2.2, 12.1_

  - [ ] 1.3 Implement config loading and validation in `scripts/lib/config.ts`
    - `loadCityIds(fileNames)` returns city ids from a directory listing passed in, skipping `_template.json`
    - `validateCityConfig(cfg, fileName)` checks required fields and types, `id` equals the file name, bbox ordering, centre and presets inside the bbox, overlays carrying only input fields, and non-empty `source` and `license` on overlays and declared sources
    - `parseCityArg(argv, knownIds)` returns the city id or an error that lists the known ids
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 12.1, 13.3_

  - [ ] 1.4 Write unit tests for config validation in `tests/config.test.ts`
    - id and file-name mismatch, `west >= east` and `south >= north`, centre or preset outside bbox, missing `source` or `license`, template skipped, `parseCityArg` with missing and unknown `--city`
    - Use inline config objects only
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 12.1, 13.3_

  - [ ] 1.5 Add npm scripts, the sharp dependency, `.gitignore` entries and the entry-point skeletons
    - Add `"data:build": "tsx scripts/build-data.ts"`, `"data:check": "tsx scripts/data-check.ts"` and `"test": "vitest run"` to `package.json`
    - Run `npm install sharp` so `sharp` is listed in `dependencies` in `package.json`; it is imported only in `scripts/city-pipeline.ts` and `scripts/build-data.ts`, never in `scripts/lib/`
    - Add `public/data/.tmp-*/` and `public/data/.bak-*/` to `.gitignore`
    - Create `scripts/city-pipeline.ts` (reads input files only, calls the pure functions, returns outputs plus issues) and the two entry points `scripts/build-data.ts` and `scripts/data-check.ts`
    - At this stage both entry points load and validate every config (build) or the `--city` config (check), print each issue with `formatIssue`, and set `process.exitCode` to 1 when any error exists
    - _Requirements: 1.3, 13.1, 13.2, 13.3, 13.5_

- [ ] 2. World file, corners and overlay results
  - [ ] 2.1 Implement `scripts/lib/worldfile.ts`
    - `parseWorldFile` (six finite numbers in order A, D, B, E, C, F; errors name the line number), `determinant`, `pixelToLngLat`, `lngLatToPixel`, `computeCorners(t, widthPx, heightPx)` using pixel positions (−0.5, −0.5), (W−0.5, −0.5), (W−0.5, H−0.5), (−0.5, H−0.5) in TL, TR, BR, BL order
    - Report a degenerate-transform error when `A·E − B·D` is 0
    - _Requirements: 5.1, 5.3, 5.4, 5.5, 5.6_

  - [ ] 2.2 Write property test for the world-file round trip in `tests/worldfile-roundtrip.property.test.ts`
    - **Property 1: World-file transform round-trip**
    - Generate non-degenerate transforms (reject determinant near 0) and pixel positions; pixel → `[lng, lat]` → pixel returns the original within 1e-6 px
    - **Validates: Requirements 5.12**

  - [ ] 2.3 Write property test for corner ordering in `tests/corners.property.test.ts`
    - **Property 2: Corners are a distinct, correctly ordered quadrilateral**
    - Generate north-up transforms with rotation under 45° and dimensions of at least 1 × 1 px; corners are distinct, clockwise in TL, TR, BR, BL order, and TL equals the transform of pixel (−0.5, −0.5)
    - **Validates: Requirements 5.13**

  - [ ] 2.4 Create the world-file fixture and write unit tests in `tests/worldfile.test.ts`
    - Copy `data/raw/bangalore/bangalore-1914.wld` to `tests/fixtures/bangalore-1914.wld`
    - Assert the six-line parse, wrong line count and non-finite value errors naming the line, the degenerate determinant error, and the 1914 corners (TL `[77.5612264, 12.9995215]`, TR `[77.6275012, 13.0097908]`, BR `[77.6363758, 12.9525168]`, BL `[77.5701009, 12.9422476]`, 7 dp) with 2717 × 2348 passed as parameters
    - _Requirements: 5.1, 5.3, 5.4, 5.5, 5.6_

  - [ ] 2.5 Implement overlay classification and the corner bbox check
    - In `scripts/lib/config.ts`: `classifyOverlay(overlay, existing: Set<string>)` returns Available, Pending (with a Warning) or an error listing the missing files; `requireAvailableOverlay` errors when a city has none; `cornersInBbox` errors for any corner outside the bbox
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 5.7_

  - [ ] 2.6 Write unit tests for classification in `tests/overlays.test.ts`
    - All, none and some files present; no Available_Overlay; corner outside bbox
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 5.7_

  - [ ] 2.7 Wire overlays into the pipeline and write `overlays.json`
    - In `scripts/city-pipeline.ts` (IO layer): check which overlay files exist, read the original image width and height with `sharp(path).metadata()`, parse the world file, pass the width and height to the pure `computeCorners`, build one `OverlayResult` per overlay sorted by year then id (`image` and `alignmentRmsM` stay `null` until tasks 3 and 10)
    - Report a Validation_Error naming the image file when `metadata()` fails or returns no `width` or `height`
    - In `scripts/build-data.ts`: when a city has no errors, write `public/data/<city>/overlays.json` with an interim writer (replaced in task 9)
    - _Requirements: 2.1, 2.2, 2.5, 2.6, 5.2, 5.3, 5.4, 5.7_

- [ ] 3. Control points and alignment RMS
  - [ ] 3.1 Implement `scripts/lib/points.ts`
    - `parseControlPoints` skips `#` lines and reads columns by header name
    - `computeAlignmentRmsM(points, t, widthPx, heightPx)` takes the RMS of `residual` over rows with `enable === 1` and scales it by the mean pixel size at the image centre measured with `turf.distance`; errors with fewer than 3 enabled rows
    - `alignmentWarning(cityId, overlayId, rmsM)` returns a Warning when the RMS exceeds 150 m
    - _Requirements: 6.1, 6.2, 6.4, 6.5_

  - [ ] 3.2 Create control-point fixtures and write unit tests in `tests/points.test.ts`
    - Copy `data/raw/bangalore/bangalore-1914.jpg.points` to `tests/fixtures/bangalore-1914.jpg.points`; add `tests/fixtures/points-few-enabled.points` (2 enabled rows) and `tests/fixtures/points-inflated.points` (large residuals)
    - Assert header parsing, 6 enabled rows out of 11, RMS rounding to about 66 m with the `.wld` fixture and 2717 × 2348, the fewer-than-3 error, and the over-150 m Warning
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

  - [ ] 3.3 Wire the RMS into `scripts/city-pipeline.ts`
    - Parse the control-point file per Available_Overlay, set `alignmentRmsM` rounded to the nearest metre, and collect the Warning
    - _Requirements: 6.3, 6.5_

- [ ] 4. Geometry validation, lake cleaning and coverage
  - [ ] 4.1 Implement `scripts/lib/geometry.ts`
    - `validateGeometry` (Polygon or MultiPolygon only, ring length and closure, `turf.kinks` self-intersection naming the fid, finite and in-range positions, positions outside bbox with a possible `[lat, lng]` swap note), `lakeWithinCoverage` via `turf.booleanIntersects`, `roundCoords` to 7 dp, `orientRings` via `turf.rewind`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_

  - [ ] 4.2 Write unit tests for geometry in `tests/geometry.test.ts`
    - Wrong type, short and unclosed rings, a bow-tie self-intersection, out-of-range and swapped coordinates, lake outside coverage, 7 dp rounding, RFC 7946 orientation
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_

  - [ ] 4.3 Implement `scripts/lib/lakes.ts`
    - `lakeId` (`<cityId>-<mapId>-<fid padded to 3>`), `cleanLakes` (confidence check, name trimming and `unnamed` → `null`, `exists_today` default and type check, integer and unique `fid`, `areaM2` via `turf.area` rounded, `sourceMap` and `sourceYear`, duplicate-name Warning, empty-file Warning, `validateGeometry` per feature, coverage containment), `cleanCoverage` (error when there are zero polygons)
    - Values with typos are reported, never corrected
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.12, 4.6, 7.1, 7.2_

  - [ ] 4.4 Create lake fixtures and write unit tests in `tests/lakes.test.ts`
    - Create `tests/fixtures/lakes-valid.geojson` (3–4 small lakes, one with a hole), `tests/fixtures/lakes-typos.geojson` (one `confidence: "emedium"`, two features with the same name, one "Unnamed pond") and `tests/fixtures/coverage-valid.geojson` (one polygon containing the valid lakes)
    - Assert the `emedium` error naming fid and value, the duplicate-name Warning with distinct ids, "Unnamed pond" → `null`, missing and duplicate `fid` errors, non-boolean `exists_today` error, default `existsToday: false`, id format, rounded area, empty lake file Warning, empty coverage error
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.12, 7.2_

  - [ ]* 4.5 Write property test for the lake output schema in `tests/lakes-schema.property.test.ts`
    - **Property 7: Every lake output feature carries the required schema**
    - **Validates: Requirements 11.1, 11.3**

  - [ ] 4.6 Wire lakes and coverage into the pipeline
    - Clean every Available_Overlay's lakes and coverage, combine them, sort lakes by `sourceYear` then `id`, and have the build write `lakes.geojson` and `coverage.geojson` with the interim writer
    - _Requirements: 3.11, 4.7, 4.8, 7.1, 11.1_

- [ ] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 6. Empty flood-point and drain outputs
  - [ ] 6.1 Implement and wire the empty path
    - Add a pure `pendingSourceWarnings(cfg)` to `scripts/lib/config.ts` that returns a Warning for each declared `floodPointSource` or `drainSource` while KML ingestion is not implemented
    - In the pipeline, produce empty FeatureCollections for flood points and drains, and have the build write `flood-points.geojson` and `drains.geojson` on every successful build
    - _Requirements: 9.1, 9.2, 9.3, 11.2_

  - [ ] 6.2 Write unit tests for the empty path in `tests/sources.test.ts`
    - No sources declared gives no Warning; each declared source gives one Warning naming it
    - _Requirements: 9.1, 9.2, 9.3_

- [ ] 7. Lake distance and statistics
  - [ ] 7.1 Implement `scripts/lib/distance.ts`
    - `nearestLakeWithDistance` loops once over lakes using `turf.pointToPolygonDistance(point, geometry, { method: "geodesic", units: "meters" })`, clamps each value with `max(0, raw)`, picks the minimum clamped distance and breaks ties by lexicographic lake id
    - `lakeDistanceM` and `nearestLake` are thin wrappers over it; no hand-written distance formula
    - _Requirements: 8.1, 8.2, 8.3, 8.4_

  - [ ] 7.2 Write property test for non-negative distance in `tests/distance-zero.property.test.ts`
    - **Property 3: Lake distance is non-negative and zero exactly inside**
    - Generators include polygons with holes; compare against `turf.booleanPointInPolygon`
    - **Validates: Requirements 8.2, 8.3**

  - [ ] 7.3 Write property test for reorder invariance in `tests/distance-order.property.test.ts`
    - **Property 4: Lake distance is invariant under reordering**
    - Shuffle the lake array; `lakeDistanceM`, the nearest lake id and its distance stay the same, and the nearest lake's clamped distance equals `lakeDistanceM`
    - **Validates: Requirements 8.4**

  - [ ] 7.4 Write unit tests for nearest-lake rules in `tests/distance.test.ts`
    - A point inside lake A that is closer to lake B's edge than to A's own edge returns lake A with 0 m
    - A point inside two overlapping lakes returns the lake with the lexicographically smaller id
    - A point inside a hole returns a positive distance to the hole edge
    - _Requirements: 8.3, 8.4_

  - [ ]* 7.5 Write property test for monotonic distance in `tests/distance-monotonic.property.test.ts`
    - **Property 5: Lake distance is monotonic moving away from a convex lake**
    - **Validates: Requirements 8.5**

  - [ ] 7.6 Implement `scripts/lib/stats.ts`
    - `computeStats` sets `lakesTraced`, `floodPoints`, `floodPointsWithin100m` (unrounded distance ≤ 100 m), `shareWithin100m` rounded to 2 dp and `headlineAvailable: true` when there are flood points; `floodPointsWithin100m: 0`, `shareWithin100m: null` and `headlineAvailable: false` when there are none
    - `methodSentence` states that no flood-point data has been added yet, or names the source, the 100 m threshold and the traced maps with years
    - `sources` lists title, source URL, license and year of every layer used
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.8, 12.7_

  - [ ] 7.7 Write unit tests for statistics in `tests/stats.test.ts`
    - Empty flood-point path (null share, `headlineAvailable: false`, honest method); exact field set; banned phrases "will flood", "unsafe", "illegal", "encroach" absent from every method sentence and Issue message
    - _Requirements: 10.1, 10.5, 10.6, 10.8_

  - [ ]* 7.8 Write property test for the share in `tests/stats-share.property.test.ts`
    - **Property 6: Share is a valid proportion**
    - **Validates: Requirements 10.7**

  - [ ] 7.9 Wire statistics into the pipeline
    - Compute stats from the combined lakes and the (empty) flood points, and have the build write `stats.json` with the interim writer
    - _Requirements: 10.1, 10.2, 12.7_

- [ ] 8. Attribution file and attribution check
  - [ ] 8.1 Create `docs/ATTRIBUTION.md`
    - The 1914 Bangalore map: overlay id `blr-1914`, publisher Wagner & Debes, Leipzig, 1914, hosted on Wikimedia Commons, public domain, `https://commons.wikimedia.org/wiki/File:Bangalore_1914.jpg`
    - OpenStreetMap data served through OpenFreeMap tiles, ODbL, `https://www.openstreetmap.org/copyright` and `https://openfreemap.org`
    - Open-Meteo, CC BY 4.0, credit line "Weather data by Open-Meteo.com", `https://open-meteo.com`
    - _Requirements: 12.4, 12.5, 12.6_

  - [ ] 8.2 Implement `scripts/lib/attribution.ts`
    - Pure `checkAttribution(text: string | null, path, availableOverlayIds, sourceTitles, cityId)` returns an error naming the expected path when the file is missing, and an error per missing overlay id or source title
    - _Requirements: 12.2, 12.3_

  - [ ] 8.3 Write unit tests for the attribution check in `tests/attribution.test.ts`
    - Missing file, missing overlay id, missing source title, all present
    - _Requirements: 12.2, 12.3_

  - [ ] 8.4 Wire the attribution check into the pipeline
    - Read `docs/ATTRIBUTION.md` (or pass `null` when it is missing) and collect the issues
    - _Requirements: 12.2, 12.3_

- [ ] 9. Deterministic serialisation and atomic write
  - [ ] 9.1 Implement `scripts/lib/serialize.ts`
    - `stableStringify(value, keyOrder)` with an explicit key order per file type, 2-space indent and a trailing newline; `roundNumber` without `-0` or float drift; `sortFeatures`
    - _Requirements: 4.7, 11.5, 11.6, 11.7_

  - [ ] 9.2 Implement `scripts/lib/paths.ts`
    - Pure path builders `outputDir`, `tmpDir` (`public/data/.tmp-<city>/`), `bakDir` (`public/data/.bak-<city>/`), `webImagePath` (`data/<city>/oldmap-<mapId>.jpg`)
    - `planRecovery({ tmpExists, bakExists, cityExists })` returns the actions: delete tmp; restore bak when the city folder is missing; delete bak when both exist
    - _Requirements: 1.8, 5.9, 11.4_

  - [ ] 9.3 Write unit tests for serialisation and recovery in `tests/serialize.test.ts` and `tests/paths.test.ts`
    - `stableStringify` key order independent of input key order, no `-0`, trailing newline
    - `planRecovery` for all 8 combinations of the three flags
    - _Requirements: 1.8, 11.4, 11.6_

  - [ ] 9.4 Replace the interim writer with the atomic staging swap
    - In `scripts/build-data.ts`: run recovery from `planRecovery`, write nothing when a city has errors, otherwise serialise every Output_File with `stableStringify` into `.tmp-<city>/`, rename `<city>/` to `.bak-<city>/`, rename `.tmp-<city>/` to `<city>/`, delete `.bak-<city>/`; on failure delete `.tmp-<city>/` or restore `.bak-<city>/`; catch crashes per city so other cities still build
    - In `scripts/data-check.ts`: run the same pipeline, write nothing, and on success print lake count, coverage polygon count, Available_Overlay ids and RMS per overlay
    - Neither entry point writes under `src/cities/`
    - _Requirements: 1.8, 1.9, 11.2, 11.4, 11.5, 11.6, 13.2, 13.4_

  - [ ]* 9.5 Write property test for reproducible builds in `tests/reproducible.property.test.ts`
    - **Property 8: Builds are reproducible**
    - **Validates: Requirements 11.5, 11.7**

  - [ ]* 9.6 Write CLI and reproducibility smoke tests in `tests/cli.test.ts`
    - Serialise a fixture city built from `tests/fixtures/` twice and compare bytes
    - `data:check` with a missing or unknown `--city` prints the known ids and exits non-zero
    - _Requirements: 11.5, 13.2, 13.3_

- [ ] 10. Web image resize
  - [ ] 10.1 Add the resize rule
    - Add a pure `webImageSize(widthPx, heightPx)` to `scripts/lib/paths.ts`: long side scaled to 2048 px when it is larger, original size otherwise, aspect ratio kept within 1 px
    - _Requirements: 5.8_

  - [ ] 10.2 Write unit tests for the resize rule in `tests/web-image.test.ts`
    - 2717 × 2348 gives 2048 × 1770; an image with long side ≤ 2048 is unchanged; portrait images scale by height
    - _Requirements: 5.8_

  - [ ] 10.3 Generate the Web_Image in the build
    - In `scripts/build-data.ts`, run `sharp(input).resize({ ..., withoutEnlargement: true }).jpeg({ quality: 80 })` into `.tmp-<city>/oldmap-<mapId>.jpg`, set `OverlayResult.image` to the path relative to `public/`, leave the original in `data/raw/` untouched, and write no other image copy
    - Corners still use the original size read with `sharp(path).metadata()` in task 2.7
    - _Requirements: 5.4, 5.8, 5.9, 5.10, 5.11_

- [ ] 11. Checkpoint - Real build for Bangalore and commit the outputs
  - Ensure all tests pass, ask the user if questions arise.
  - Run `npm run data:build` and `npm run data:check -- --city bangalore` on the real data. If the real traced data reports Validation_Errors (for example leftover attribute typos), report them to the user instead of editing `data/traced/`.
  - Run `npm run data:build` a second time and confirm `git diff` shows no change in `public/data/bangalore/`.
  - Commit the generated `public/data/bangalore/` outputs with a `data:` commit; deploys do not run the pipeline.
  - _Requirements: 11.2, 11.5, 13.1, 13.4_

- [ ] 12. KML parsing and flood-point and drain ingestion (optional, scheduled last)
  - [ ]* 12.1 Create the KML fixture and implement `parseKml` in `scripts/lib/kml.ts`
    - Create `tests/fixtures/sample.kml` with Point, LineString and MultiLineString placemarks at known coordinates
    - `parseKml` wraps `@tmcw/togeojson` with `@xmldom/xmldom`, returns `[lng, lat]` coordinates, and returns an error for malformed XML
    - _Requirements: 14.1, 14.2_

  - [ ]* 12.2 Write the KML fixture test in `tests/kml.property.test.ts`
    - **Property 9: KML fixture coordinates are preserved**
    - One feature per placemark, expected geometry types, every coordinate within 1e-7 degrees; malformed XML returns an error
    - **Validates: Requirements 14.2, 14.3**

  - [ ]* 12.3 Implement `kmlToFloodPoints` in `scripts/lib/kml.ts`
    - Point placemarks only (others skipped with a Warning), points outside bbox skipped with a Warning, `nearestLakeId` and `distanceToLakeM` from one `nearestLakeWithDistance` call rounded to the nearest metre, both `null` when there are no lakes
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5_

  - [ ]* 12.4 Write unit tests for flood-point ingestion in `tests/flood-points.test.ts`
    - Non-Point skipped, outside bbox skipped, empty lakes give `null`, id and distance agree
    - _Requirements: 15.2, 15.3, 15.4, 15.5_

  - [ ]* 12.5 Implement `kmlToDrains` in `scripts/lib/kml.ts`
    - LineString and MultiLineString placemarks become LineString features with `id`, `kind` and `source`; unrecognised kind becomes `unknown`
    - _Requirements: 16.1, 16.2_

  - [ ]* 12.6 Write unit tests for drain ingestion in `tests/drains.test.ts`
    - MultiLineString split into LineStrings, unknown kind
    - _Requirements: 16.1, 16.2_

  - [ ]* 12.7 Wire KML ingestion into the pipeline
    - Replace the empty path for declared sources, drop the matching Warning from `pendingSourceWarnings`, and pass flood points to `computeStats` so the method sentence names the source
    - _Requirements: 9.3, 10.6, 15.1, 16.1_

- [ ] 13. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional. Property tests 1–4 (sub-tasks 2.2, 2.3, 7.2, 7.3) are required; properties 5–9 are optional. All of task 12 (Requirements 14–16) is optional.
- Example-based unit tests for the required pipeline stages are not marked optional, because the steering requires pure logic in `scripts/lib/` to be fully tested.
- One small addition beyond the design's module list: `scripts/city-pipeline.ts` holds the read-only orchestration shared by both entry points, including reading the original image size with `sharp(path).metadata()`. File IO and `sharp` stay out of `scripts/lib/`; the pure world-file functions take width and height as parameters, and tests pass 2717 × 2348 without reading the JPEG.
- `scripts/lib/attribution.ts` is also new; the design lists the attribution check as a pipeline stage without naming its module.
- Each task references requirement clauses for traceability. Checkpoints keep the build green before the next stage.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["1.4", "1.5"] },
    { "id": 3, "tasks": ["2.1"] },
    { "id": 4, "tasks": ["2.2", "2.3", "2.4", "2.5"] },
    { "id": 5, "tasks": ["2.6", "2.7"] },
    { "id": 6, "tasks": ["3.1"] },
    { "id": 7, "tasks": ["3.2", "3.3"] },
    { "id": 8, "tasks": ["4.1"] },
    { "id": 9, "tasks": ["4.2", "4.3"] },
    { "id": 10, "tasks": ["4.4", "4.5", "4.6"] },
    { "id": 11, "tasks": ["5"] },
    { "id": 12, "tasks": ["6.1"] },
    { "id": 13, "tasks": ["6.2", "7.1"] },
    { "id": 14, "tasks": ["7.2", "7.3", "7.4", "7.5", "7.6"] },
    { "id": 15, "tasks": ["7.7", "7.8", "7.9"] },
    { "id": 16, "tasks": ["8.1", "8.2"] },
    { "id": 17, "tasks": ["8.3", "8.4"] },
    { "id": 18, "tasks": ["9.1", "9.2"] },
    { "id": 19, "tasks": ["9.3", "9.4"] },
    { "id": 20, "tasks": ["9.5", "9.6"] },
    { "id": 21, "tasks": ["10.1"] },
    { "id": 22, "tasks": ["10.2", "10.3"] },
    { "id": 23, "tasks": ["11"] },
    { "id": 24, "tasks": ["12.1"] },
    { "id": 25, "tasks": ["12.2", "12.3"] },
    { "id": 26, "tasks": ["12.4", "12.5"] },
    { "id": 27, "tasks": ["12.6", "12.7"] },
    { "id": 28, "tasks": ["13"] }
  ]
}
```

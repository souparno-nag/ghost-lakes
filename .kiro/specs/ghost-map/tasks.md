# Implementation Plan: Ghost Map

## Overview

The plan builds the Ghost Lakes web app in TypeScript (Vite + React + MapLibre, Vitest + fast-check) in the order the deadline demands: the traced-data licence first so the Sources_Panel has something real to read, then the shared distance move so the existing pipeline suite stays green, then a **working map with address search and a result card** (the Friday-critical core), then the time slider, the uncertainty halo, the proof and sources panels, and finally Neer's nine system states and the honest-copy checks.

Budget is about one day. Tasks 1–8 are the core; everything after task 8 is additive, so an interrupted day still leaves a usable app. Sub-tasks marked `*` are polish and may be skipped.

**Execution rule (read before starting any task).** When these tasks are executed, the implementing agent does **not** stop to ask questions. Where the requirements, the design or this plan leave a choice open, it makes the most reasonable choice, records the decision in `docs/kiro-log.md`, and continues. It stops only for a test it cannot make pass, or before anything destructive (deleting tracked files, rewriting git history, force-pushing, editing `data/raw/` or `data/traced/`). The checkpoint tasks keep their standard wording, but they too follow this rule.

**Commit rule (from `.kiro/steering/git-workflow.md`):** each top-level task ends with one Conventional Commit (`feat:`, `test:`, `fix:`, `data:`, `docs:`, `chore:`, `style:` or `refactor:`). Before committing, run `npm run lint` and `npx vitest run` and make sure both pass. Check `git status` and stage specific files only. Add a row to `docs/kiro-log.md` in the same commit.

**Test rule:** property tests run at least 100 cases (`{ numRuns: 100 }`) and carry the comment tag `Feature: ghost-map, Property <n>: <text>`. There are exactly three property tests (sub-tasks 5.2, 13.2 and 14.1); every other behaviour is covered by Vitest example tests (Requirement 13.6). Component tests inject a mocked MapLibre map object, so no WebGL or network access is needed. Tests read city data from fixtures under `tests/fixtures/`, except the link-existence and documentation-wording tests, which read the real repository files on purpose.

## Tasks

- [ ] 1. Traced-data licence in `stats.json` and corrected attribution
  - [ ] 1.1 Add the pure traced-data credit to `scripts/lib/stats.ts`
    - Add a pure `tracedDataSource(licenseText: string | null, lakes: CleanLake[], repoFileUrl: string)` that returns one `StatsSource` with `title: "Traced lakes and coverage"`, `license: "CC BY 4.0"`, `source` the GitHub blob URL of `data/LICENSE` on `main`, and `year` the earliest `sourceYear` among the traced lakes
    - Recognise the licence only by the `Attribution 4.0 International` heading of `data/LICENSE`; return a Validation_Error naming the expected path when the text is missing or the heading is not recognised. **There is no MIT fallback and no guessed licence**
    - Extend `computeStats` / `statsSources` to append this entry after the old-map credits, leaving the existing `StatsSource` shape and `stats.json` key order untouched
    - _Requirements: 9.5, 9.6_

  - [ ] 1.2 Write unit tests for the traced-data credit
    - In `tests/stats-traced-license.test.ts`: the CC BY 4.0 heading gives the expected entry; a missing file and an unrecognised heading each give an error naming `data/LICENSE` and no entry; the `year` is the earliest lake `sourceYear`; no entry ever carries the licence "MIT"; the entry is appended after the overlay credits
    - Use inline licence text and inline lakes only
    - _Requirements: 9.5, 9.6_

  - [ ] 1.3 Wire the licence read into the pipeline, rebuild `stats.json`, correct `docs/ATTRIBUTION.md`
    - In `scripts/city-pipeline.ts`: read `data/LICENSE` (ENOENT passed as `null`), pass the text into the statistics stage, and let its error block the build
    - Run `npm run data:build` and commit the regenerated `public/data/bangalore/stats.json`; run it a second time and confirm `git diff` is empty (deploys do not run the pipeline)
    - Correct `docs/ATTRIBUTION.md`: the traced lakes and coverage are **CC BY 4.0**, linked to `data/LICENSE`, in both the summary table and the traced-data section, replacing "MIT (this repository)"
    - _Requirements: 9.5, 9.6, 9.7_

- [ ] 2. Move the distance implementation into `src/lib/geo.ts`
  - [ ] 2.1 Create `src/lib/geo.ts` with the distance implementation and the two point tests
    - Move `lakeDistanceM`, `nearestLakeWithDistance` and `nearestLake` verbatim from `scripts/lib/distance.ts`, replacing the `CleanLake` import with a self-contained `DistanceLake = { id: string; geometry: Polygon | MultiPolygon }`; also export `LngLat` and `NearestLakeResult` (default generic `DistanceLake`)
    - Import nothing from `scripts/`, so the app never depends on the pipeline
    - Add `inCoverage(point, coverage)` using `turf.booleanPointInPolygon` (edges count as inside) and an inclusive `inBbox(point, bbox)` mirroring the pipeline's test
    - _Requirements: 4.1, 4.2, 13.8_

  - [ ] 2.2 Reduce `scripts/lib/distance.ts` to a re-export and keep the existing suite green
    - Replace the file body with a value `export { … }` and a `export type { … }` re-export from `../../src/lib/geo.ts`, leaving no distance implementation behind
    - Run `npx tsc -b` and `npx vitest run`; every existing test, including `tests/distance*.test.ts` and `tests/stats*.test.ts`, must pass with its `scripts/lib/distance.ts` imports unchanged
    - _Requirements: 13.8, 13.9, 13.10_

  - [ ] 2.3 Write unit tests for `inCoverage` and `inBbox`
    - In `tests/geo-coverage.test.ts`: a point inside, on the edge and outside a coverage polygon; a point inside one of several polygons; an empty coverage list; bbox edges and corners count as inside, a point 1e-7° past an edge does not
    - _Requirements: 4.2, 10.5, 14.4_

- [ ] 3. Load the city data
  - [ ] 3.1 Implement `src/lib/data.ts`
    - Pure `parseCityData(config, { overlays, lakes, coverage, stats })` validating each parsed file's shape against `src/cities/types.ts` and the `stats.json` shape, and flattening lake features into `CityLake` (`id`, `name`, `sourceMap`, `sourceYear`, `confidence`, `areaM2`, `existsToday`, `geometry`) and coverage features into `CityCoverage`
    - Treat a missing or malformed file as a load failure with a named reason; invent no field absent from the typed schemas; set `bbox` from the City_Config
    - _Requirements: 2.1, 2.2_

  - [ ] 3.2 Write unit tests for `parseCityData`
    - In `tests/city-data.test.ts`: a valid fixture parses to typed `CityData`; a missing property, a wrong type, a non-polygon lake geometry and a malformed `stats.json` each fail with a reason naming the file; `CityLake.name` keeps `null`
    - Add `tests/fixtures/city/` copies of a small `overlays.json`, `lakes.geojson`, `coverage.geojson` and two `stats.json` variants — one with the traced-data `sources` entry and one without
    - _Requirements: 2.1, 2.2_

  - [ ] 3.3 Implement the `useCityData` and `useOnlineStatus` hooks
    - `src/map/useCityData.ts`: fetch the four files from the City_Config `dataPath` with a timeout, parse with `parseCityData`, expose `loading | ready | error` and a `retry` that refetches
    - `src/map/useOnlineStatus.ts`: return `navigator.onLine` and re-render on the window `online`/`offline` events; this is the only place the app reads connection status, and the value is passed into pure functions as data
    - _Requirements: 2.1, 2.3, 2.6, 2.7_

- [ ] 4. Dark basemap and Map_View
  - [ ] 4.1 Implement `src/map/style.ts`
    - Pure `darkStyleTransform(style)` for the OpenFreeMap `liberty` style: dark background, ink-blue water and land fills, lower label contrast, every `source` left untouched so the tile attribution survives, no key or token added
    - _Requirements: 1.1, 1.2, 1.3_

  - [ ] 4.2 Write unit tests for the dark style transform
    - In `tests/map-style.test.ts`: the background layer is dark; the `openmaptiles` source and its attribution string are unchanged; the source list is unchanged; the input style object is not mutated; no URL gains a key parameter
    - _Requirements: 1.1, 1.2, 1.3_

  - [ ] 4.3 Implement `src/map/MapView.tsx`
    - Effect-only wrapper: create the map from `https://tiles.openfreemap.org/styles/liberty` with `transformStyle: darkStyleTransform`, centre on the City_Config `center` at its `zoom`, place a marker at the Selected_Place in `[lng, lat]` order, and `flyTo`/`easeTo` for search and preset selections
    - Wire a `click` handler that sets the Selected_Place to the clicked `[lng, lat]` and leaves centre, zoom, bearing and pitch unchanged; ignore drag, pan, zoom and control clicks
    - Accept an injected map factory so tests can pass a mock
    - _Requirements: 1.1, 1.4, 1.5, 1.6, 14.1, 14.3_

  - [ ] 4.4 Write example tests for camera, marker and Map_Click
    - In `tests/map-view.test.ts` with a mocked map: initial centre and zoom come from the City_Config; a search or preset selection moves the camera with `[lng, lat]`; the marker position order is `[lng, lat]`; a Map_Click sets the Selected_Place and changes no camera property; a drag-end does not select
    - _Requirements: 1.4, 1.5, 1.6, 13.7, 14.1, 14.3_

- [ ] 5. Verdict evaluation and panel selection
  - [ ] 5.1 Implement `src/lib/evaluate.ts`
    - Pure `evaluatePlace(point, { lakes, coverage, bbox })` returning `inBbox`, `inCoverage`, the unrounded `distanceM`, the `nearest` lake result and the `verdict` from `verdictFor({ inCoverage, distanceM })`
    - Use only the Geo_Module and `src/lib/verdict.ts`; write no second distance function and no second verdict rule
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

  - [ ] 5.2 Write property test for the verdict
    - **Property 1: The verdict is well-formed and honest**
    - In `tests/ghost-map-verdict.property.test.ts`: generate a point, a lake set (including empty) and a coverage set; assert exactly one Verdict kind, that a point outside every coverage polygon is never `not-near`, and that any shown distance is a multiple of 10 m within 5 m of the unrounded Lake_Distance
    - **Validates: Requirements 4.3, 4.4, 4.5, 4.6, 11.2, 13.3**

  - [ ] 5.3 Implement `src/lib/panel.ts`
    - Pure `selectPanel({ online, data, search, hasSelection, evaluation })` returning the Result_Card or one System_State with its Next_Actions, in the design's precedence order: loading, data failure (`data-unavailable` when online, `offline` when not), `rate-limited`, `blocked-offline` → `offline`, `unreachable` (`search-unavailable` when online, `offline` when not), `no-results`, no selection → `welcome`, outside bbox → `outside-the-city`, `not-traced` → `not-traced-yet`, else the card
    - Read online status only from the parameter, never from `navigator`
    - _Requirements: 2.3, 2.4, 2.5, 3.6, 3.7, 3.9, 3.10, 5.7, 10.5, 10.8, 13.1, 14.4_

  - [ ] 5.4 Write unit tests for the `selectPanel` precedence
    - In `tests/panel.test.ts`: every precedence branch; each of the four search failures crossed with `online` true and false, confirming the offline / search-unavailable / data-unavailable split and that `blocked-offline` always gives `offline`; no selection gives `welcome`; outside the bbox gives `outside-the-city`; `not-traced` gives `not-traced-yet`
    - _Requirements: 2.4, 2.5, 3.6, 3.7, 3.9, 3.10, 5.7, 10.5, 10.8, 13.7, 14.4_

- [ ] 6. Address search and presets
  - [ ] 6.1 Implement `src/lib/search.ts`
    - Pure `buildNominatimUrl(text, bbox)` with `format=jsonv2`, `limit=1`, `bounded=1` and `viewbox` from the City_Config bbox
    - Pure `classifyNominatimResponse(status, body)` returning `result` (first result's `[lng, lat]`), `no-results` (HTTP 200, empty), `rate-limited` (429) or `unreachable` (any other error status)
    - _Requirements: 3.1, 3.5, 3.6, 3.10_

  - [ ] 6.2 Write unit tests for the search URL and response classification
    - In `tests/search.test.ts`: the viewbox order and `bounded=1`/`limit=1` params; text URL-encoded; classification for a one-result 200, an empty 200, a 429 and a 500; a malformed body is `unreachable`
    - _Requirements: 3.1, 3.5, 3.6, 3.10_

  - [ ] 6.3 Implement `useNominatimSearch`, `SearchBox.tsx` and `PresetChips.tsx`
    - Query only on explicit submit (Enter or the Search_Submit_Control), never per keystroke; disable the control and Enter for 1 s from the moment the request is sent
    - `fetch` with an `AbortController` at `SEARCH_TIMEOUT_MS = 10000`; abort or network error → `unreachable`; when `navigator.onLine` is false at submit, send nothing and report `blocked-offline`
    - `retry` resubmits the current text under the same rules, including the 1 s disable; the submitted text lives only in component state and is never stored, logged or put in the URL
    - Preset chips set the Selected_Place from the Preset `lngLat` with no Nominatim call, and work offline
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.8, 3.11, 3.12, 3.13_

  - [ ] 6.4 Write example tests for the submit rules, retry and privacy
    - In `tests/search-hook.test.ts` with fake timers and a mocked `fetch`: typing sends nothing; submit sends one request; a second submit within 1 s is blocked and allowed after it; Enter follows the same disable; a 10 s timeout aborts and reports `unreachable`; retry resubmits under the same rules; submitting while offline sends no request; the text is never written to `localStorage`, `sessionStorage`, the URL or the console; a preset tap issues no request
    - _Requirements: 3.2, 3.3, 3.4, 3.8, 3.11, 3.12, 3.13, 13.7_

- [ ] 7. Result card and core wiring
  - [ ] 7.1 Implement `src/features/result-card/format.ts`
    - Pure `formatResultCard(evaluation, oldMaps)` returning the label and `distanceText` from `src/lib/verdict.ts`, the nearest lake name or "an unnamed tank", the source map title (matched by `sourceMap` → `oldMaps[].id`) and year, the confidence as "clearly drawn" / "partly visible" / "faint or cut off at the map edge", and the present-day status as "Still a lake today" / "No longer a lake on today's map"
    - Return `null` for the `not-traced` kind; state no reason a lake is gone; show no distance for the `on` kind
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.9, 11.2, 11.3_

  - [ ] 7.2 Write unit tests for `formatResultCard`
    - In `tests/result-card-format.test.ts`: each confidence phrase; both present-day phrases; a null name gives "an unnamed tank"; the source title and year lookup, including an unknown `sourceMap`; `on` carries no distance while `near` and `not-near` carry "about N m"; `not-traced` returns `null`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 11.2, 13.7_

  - [ ] 7.3 Implement `ResultCard.tsx` and wire `App.tsx`
    - Render every field as text so the verdict, nearest lake and distance are available without the map, with the verdict label as the most prominent text
    - Wire `App.tsx`: `useCityData` + `useOnlineStatus` → state; search, preset and Map_Click set the Selected_Place; `evaluatePlace` then `selectPanel` choose between the card and a placeholder state slot (filled in task 13). Keep the component thin: no verdict, distance or copy rules in JSX
    - _Requirements: 2.7, 5.1, 5.8, 12.4, 13.1, 14.2_

- [ ] 8. Checkpoint - core app answers a place
  - Ensure all tests pass, ask the user if questions arise (following the execution rule above: stop only for a test that cannot be made to pass).
  - Confirm `npm run lint`, `npx tsc -b`, `npx vitest run` and `npm run build` all pass, and that the existing pipeline tests still pass with unchanged imports.

- [ ] 9. Time slider
  - [ ] 9.1 Implement `src/features/time-slider/steps.ts`
    - Pure `sliderSteps(overlays, oldMaps)`: a `today` step first, then one step per `available` overlay ordered oldest first, each labelled `"{year} · {title}"` from the matching `oldMaps` entry; unavailable overlays and overlays with no matching `oldMaps` entry are dropped
    - Pure `earliestAvailableOverlayYear(overlays, oldMaps)` returning the Earliest_Available_Overlay year or `null`
    - _Requirements: 7.1, 7.2, 7.4, 10.10_

  - [ ] 9.2 Write unit tests for the slider steps and the earliest overlay year
    - In `tests/time-slider-steps.test.ts`: today first; unavailable entries omitted; shuffled input still oldest-first; labels from `oldMaps`; all-unavailable gives only `today`; `earliestAvailableOverlayYear` gives 1914 for the Bengaluru fixture, skips unavailable entries and returns `null` when none are available
    - _Requirements: 7.1, 7.2, 7.4, 10.10, 13.7_

  - [ ] 9.3 Implement `TimeSlider.tsx` and the old-map image source in `MapView`
    - An Overlay_Step adds a MapLibre `image` source with the overlay `image` pinned to its four `coordinates` in `[TL, TR, BR, BL]` order, labels the overlay with its title and year, and keeps the Lake_Layer above it; `today` hides the image
    - Moving between steps changes `raster-opacity` to fade; the control is keyboard-operable
    - _Requirements: 7.3, 7.4, 7.5, 7.6_

- [ ] 10. Lake halos and the uncertainty band
  - [ ] 10.1 Implement `haloBands` in `src/map/layers.ts`
    - Pure `haloBands(lakes, overlays)` building three buffer-polygon bands per lake with `turf.buffer(..., { units: 'meters' })`: the bed itself, an uncertainty band at the `alignmentRmsM` of the overlay whose `id` equals the lake's `sourceMap`, and an outer band at `NEAR_THRESHOLD_M` (100 m); each feature carries its lake `id`
    - Export the layer specs that stack the three translucent cyan-teal fills so the edge reads as a soft, feathered halo rather than a hard line; computed once when `CityData` loads
    - _Requirements: 6.1, 6.2, 6.3_

  - [ ] 10.2 Write unit tests for the halo ground widths
    - In `tests/halo-bands.test.ts`: ring points sit at the requested ground distance (the overlay RMS, and 100 m) within 10% at several latitudes across the city and at the zoom extremes the Map_View allows; a lake whose `sourceMap` matches no overlay is handled without crashing; every feature carries its lake id; a lake with a hole keeps its bands
    - _Requirements: 6.2, 6.3, 6.5, 13.7_

  - [ ] 10.3 Render the halo layers and emphasise the nearest lake
    - Add the three fill layers to `MapView` under the old-map image handling from task 9.3, and brighten the matched lake's fills with a paint/filter expression keyed on the lake `id` when the Selected_Place's Nearest_Lake is within the `on` or `near` range
    - Any cosmetic blur sits on top of the buffer geometry and carries no meaning; halo animation respects `prefers-reduced-motion`
    - _Requirements: 6.1, 6.4, 6.5, 12.3_

- [ ] 11. Proof panel and sources panel
  - [ ] 11.1 Implement `src/features/sources/sources.ts`
    - Pure `sourceCredits(stats)` listing every `stats.sources` entry (title, licence, year, link to `source`) followed by the fixed credits: OpenStreetMap via OpenFreeMap under ODbL linking to `openstreetmap.org/copyright`, Nominatim used under its usage policy, and the repository MIT licence linking to the `LICENSE` blob URL on `main`
    - Render the traced-data credit from `stats.sources` with no app-side special case, so a city built before task 1 simply has no such row
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5_

  - [ ] 11.2 Write unit tests for `sourceCredits`
    - In `tests/sources-panel.test.ts`: every `stats.sources` entry appears with its title, licence, year and link; the basemap, Nominatim and MIT credits are present; with the traced-data fixture the row reads "CC BY 4.0" and links to `data/LICENSE`; with the fixture that lacks it, the list is one row shorter and nothing fails; repo-file links use the GitHub `main` blob URL, not a site path
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 13.7_

  - [ ] 11.3 Implement `ProofPanel.tsx` and `SourcesPanel.tsx`
    - `ProofPanel`: the `stats.method` text, the `lakesTraced` count, and each available overlay's `alignmentRmsM` phrased as "about N m" approximate uncertainty, never as a safety judgement; the headline statistic only while `headlineAvailable` is `true`
    - `SourcesPanel`: render `sourceCredits` as a plain list of links; both panels are keyboard-reachable and use plain, serious wording
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 9.1, 11.4_

  - [ ] 11.4 Write example tests for the proof panel
    - In `tests/proof-panel.test.ts`: the headline is hidden when `headlineAvailable` is `false` and shown with its three numbers when `true`; the RMS renders as "about 66 m"; the method text and lake count appear; no Banned_Phrase appears
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 13.7_

- [ ] 12. Write `docs/TRACE_YOUR_CITY.md`
  - A short QGIS walkthrough: georeference the old-map scan in the Georeferencer (Helmert transform, save the world file and the `.points` file), trace the lake outlines, trace one coverage polygon for the area actually checked, and export both layers as GeoJSON with `RFC7946=YES` and `COORDINATE_PRECISION=7` into `data/traced/<city>/`
  - End with the config and build steps (`src/cities/<city>.json`, `npm run data:build`, `npm run data:check -- --city <id>`) and a reminder to add the new layer to `docs/ATTRIBUTION.md`
  - This file is the target of the not-traced-yet Next_Action, and task 13.5 asserts it exists
  - _Requirements: 15.1, 15.2_

- [ ] 13. Neer and the nine system states
  - [ ] 13.1 Implement `src/content/states.ts`
    - Export `SYSTEM_STATE_IDS` (welcome, loading, no-results, search-rate-limited, offline, search-unavailable, data-unavailable, outside-the-city, not-traced-yet), `REPO_FILE_URL`, the `NextAction` type, `TRACE_GUIDE_ACTION` (href the Trace_Guide_URL, `repoPath: 'docs/TRACE_YOUR_CITY.md'`) and `systemState(id, ctx)`
    - Use the design's copy table exactly: the loading copy templated as `Summoning the {year} map…` from the Earliest_Available_Overlay year (falling back to "Summoning the old map…" when none is available), and the outside-the-city and not-traced-yet copy templated from the City_Config `name`
    - Give every state except `loading` at least one Next_Action; `loading` gets none. All state copy lives here, never in JSX
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.9, 10.10, 10.11, 10.12, 10.13, 10.14, 10.15, 10.16, 10.17, 13.2, 15.3_

  - [ ] 13.2 Write property test for every system state
    - **Property 2: Every system state is usable**
    - In `tests/ghost-map-states.property.test.ts`: generate city names and overlay years, seeded with the `name` of every `src/cities/*.json` and the Earliest_Available_Overlay year of every `public/data/*/overlays.json`; for all nine ids assert non-empty copy with no leftover `{…}` placeholder and, except `loading`, at least one Next_Action
    - **Validates: Requirements 10.1, 10.3, 10.4, 10.7, 10.17, 13.4**

  - [ ] 13.3 Render the Neer state panel and wire the Next_Actions
    - A thin state panel component that reads `systemState` and renders the copy with the Neer water-drop mark plus its Next_Action controls: retry buttons, preset chips and external links. Neer appears only in these states, never over a Verdict
    - Wire `App.tsx` so the `selectPanel` result renders this panel in the card slot, with the retry handler bound by situation: a data-load failure reloads the city data, a search failure resubmits the current text
    - _Requirements: 2.6, 3.11, 10.5, 10.6, 10.8, 13.1, 13.2_

  - [ ] 13.4 Write example tests for the exact state copy
    - In `tests/states.test.ts`: the exact strings for welcome, search-rate-limited, offline, search-unavailable and data-unavailable; outside-the-city and not-traced-yet templated to "Bengaluru" from the City_Config; the loading copy reads "Summoning the 1914 map…" for the Bengaluru overlays and falls back when no overlay is available; `loading` has no Next_Action while the other eight each have at least one; Neer is not rendered over a verdict
    - _Requirements: 10.6, 10.9, 10.10, 10.11, 10.12, 10.13, 10.14, 10.15, 10.16, 10.17, 13.7_

  - [ ] 13.5 Write example tests that every Next_Action repo link exists
    - In `tests/link-targets.test.ts`: for every `NextAction` of kind `link` carrying a `repoPath`, assert the file exists on disk relative to the repo root (so `docs/TRACE_YOUR_CITY.md` is a hard requirement of the suite) and that its `href` is the `main` blob URL for that same path; apply the same check to the repo-file hrefs the Sources_Panel emits (`LICENSE`, `data/LICENSE`); assert the guide mentions georeferencing, the coverage polygon, `RFC7946=YES` and `COORDINATE_PRECISION=7`
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 13.7_

- [ ] 14. Honest copy and documentation
  - [ ] 14.1 Write property test for banned phrases
    - **Property 3: No app copy alarms the reader**
    - In `tests/ghost-map-copy.property.test.ts`: generate city names, including the `name` of every `src/cities/*.json`; assert no Verdict label, no `ResultCardModel` string and no State_Copy matches `/will flood|unsafe|illegal|encroach/i`
    - **Validates: Requirements 11.1, 13.5**

  - [ ] 14.2 Update `docs/PROJECT_BRIEF.md`
    - Correct the `confidence` wording to "clearly drawn" / "partly visible" / "faint or cut off at the map edge"
    - Add one section 19 decision-log line recording the ghost-map decisions: three distinct connection states; the loading year taken from the Earliest_Available_Overlay instead of the literal "1955"; the traced data credited CC BY 4.0 with no fallback; the reworded not-traced-yet copy; and the Trace_Guide link
    - _Requirements: 16.1, 16.2_

  - [ ] 14.3 Write example tests for the documented wording
    - In `tests/docs-wording.test.ts`: `docs/PROJECT_BRIEF.md` and `docs/ATTRIBUTION.md` each contain the three confidence phrases; `docs/ATTRIBUTION.md` credits the traced data as "CC BY 4.0" and no longer as MIT; the brief's decision log mentions the five ghost-map decisions
    - _Requirements: 5.10, 9.7, 16.1, 16.2_

- [ ] 15. Accessibility and layout pass
  - [ ] 15.1 Make every control reachable and the theme readable
    - Keyboard reachability and a visible focus ring on the search box, the Search_Submit_Control, preset chips, the Time_Slider and the panel controls; `prefers-reduced-motion` disables camera fly animations and halo animations; the dark palette meets WCAG AA contrast for text and controls; the layout works at 360 px wide and on a laptop
    - _Requirements: 12.1, 12.2, 12.3, 12.5_

  - [ ]* 15.2 Write accessibility smoke tests
    - In `tests/a11y.test.ts`: focus order over search, presets, slider and panel controls; every focusable control has a visible focus style; a reduced-motion flag turns off camera and halo animation; the Result_Card exposes the verdict, nearest lake and distance as text
    - _Requirements: 12.1, 12.3, 12.4_

  - [ ]* 15.3 Write a narrow-viewport layout test
    - A 360 px wide render keeps the search box, the card slot and the Time_Slider visible with no horizontal overflow
    - _Requirements: 12.5_

- [ ] 16. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise (following the execution rule above: stop only for a test that cannot be made to pass).
  - Run `npm run lint`, `npx tsc -b`, `npx vitest run` and `npm run build`; confirm the three property tests each run at least 100 cases and carry their `Feature: ghost-map, Property <n>:` tag, and that `npm run data:check -- --city bangalore` still reports no errors.

## Notes

- Tasks marked with `*` are optional polish and can be skipped for a faster MVP. The three property tests (5.2, 13.2, 14.1) and the example tests named in Requirement 13.7 are **not** optional: the requirements mandate them, which is the same convention the data-pipeline plan follows.
- Exactly three property tests exist, matching Requirements 13.3, 13.4 and 13.5; Requirement 13.6 forbids a fourth. Everything else uses Vitest example tests.
- Tasks 1–8 are the Friday-critical core: the licence fix, the shared distance, and a working map with address search and a result card. Tasks 9–16 add the slider, the halos, the panels, Neer's states and the documentation.
- Task 1 is the only change to the data pipeline. It belongs to the data-pipeline spec's code but is tracked here because the Sources_Panel depends on it; the regenerated `public/data/bangalore/stats.json` is committed, since deploys do not run the pipeline.
- `src/lib/geo.ts` imports nothing from `scripts/`, so the dependency only ever runs `scripts → src`, matching the existing `presets.ts → verdict.ts` edge.
- Each task references requirement clauses for traceability. The two checkpoints keep the build green before the next stage.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "3.1"] },
    { "id": 4, "tasks": ["3.2", "3.3", "4.1"] },
    { "id": 5, "tasks": ["4.2", "4.3", "5.1"] },
    { "id": 6, "tasks": ["4.4", "5.2", "5.3", "6.1"] },
    { "id": 7, "tasks": ["5.4", "6.2", "6.3", "7.1"] },
    { "id": 8, "tasks": ["6.4", "7.2"] },
    { "id": 9, "tasks": ["7.3"] },
    { "id": 10, "tasks": ["8"] },
    { "id": 11, "tasks": ["9.1", "10.1"] },
    { "id": 12, "tasks": ["9.2", "9.3", "10.2"] },
    { "id": 13, "tasks": ["10.3"] },
    { "id": 14, "tasks": ["11.1", "12"] },
    { "id": 15, "tasks": ["11.2", "11.3", "13.1"] },
    { "id": 16, "tasks": ["11.4", "13.2", "13.3"] },
    { "id": 17, "tasks": ["13.4", "13.5", "14.1", "14.2"] },
    { "id": 18, "tasks": ["14.3", "15.1"] },
    { "id": 19, "tasks": ["15.2", "15.3"] },
    { "id": 20, "tasks": ["16"] }
  ]
}
```

# Design Document

## Overview

Ghost Lakes' `ghost-map` feature is the user-facing static web app: a dark MapLibre map of Bengaluru where a visitor types an address (or taps the map, or picks a preset), sees whether that spot sits on or near a former lake bed traced from the 1914 map, slides between the old map and today's streets, and reads how the answer was reached. It loads only files the data pipeline already wrote to `public/data/<city>/` plus the hand-edited `src/cities/<city>.json`. There is no backend and no API key; the only network calls are OpenFreeMap tiles, Nominatim search and (in a later spec) Open-Meteo.

The design follows four hard rules from the steering files and the requirements:

1. **One distance, one verdict.** The distance implementation (`lakeDistanceM`, `nearestLakeWithDistance`, `nearestLake`) moves from `scripts/lib/distance.ts` into `src/lib/geo.ts`; `scripts/lib/distance.ts` becomes a thin re-export so the pipeline and its existing tests keep working unchanged (Requirements 4.1, 13.8–13.10). Verdicts come only from the existing `src/lib/verdict.ts`. The app and `npm run data:check` therefore can never disagree.
2. **Honesty.** Old maps are off by tens of metres, so lake edges are drawn as soft, feathered halos whose width is the real alignment error in ground metres, distances are rounded to 10 m and prefixed "about", and no app-generated copy contains "will flood", "unsafe", "illegal" or "encroach" (`data-honesty.md`, Requirements 6, 11). Playful wording is confined to Neer's system states; verdicts, distances, the proof panel and the sources panel stay plain and serious.
3. **Thin components, pure logic.** Verdict, distance, coverage test, search URL/response handling, which panel to show, result-card formatting, halo geometry, slider-step filtering and all state copy live in pure functions under `src/lib/`, `src/map/`, `src/features/*` and `src/content/states.ts`. React components read those functions and render; they hold no business rules (Requirements 13.1, 13.2).
4. **City-agnostic.** Nothing city-specific is hard-coded in a component. The Active_City is one `CityConfig` from `src/cities/`, and every city name in copy comes from its `name` (Requirements 2.7, 10.17).

### What ships for this spec

In scope: dark basemap, address search, tap/click to pick a place, result card, time slider (1914 ↔ today), lake halos with an uncertainty band, proof panel, sources panel, and Neer's nine system states including a welcome state. Two documentation deliverables are also in scope because app controls point at them: `docs/TRACE_YOUR_CITY.md` (a Next_Action links to it) and corrections to `docs/PROJECT_BRIEF.md` and `docs/ATTRIBUTION.md`. Out of scope (per the requirements Introduction): rain haunting, flood-point and drain layers, the flood-point count on the card, the 1950s AMS overlay, and the guided tour.

### Three distinct connection states

A single catch-all "offline" state is gone. Three different things can go wrong, and the fix differs for each, so each gets its own state and its own Next_Action (Requirements 2.4, 2.5, 3.7–3.10):

| Condition | State |
|---|---|
| `navigator.onLine === false` (search blocked before sending, or any failure while offline) | `offline` |
| Online, Nominatim timed out past the 10 s Search_Timeout, errored on the network, or returned a non-429 HTTP status | `search-unavailable` |
| Online, a required city data file failed to load or failed shape validation | `data-unavailable` |
| Nominatim returned HTTP 429 | `search-rate-limited` |

The full System_State set is therefore nine: `welcome`, `loading`, `no-results`, `search-rate-limited`, `offline`, `search-unavailable`, `data-unavailable`, `outside-the-city`, `not-traced-yet`.

### Verified against the real inputs (3 Dec 2026)

- `public/data/bangalore/overlays.json`: one entry, `id "blr-1914"`, `available: true`, `image "data/bangalore/oldmap-blr-1914.jpg"`, four `[lng,lat]` corners (TL `[77.5612264, 12.9995215]` … BL `[77.5701009, 12.9422476]`), `alignmentRmsM: 66`.
- `lakes.geojson`: 11 Polygon features; `name` is null for three of them; `confidence` spans high/medium/low; `existsToday` is true only for Ulsoor Tank.
- `coverage.geojson`: one Polygon.
- `stats.json`: `lakesTraced: 11`, `floodPoints: 0`, `headlineAvailable: false`, one `sources` entry (the 1914 map). `CityStats.sources` entries are `{ title, source, license, year }` with `year` required.
- `src/cities/bangalore.json`: `name "Bengaluru"`, `center [77.5986, 12.9766]`, `zoom 13`, `bbox [77.45, 12.83, 77.79, 13.15]`, one `oldMaps` entry, six presets, `dataPath "data/bangalore"`.
- `data/LICENSE`: present. Its first non-empty line is `Attribution 4.0 International`, the heading of the Creative Commons Attribution 4.0 International licence text. The short name for the Sources_Panel is therefore **CC BY 4.0**.
- `docs/ATTRIBUTION.md`: currently credits the traced lakes and coverage as "MIT (this repository)" in both the summary table and the traced-data section. That is now wrong and must read CC BY 4.0 (Requirement 9.7).
- `docs/TRACE_YOUR_CITY.md`: does not exist yet (Requirement 15.1).
- Repository remote `https://github.com/souparno-nag/ghost-lakes.git`, default branch `main`, so repo-file links are `https://github.com/souparno-nag/ghost-lakes/blob/main/<path>`.
- OpenFreeMap `liberty` (`https://tiles.openfreemap.org/styles/liberty`): CORS-enabled, needs no key; its `openmaptiles` vector source carries the attribution "OpenFreeMap © OpenMapTiles Data from OpenStreetMap".
- `turf.buffer(lake, metres, { units: 'meters' })` produces ring points sitting the requested distance (66 m / 100 m) from the lake edge to within ~0.3 m at latitudes 0–70°N; buffering all 11 lakes twice takes ~20 ms (checked with the installed `@turf/turf` 7.4.0).

## Decisions and assumptions

All of these are settled by the requirements; none awaits confirmation. They are recorded here because the code and the copy only make sense with the reasoning attached.

1. **Loading copy fills the year from the data, not "1955".** The brief's draft line is "Summoning the 1955 map…", but the only available overlay is 1914 and the 1950s map is out of scope, so a literal "1955" would be untrue, and no city should be able to show a year it has no map for. The loading State_Copy is built as `Summoning the {year} map…`, where `{year}` is the `oldMaps` year of the Earliest_Available_Overlay: among `overlays.json` entries with `available: true`, the one whose matching `oldMaps` entry has the lowest `year`. For Bengaluru this yields **"Summoning the 1914 map…"** (Requirement 10.10). This is a deliberate deviation from the brief's literal copy, recorded here, in the brief's section 19 decision log (Requirement 16.2) and in the kiro-log when implemented.
2. **The loading state has no Next_Action.** Every other state offers at least one; loading offers none (Requirements 10.3, 10.4, 10.7). The property test exempts `loading` from the "has a next action" check.
3. **Connection failures split three ways, driven by `navigator.onLine` plus the kind of failure.** See the table in the Overview. `offline` covers both a search submitted while the browser reports no connection (no request is sent at all, Requirement 3.8) and any failure that happens while offline (Requirements 2.5, 3.9). `search-unavailable` and `data-unavailable` are the online cases, and they differ in what the visitor can still do: search-unavailable offers a retry *and* preset chips, because presets work without the network; data-unavailable offers only a retry, because nothing can be answered until the data loads. Online status is read once by a hook and **passed into** the pure state selector, never read inside it, so the selector stays testable (Requirement 13.1).
4. **The traced-data licence is CC BY 4.0 and reaches the app through `stats.json`.** At runtime the app reads only `public/data/<city>/` and the bundled config, and `data/LICENSE` sits outside `public/`, so the licence name has to arrive through a build step. The pipeline gains a minimal addition: when building a city it reads `data/LICENSE`, confirms the heading `Attribution 4.0 International`, and appends one entry to `stats.json` `sources` — `title "Traced lakes and coverage"`, `license "CC BY 4.0"`, `source` the GitHub blob URL of `data/LICENSE` on `main`, `year` the earliest `sourceYear` among the traced lakes (1914 for Bengaluru). **There is no fallback licence.** If `data/LICENSE` is missing or its heading is not recognised, the build fails with a plain message; the app never guesses a licence or silently claims MIT (`data-honesty.md` rule 3, Requirements 9.5, 9.6). The Sources_Panel then just lists `stats.json` `sources` like any other credit (Requirement 9.1). This is the only pipeline change, it belongs to the data-pipeline spec, and it is the **first task** of this feature. The app is built and tested against both a stats fixture that includes the traced-data entry and one that does not, so it is correct before and after the pipeline change.
5. **`src/lib/geo.ts` owns the distance types; it imports nothing from `scripts/`.** To avoid an app→pipeline dependency (which would pull pipeline-only types into the browser bundle and invert the layering), `geo.ts` defines `LngLat`, `DistanceLake` (`{ id: string; geometry: Polygon | MultiPolygon }`) and `NearestLakeResult` itself. `scripts/lib/types.ts`'s `CleanLake` already satisfies `DistanceLake` structurally, so the pipeline passes its lakes unchanged. The generic default of `NearestLakeResult`/`nearestLakeWithDistance` changes from `CleanLake` to `DistanceLake`; every call site passes an explicit array, so inference is unaffected.
6. **The not-traced-yet copy is rewritten.** The brief's "These maps only cover [areas]" reads as a contradiction for a place that *is* inside the city but outside the traced coverage polygon. The copy is "I haven't wandered this far yet. The old maps I've traced only cover part of {cityName}.", templated from the City_Config `name` exactly like the outside-the-city copy (Requirements 10.16, 10.17), and recorded in the brief's decision log (Requirement 16.2).
7. **Repo-file links point at GitHub, not the deployed site.** Netlify serves only `public/`, so `LICENSE`, `data/LICENSE` and `docs/TRACE_YOUR_CITY.md` are not reachable from the site. Every link to a repository file uses `https://github.com/souparno-nag/ghost-lakes/blob/main/<path>`, and the `NextAction` model keeps the repo-relative path alongside the URL so a test can assert the file exists (Requirements 15.3, 15.4).

## Architecture

### Runtime shape

A single Vite + React SPA. On start it loads the Active_City config (bundled) and fetches the city's four data files; thereafter it answers places entirely in the browser. Only search touches the network per user action.

```mermaid
flowchart TD
    subgraph bundled [Bundled at build time]
      CFG[src/cities/bangalore.json<br/>CityConfig]
      LIB[src/lib: geo.ts, verdict.ts, search.ts, panel.ts<br/>src/content/states.ts]
    end
    subgraph fetched [Fetched from public/data/city/]
      OV[overlays.json]
      LK[lakes.geojson]
      CV[coverage.geojson]
      ST[stats.json]
      IMG[oldmap-blr-1914.jpg]
    end
    subgraph net [External, per action]
      TILES[OpenFreeMap liberty tiles]
      NOM[Nominatim search]
    end

    CFG --> LOADER[City_Data_Loader<br/>useCityData hook]
    OV --> LOADER
    LK --> LOADER
    CV --> LOADER
    ST --> LOADER

    LOADER --> APP[App state: Active_City, data, Selected_Place, slider step, search state, online status]
    APP --> MAP[MapView + layers<br/>halos, old-map image, marker]
    TILES --> MAP
    IMG --> MAP
    APP --> SEARCH[Search feature]
    SEARCH <--> NOM
    APP --> CARD[Result card]
    APP --> SLIDER[Time slider]
    APP --> PROOF[Proof panel]
    APP --> SOURCES[Sources panel]
    APP --> NEER[System states / Neer]

    APP -. evaluatePlace .-> GEO[geo.ts + verdict.ts]
    APP -. selectPanel .-> PANEL[lib/panel.ts]
    PANEL -. systemState .-> STATES[content/states.ts]
    CARD -. formatResultCard .-> FMT[result-card/format.ts]
    MAP -. haloBands/sliderSteps .-> LAYERS[map/layers.ts, time-slider/steps.ts]
```

### Module layout (per `structure.md`)

```
src/
  main.tsx, App.tsx              thin: wiring + state, no business rules
  cities/ types.ts, bangalore.json, _template.json   (existing)
  lib/
    verdict.ts                   (existing) verdictFor, distanceText, NEAR_THRESHOLD_M, DISPLAY_STEP_M
    geo.ts                       NEW: lakeDistanceM, nearestLakeWithDistance, nearestLake,
                                 inCoverage, inBbox; types LngLat, DistanceLake, NearestLakeResult
    evaluate.ts                  evaluatePlace(): pure place -> PlaceEvaluation (verdict + card model)
    search.ts                    buildNominatimUrl, classifyNominatimResponse (pure)
    panel.ts                     selectPanel(): pure (data + search + place + online) -> which panel
    data.ts                      parse/validate the four fetched files into typed CityData (pure)
  map/
    style.ts                     darkStyleTransform() for OpenFreeMap liberty (pure)
    layers.ts                    haloBands(), layer specs, image-overlay spec (pure geometry)
    MapView.tsx                  MapLibre wrapper; effects only
    useCityData.ts               fetch hook -> loading | ready | error
    useNominatimSearch.ts        submit/rate-limit/retry hook (timing side effects)
    useOnlineStatus.ts           navigator.onLine + online/offline events -> boolean
  features/
    search/SearchBox.tsx, PresetChips.tsx
    result-card/ResultCard.tsx, format.ts   (format.ts pure)
    time-slider/TimeSlider.tsx, steps.ts    (steps.ts pure)
    proof/ProofPanel.tsx
    sources/SourcesPanel.tsx, sources.ts    (sources.ts pure: assemble credit list)
  content/
    states.ts                    SYSTEM_STATE_IDS, systemState(id, ctx), NextAction, REPO_FILE_URL
  styles/                        dark theme tokens, focus rings, reduced-motion media query

scripts/lib/distance.ts          becomes a re-export of src/lib/geo.ts (no implementation)
docs/TRACE_YOUR_CITY.md          NEW: the guide the not-traced-yet Next_Action links to
tests/                           new *.test.ts + *.property.test.ts; existing tests unchanged
```

### Moving the distance function (Requirements 13.8–13.10)

`src/lib/geo.ts` holds the sole implementation, lifted verbatim from today's `scripts/lib/distance.ts` with its `CleanLake` import replaced by a self-contained `DistanceLake`. `scripts/lib/distance.ts` becomes:

```ts
// scripts/lib/distance.ts — re-export only; the implementation lives in src/lib/geo.ts (Req 13.9).
export { lakeDistanceM, nearestLake, nearestLakeWithDistance } from '../../src/lib/geo.ts'
export type { LngLat, DistanceLake, NearestLakeResult } from '../../src/lib/geo.ts'
```

This compiles and runs with the existing toolchain, confirmed against the repo:

- **tsx / pipeline:** `tsconfig.node.json` already includes `scripts` and `tests` and already compiles files it imports from `src/` — `scripts/lib/presets.ts` imports `src/lib/verdict.ts` today, and `tsc --listFilesOnly` shows `src/lib/verdict.ts` and `src/cities/types.ts` pulled into the node project. A relative `../../src/lib/geo.ts` import resolves the same way. `tsc -b` passes.
- **Vite / app:** `geo.ts` lives under `src`, so `tsconfig.app.json` (`include: ["src"]`) type-checks it and Vite bundles it. It uses only `@turf/turf` and `geojson` types — browser-safe, no Node APIs.
- **Vitest:** resolves `.ts` paths directly; existing `tests/distance*.test.ts` and `tests/stats*.test.ts` import from `scripts/lib/distance.ts` and keep working through the re-export, with their imports unchanged (Requirement 13.10).
- **No cycle:** `geo.ts` imports nothing from `scripts/`, so `src` never depends on `scripts`. The dependency only runs `scripts → src`, matching the existing `presets.ts → verdict.ts` edge.

`verbatimModuleSyntax` is satisfied by splitting the re-export into a value `export {…}` and a `export type {…}`.

### Basemap and dark restyle (Requirement 1)

`MapView` creates the map from `https://tiles.openfreemap.org/styles/liberty` and applies `style.ts`'s `darkStyleTransform` through MapLibre's `transformStyle`, which edits the style after fetch but before commit. The transform:

- sets the `background` layer and water/land fills to near-black / ink-blue tokens and lowers label contrast (`design.md` mood);
- leaves every `source` untouched, so the `openmaptiles` source keeps its attribution string, which MapLibre renders in the map corner (Requirement 1.3);
- adds no key or token (Requirement 1.2).

Because `transformStyle` returns a plain style object, the recolouring logic is a pure function of the fetched style and is unit-tested without a live map (e.g. "background is dark", "source list and attribution preserved").

### Application state

`App.tsx` holds a small state object and passes slices down; it contains no rules.

```ts
interface AppState {
  data: LoadState            // 'loading' | { kind: 'ready'; city: CityData } | { kind: 'error' }
  selected: SelectedPlace | null   // { lngLat: LngLat; origin: 'search' | 'preset' | 'map' }
  step: SliderStepId         // 'today' by default
  search: SearchUiState      // idle | submitting | { failure } (from the search hook)
  online: boolean            // from useOnlineStatus
}
```

The **current panel** is derived, not stored: `selectPanel` (below) is a pure function of `data`, `selected`, its evaluation, `search` and `online`, and returns either the result card or one System_State. This keeps "which panel shows" testable and out of JSX.

## Components and Interfaces

All positions are `[lng, lat]` (GeoJSON order), distances in metres, CRS EPSG:4326. Pure functions never touch the DOM, the map or the network.

### `src/lib/geo.ts` — geometry (the shared distance)

```ts
export type LngLat = readonly [lng: number, lat: number]
export type DistanceLake = { id: string; geometry: Polygon | MultiPolygon }
export interface NearestLakeResult<L extends DistanceLake = DistanceLake> { lake: L; distanceM: number }

export function nearestLakeWithDistance<L extends DistanceLake>(point: LngLat, lakes: readonly L[]): NearestLakeResult<L> | null
export function lakeDistanceM(point: LngLat, lakes: readonly DistanceLake[]): number | null
export function nearestLake<L extends DistanceLake>(point: LngLat, lakes: readonly L[]): L | null

/** True when the point lies inside (or on the edge of) at least one coverage polygon. turf.booleanPointInPolygon. */
export function inCoverage(point: LngLat, coverage: readonly { geometry: Polygon | MultiPolygon }[]): boolean

/** Inclusive bbox test; edges count as inside. bbox is [west, south, east, north]. */
export function inBbox(point: LngLat, bbox: readonly [number, number, number, number]): boolean
```

The three distance functions are the current implementation unchanged (see the file header in today's `distance.ts`): a signed `pointToPolygonDistance` clamped to `max(0, raw)`, with `booleanPointInPolygon` forcing 0 on hole edges, nearest chosen by smallest clamped distance, ties by smaller `id`, input order irrelevant. `inCoverage` and `inBbox` are new small helpers the app needs; `inBbox` mirrors the pipeline's existing inclusive test.

### `src/lib/evaluate.ts` — place → verdict (Requirements 4, 14.2)

```ts
export interface PlaceEvaluation {
  inBbox: boolean
  inCoverage: boolean
  distanceM: number | null                 // unrounded Lake_Distance, null when no lakes
  nearest: NearestLakeResult<CityLake> | null
  verdict: Verdict                          // from verdictFor
}

export function evaluatePlace(point: LngLat, data: Pick<CityData, 'lakes' | 'coverage' | 'bbox'>): PlaceEvaluation
```

`evaluatePlace` computes `covered = inCoverage(point, coverage)`, `nearest = nearestLakeWithDistance(point, lakes)`, `distanceM = nearest?.distanceM ?? null`, then `verdict = verdictFor({ inCoverage: covered, distanceM })` — identical to how `scripts/lib/presets.ts` does it, so the app and `data:check` agree (Requirements 4.1–4.3). `selectPanel` decides what to render from it: outside `bbox` → outside-the-city state (Requirements 10.5, 14.4); `verdict.kind === 'not-traced'` → not-traced-yet state (Requirement 5.7); otherwise the result card.

### `src/lib/panel.ts` — which panel shows (Requirements 2.3–2.5, 3.6–3.10, 5.7, 10.5, 10.8)

One pure function decides between the Result_Card and a System_State. Online status is a parameter, not a global read, so every branch is testable without touching `navigator`.

```ts
export type SearchFailure = 'no-results' | 'rate-limited' | 'unreachable' | 'blocked-offline'

export interface PanelInput {
  online: boolean                        // from useOnlineStatus; never read inside this module
  data: 'loading' | 'ready' | 'failed'
  search: SearchFailure | null           // the latest unresolved search failure, else null
  hasSelection: boolean
  evaluation: PlaceEvaluation | null     // null unless data is ready and a place is selected
}

export type Panel =
  | { kind: 'card' }
  | { kind: 'state'; state: SystemStateId; nextActions: NextAction[] }

export function selectPanel(input: PanelInput): Panel
```

Precedence, highest first:

1. `data === 'loading'` → `loading`.
2. `data === 'failed'` → `online ? 'data-unavailable' : 'offline'` (Requirements 2.4, 2.5). Its retry re-runs the data load (Requirement 2.6).
3. `search === 'rate-limited'` → `search-rate-limited` (Requirement 3.10).
4. `search === 'blocked-offline'` → `offline`. The submit was refused before any request went out (Requirement 3.8), so this never becomes `search-unavailable` even if the connection returns.
5. `search === 'unreachable'` → `online ? 'search-unavailable' : 'offline'` (Requirements 3.7, 3.9).
6. `search === 'no-results'` → `no-results` (Requirement 3.6).
7. `!hasSelection` → `welcome` (Requirement 10.8).
8. `evaluation.inBbox === false` → `outside-the-city` (Requirements 10.5, 14.4).
9. `evaluation.verdict.kind === 'not-traced'` → `not-traced-yet` (Requirement 5.7).
10. Otherwise → `{ kind: 'card' }`.

The returned `nextActions` come from `systemState(id, ctx)`, so the table in `states.ts` stays the single source of both copy and actions.

### `src/lib/search.ts` — Nominatim request/response (Requirement 3, pure parts)

```ts
export function buildNominatimUrl(text: string, bbox: readonly [number, number, number, number]): string
// https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&bounded=1
//   &viewbox=<west,north,east,south>&q=<encoded text>

export type SearchOutcome =
  | { kind: 'result'; lngLat: LngLat }      // first result's [lon, lat]
  | { kind: 'no-results' }                  // HTTP 200, empty array
  | { kind: 'rate-limited' }                // HTTP 429
  | { kind: 'unreachable' }                 // any other HTTP error status

export function classifyNominatimResponse(status: number, body: unknown): SearchOutcome
```

`classifyNominatimResponse` is a pure decision table over status + parsed body. Network errors and timeouts never reach it; the hook raises `unreachable` for those. `unreachable` is deliberately *not* called "offline" — only `selectPanel`, holding the online flag, decides whether an unreachable service means the visitor is offline or the service is down. `limit=1` keeps us well under policy; `viewbox` + `bounded=1` restrict results to the city (Requirement 3.1).

### `src/map/useOnlineStatus.ts` and `src/map/useNominatimSearch.ts`

`useOnlineStatus` returns `navigator.onLine` and re-renders on the window `online`/`offline` events. It is the only place the app reads connection status; the value flows into `selectPanel` as data.

`useNominatimSearch` owns the timing side effects the pure layer cannot:

- Query only on explicit submit (Enter or the Search_Submit_Control), never per keystroke (Requirement 3.2).
- If `online` is false at submit, send nothing and report `blocked-offline` (Requirements 3.8).
- On submit, disable the Search_Submit_Control (and Enter) for 1 s from the moment the request is sent, so at most one request per second (Requirements 3.3, 3.4). A `lastSentAt` timestamp plus a disabled flag; tests use fake timers.
- `fetch` with an `AbortController` firing at `SEARCH_TIMEOUT_MS = 10000` (Search_Timeout). Abort or network error → `unreachable`.
- Otherwise classify the response with `classifyNominatimResponse`; a `result` sets Selected_Place and clears the failure, anything else is stored as the current `SearchFailure`.
- Retry re-submits the current text under the same rules, including the 1 s disable (Requirement 3.11).
- The submitted text is held only in component state for the in-flight request; it is never written to storage, logged, or put in the URL (Requirement 3.13). Browsers send a Referer that identifies the app, satisfying the Nominatim "identify your application" rule; no custom header is needed.

Presets bypass the hook entirely: tapping a preset sets Selected_Place to its `lngLat` with no Nominatim call, and works while offline (Requirement 3.12).

### `src/map/layers.ts` — lake halos (Requirement 6)

```ts
export interface HaloBands {
  bed: FeatureCollection<Polygon | MultiPolygon>        // the lake itself
  uncertainty: FeatureCollection<Polygon | MultiPolygon> // buffer to >= alignmentRmsM
  near: FeatureCollection<Polygon | MultiPolygon>        // buffer to 100 m (the 'near' threshold)
}
export function haloBands(lakes: CityLake[], overlays: OverlayResult[]): HaloBands
```

Each band is built with `turf.buffer(lakeGeometry, metres, { units: 'meters' })`: the uncertainty band to the `alignmentRmsM` of the overlay whose `id` equals the lake's `sourceMap` (Requirement 6.2), the near band to `NEAR_THRESHOLD_M` = 100 m (Requirement 6.3). Each feature carries its lake `id` so a single lake can be emphasised (Requirement 6.4).

**Why buffer polygons, not pixel line widths.** The honest, zoom-correct requirement (6.5) is that the halo's *ground* width stays at its metre value within 10% / 1 px at every zoom and every lake latitude. A fixed `line-width`/`line-blur` in screen pixels fails this: at the city zoom the same pixel width is a different number of metres than when zoomed out, and the metres-per-pixel also changes with latitude. A buffer polygon is defined in `[lng, lat]`, so MapLibre reprojects it per frame and renders it at the correct ground size at *every* zoom and latitude by construction, with zero per-frame recomputation. The check above confirmed the ring sits within ~0.3 m of the requested distance across 0–70°N. The soft, feathered edge the design calls for (an honest depiction of uncertainty, not a hard line) is produced by stacking the three translucent fills — bed (brightest), uncertainty (mid), near (faintest cyan-teal) — each a buffer polygon, so the fade itself is ground geometry and stays correct at every zoom. Any purely cosmetic blur is layered on top and carries no meaning. Emphasis (6.4) brightens the matched lake's fills via a `filter`/paint expression keyed on the lake `id`, not by regeometry.

Buffers are computed once when `CityData` loads (≈20 ms for 11 lakes) and held in app state; they are recomputed only if the data changes.

### `src/features/result-card/format.ts` — card model (Requirement 5)

```ts
export interface ResultCardModel {
  label: string                 // verdict.label (on/near/not-near)
  distanceText: string | null   // verdict.distanceText ("about N m"); null for 'on'
  lakeName: string              // nearest.name ?? 'an unnamed tank'
  sourceMapTitle: string        // oldMaps[sourceMap].title
  sourceYear: number            // nearest lake sourceYear
  confidenceText: string        // 'clearly drawn' | 'partly visible' | 'faint or cut off at the map edge'
  todayText: string             // 'Still a lake today' | 'No longer a lake on today's map'
}

export function formatResultCard(evaluation: PlaceEvaluation, oldMaps: OldMapOverlay[]): ResultCardModel | null
```

Returns `null` for the `not-traced` kind (the card slot shows the not-traced-yet state instead). The confidence and today vocabularies are fixed maps (Requirements 5.5, 5.6); the source title is looked up by `nearest.lake.sourceMap === oldMaps[i].id` (Requirement 5.4). The card renders every field as text so the answer is complete without the map (Requirements 5.8, 12.4), and it states no reason a lake is gone (Requirement 5.9). `docs/ATTRIBUTION.md` already uses the same three confidence phrases and `docs/PROJECT_BRIEF.md` must be corrected to match; tests assert both (Requirements 5.10, 16.1).

### `src/features/time-slider/steps.ts` — slider steps (Requirement 7)

```ts
export interface SliderStep { id: 'today' | string; label: string; overlay: OverlayResult | null }
export function sliderSteps(overlays: OverlayResult[], oldMaps: OldMapOverlay[]): SliderStep[]
```

Returns `today` first, then one step per overlay with `available === true`, ordered oldest first by the matching `oldMaps` year; unavailable overlays are dropped (Requirements 7.1, 7.2). Each overlay step's `label` is `"{year} · {title}"` from the matching `oldMaps` entry (Requirement 7.4). `MapView` renders the chosen step: an overlay step adds a MapLibre `image` source with the overlay's `image` pinned to its `coordinates` in `[TL, TR, BR, BL]` order (already that order in `overlays.json`) and fades `raster-opacity`; `today` hides the image and leaves the halos as ghost outlines over the dark basemap (Requirements 7.3, 7.5, 7.6).

The same "earliest available overlay" rule feeds the loading copy, so it lives in one exported helper next to `sliderSteps`:

```ts
export function earliestAvailableOverlayYear(overlays: OverlayResult[], oldMaps: OldMapOverlay[]): number | null
```

### `src/features/proof/ProofPanel.tsx` and `src/features/sources/sources.ts`

`ProofPanel` renders `stats.method`, `stats.lakesTraced`, and each available overlay's `alignmentRmsM` as "about N m" approximate uncertainty (never a safety judgement); it shows the headline figure only while `stats.headlineAvailable` is true, which is currently false, so it is hidden (Requirements 8.1–8.5).

```ts
export interface Credit { title: string; license: string; year?: number; href: string }
export function sourceCredits(stats: CityStats): Credit[]
```

`sourceCredits` returns every `stats.sources` entry (title, license, year, link to `source`) followed by three fixed credits: the basemap (OpenStreetMap via OpenFreeMap, ODbL, link to `openstreetmap.org/copyright`), Nominatim (OSM search under its usage policy), and the repository MIT licence (link to the `LICENSE` blob URL on `main`, since the deployed site does not serve it) (Requirements 9.1–9.4). The traced-data credit — "Traced lakes and coverage", CC BY 4.0, linking to `data/LICENSE` on GitHub — arrives inside `stats.sources` from the pipeline addition in Decision 4, so Requirements 9.5 and 9.6 are satisfied by rendering the list with no app-side special case. A test covers a stats fixture with and without the traced-data entry.

### `src/content/states.ts` — Neer and the nine system states (Requirement 10)

```ts
export const SYSTEM_STATE_IDS = [
  'welcome',
  'loading',
  'no-results',
  'search-rate-limited',
  'offline',
  'search-unavailable',
  'data-unavailable',
  'outside-the-city',
  'not-traced-yet',
] as const
export type SystemStateId = (typeof SYSTEM_STATE_IDS)[number]

/** The repository's public GitHub tree, used because the deployed site serves only `public/`. */
export const REPO_FILE_URL = 'https://github.com/souparno-nag/ghost-lakes/blob/main'

export type NextAction =
  | { kind: 'retry' }
  | { kind: 'presets' }
  /** An external link. `repoPath`, when present, is the repo-relative file the URL points at. */
  | { kind: 'link'; href: string; label: string; repoPath?: string }

export const TRACE_GUIDE_ACTION: NextAction = {
  kind: 'link',
  href: `${REPO_FILE_URL}/docs/TRACE_YOUR_CITY.md`,
  label: 'Help trace this area',
  repoPath: 'docs/TRACE_YOUR_CITY.md',
}

export interface StateContext { cityName: string; oldestOverlayYear: number | null }
export interface SystemStateView { id: SystemStateId; copy: string; nextActions: NextAction[] }

export function systemState(id: SystemStateId, ctx: StateContext): SystemStateView
```

The table — all copy lives here, none in JSX (Requirements 10.1, 13.2):

| id | copy | nextActions |
|---|---|---|
| welcome | "Type an address, or tap a place below, to see whether a lake once lay there." (10.9) | `[presets]` |
| loading | `Summoning the {oldestOverlayYear} map…` → "Summoning the 1914 map…" (10.10) | `[]` (10.4) |
| no-results | "Even ghosts get lost. I couldn't find that one." (brief 11.1, 10.2) | `[presets]` |
| search-rate-limited | "The search service needs a breather. Try again in a few seconds." (10.11) | `[retry]` |
| offline | "You're offline. The ghosts will wait." (brief 11.1, 10.12) | `[retry]` |
| search-unavailable | "I can't reach the search service right now. Try again, or tap a place below." (10.13) | `[retry, presets]` |
| data-unavailable | "The old maps didn't load. Let's try that again." (10.14) | `[retry]` |
| outside-the-city | `That spot is beyond the edges of my old maps. I only haunt {cityName} for now.` (10.15) | `[presets]` |
| not-traced-yet | `I haven't wandered this far yet. The old maps I've traced only cover part of {cityName}.` (10.16) | `[TRACE_GUIDE_ACTION]` |

`{cityName}` always comes from the Active_City `CityConfig.name`, templated identically in the outside-the-city and not-traced-yet copy (Requirements 10.15–10.17). `loading` falls back to "Summoning the old map…" when `oldestOverlayYear` is null (no available overlay). Neer (an original water-drop mark; not Kiro's ghost) appears only in these nine states, never over a Verdict (Requirement 10.6). The welcome state shows once the city data has loaded and no place is selected (Requirement 10.8).

Every state except `loading` carries at least one Next_Action, and the retry action's meaning is set by the caller: a retry on `data-unavailable`, or on `offline` after a failed data load, re-runs the City_Data_Loader (Requirement 2.6); a retry on `search-rate-limited`, `search-unavailable`, or `offline` after a search attempt resubmits the current text through the search hook (Requirement 3.11). `selectPanel` already knows which situation produced the state, so `App.tsx` wires the right handler without a rule of its own.

### `src/map/MapView.tsx` and markers (Requirements 1, 14)

`MapView` is effect-only: it creates the map, applies the dark transform, adds the halo sources/layers and (per step) the image source, places a marker at Selected_Place, and wires a `click` handler. A click that is not a drag/zoom and not on a control sets Selected_Place to `[lng, lat]` **without** moving the camera (the handler only updates state; centre, zoom, bearing and pitch stay put) (Requirements 14.1, 14.3). Search and preset selections move the camera to the place with `flyTo`/`easeTo` (Requirement 1.5), which MapLibre turns into an instant jump under `prefers-reduced-motion` (Requirement 12.3). The marker uses `[lng, lat]` order (Requirement 1.6).

## Data Models

Fetched files reuse the existing types; the app adds a small bundle of parsed data. No field is invented beyond `src/cities/types.ts` and `scripts/lib/types.ts`.

```ts
// Parsed, validated city data held in app state after loading (src/lib/data.ts)
export interface CityData {
  config: CityConfig                         // bundled src/cities/<city>.json
  overlays: OverlayResult[]                  // overlays.json
  lakes: CityLake[]                          // lakes.geojson features -> props + geometry
  coverage: CityCoverage[]                   // coverage.geojson features
  stats: CityStats                           // stats.json
  bbox: readonly [number, number, number, number] // = config.bbox
}

// Lake feature flattened for the app; matches lakes.geojson props + geometry (geo-conventions schema)
export interface CityLake {
  id: string
  name: string | null
  sourceMap: string
  sourceYear: number
  confidence: 'high' | 'medium' | 'low'
  areaM2: number
  existsToday: boolean
  geometry: Polygon | MultiPolygon          // satisfies DistanceLake
}
export interface CityCoverage { sourceMap: string; sourceYear: number; geometry: Polygon | MultiPolygon }

// Re-used unchanged from src/cities/types.ts: CityConfig, OldMapOverlay, OverlayResult
// Re-used (shape) from scripts/lib/types.ts: CityStats
```

`CityStats` for the app mirrors the pipeline's `stats.json` shape (`lakesTraced`, `floodPoints`, `floodPointsWithin100m`, `shareWithin100m`, `headlineAvailable`, `method`, `sources[]` of `{ title, source, license, year }`); the app reads it, never writes it. `data.ts` validates each file's shape on load and treats a malformed or missing file as a load failure (Requirements 2.4, 2.5).

### Load state

```ts
type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; city: CityData }
  | { kind: 'error'; retry: () => void }
```

### Documentation deliverables

Two docs are part of this feature because app controls and app copy depend on them. They are prose, not modules, so the design only fixes what they must contain.

- **`docs/TRACE_YOUR_CITY.md`** (new, Requirements 15.1–15.3). A short QGIS walkthrough: georeference the old-map scan with the Georeferencer (Helmert transform, save the world file and `.points`), trace the lake outlines, trace one coverage polygon for the area actually checked, and export both layers as GeoJSON with `RFC7946=YES` and `COORDINATE_PRECISION=7` into `data/traced/<city>/`. The not-traced-yet state's `TRACE_GUIDE_ACTION` links to its blob URL on `main`.
- **`docs/PROJECT_BRIEF.md`** (edited, Requirements 16.1, 16.2). The confidence wording is corrected to "clearly drawn" / "partly visible" / "faint or cut off at the map edge", matching Requirement 5.5 and the result card. The section 19 decision log gains one line recording the five ghost-map decisions: three distinct connection states, the loading year templated from the Earliest_Available_Overlay instead of "1955", the traced data under CC BY 4.0 with no fallback, the reworded not-traced-yet copy, and the Trace_Guide link.
- **`docs/ATTRIBUTION.md`** (edited, Requirement 9.7). The traced lakes and coverage are credited as **CC BY 4.0** with a link to `data/LICENSE`, in both the summary table and the traced-data section; they currently read "MIT (this repository)", which is wrong now that `data/LICENSE` exists.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The prework classified every acceptance criterion. `ghost-map` is mostly map rendering, camera moves, network I/O and layout, which are covered by example, mock and integration tests (see Testing Strategy). Only three clusters are pure logic with a meaningful universal invariant, and the requirements call out exactly these three property tests (13.3, 13.4, 13.5, and 13.6 which forbids a fourth). After reflection the verdict cluster (4.3–4.6, 11.2) collapses to one property, the state-table cluster (10.7, 10.17) to one, and the banned-phrase cluster (11.1) to one. Rejected as redundant, as fixed decision tables better served by examples, or as re-testing a third-party library: slider-step ordering, halo buffer accuracy (re-tests `turf.buffer`; one multi-latitude example instead), Nominatim response classification, and the `selectPanel` precedence table (a nine-branch decision table with no input space worth generating — exhaustive examples cover it).

### Property 1: The verdict is well-formed and honest

*For all* selected places (any `[lng, lat]`), any set of traced lake polygons (including the empty set) and any set of coverage polygons, the Verdict_Engine returns exactly one Verdict kind among `on`, `near`, `not-near` and `not-traced`; a place outside every coverage polygon never returns `not-near` (it returns `not-traced`); and whenever a distance is shown, the displayed distance is a multiple of 10 m and lies within 5 m of the unrounded Lake_Distance.

**Validates: Requirements 4.3, 4.4, 4.5, 4.6, 11.2, 13.3**

### Property 2: Every system state is usable

*For all* city names and earliest-available-overlay years, and for every one of the nine states defined in `src/content/states.ts` — `welcome`, `loading`, `no-results`, `search-rate-limited`, `offline`, `search-unavailable`, `data-unavailable`, `outside-the-city`, `not-traced-yet` — the State_Copy is non-empty and contains no unfilled template placeholder, and every state except `loading` offers at least one Next_Action.

**Validates: Requirements 10.1, 10.3, 10.4, 10.7, 10.17, 13.4**

### Property 3: No app copy alarms the reader

*For all* city names, no Verdict label, no Result_Card string and no State_Copy contains any Banned_Phrase ("will flood", "unsafe", "illegal", "encroach"), with State_Copy built from the `name` of every City_Config in `src/cities/`.

**Validates: Requirements 11.1, 13.5**

## Error Handling

- **Data load failure (Requirements 2.4–2.6).** `useCityData` fetches the four files with a timeout; any rejection, non-OK status or shape-validation failure resolves to `{ kind: 'error' }`. `selectPanel` turns that into `data-unavailable` while `online` is true and into `offline` while it is false, each with a retry that re-runs the fetch. Nothing else renders until data is ready.
- **Search submitted while offline (Requirement 3.8).** `useNominatimSearch` sends no request and reports `blocked-offline`, which always maps to the `offline` state (retry). Preset chips still work, because presets need no network (Requirement 3.12).
- **Search failures while online (Requirements 3.6, 3.7, 3.10).** HTTP 429 → `search-rate-limited` (retry). Empty 200 result → `no-results` (presets). Network error, abort after the 10 s Search_Timeout, or any other HTTP error status → `search-unavailable` (retry + presets).
- **Search failure while offline (Requirement 3.9).** The same `unreachable` outcome maps to `offline` instead, because the connection, not the service, is the thing to fix.
- **Retry semantics (Requirements 2.6, 3.11).** A retry on `data-unavailable`, or on `offline` after a failed data load, reloads the city data. A retry on `search-rate-limited`, `search-unavailable`, or `offline` after a search attempt resubmits the current text under the full submit rules, including the 1 s disable.
- **Place outside the city (Requirements 10.5, 14.4).** A searched, preset or clicked place outside `config.bbox` shows the outside-the-city state instead of the card; it never calls the verdict engine for an answer it cannot honestly give.
- **Not-traced place (Requirement 5.7).** Inside the bbox but outside every coverage polygon, `verdictFor` returns `not-traced` and the card slot shows the not-traced-yet state, whose Next_Action links to the Trace_Guide.
- **Missing/empty optional data.** Empty `lakes` → `lakeDistanceM` returns null and `verdictFor` yields `not-near` inside coverage (Requirement 4.6). No available overlay → the slider shows only `today` and the loading copy falls back to "Summoning the old map…"; the join from `OverlayResult.id` to a year uses `oldMaps[id].year`, and a missing match is treated as unavailable rather than crashing.
- **Missing traced-data credit.** A `stats.json` without the traced-data `sources` entry (a city built before the pipeline change) renders a Sources_Panel without that row rather than failing; the pipeline, not the app, is where the missing licence is an error (Decision 4).
- **Malformed geometry/point.** The geo functions throw `RangeError` only for programmer errors (out-of-range point, non-finite distance); app inputs come from validated data and the map, so these are guarded at the edge and surfaced as a dev-time error, not shown to users.
- **Invalid URL / fetch exceptions** are caught in the hooks and mapped to a `SearchFailure` or a load error; the app never shows an unhandled rejection.

## Testing Strategy

Business logic is pure and tested directly; React/MapLibre pieces are tested with light mocks. Property tests cover the three universal invariants and no more (Requirement 13.6); everything else uses example tests. Property tests run at least 100 generated cases and carry a tag comment `Feature: ghost-map, Property {n}: {text}` referencing this document; they use the already-installed **fast-check** 4. Example/component tests use **Vitest**; DOM-level component tests use a jsdom-style environment and a minimal MapLibre mock (the map object is injected so no WebGL is needed).

**Property tests (fast-check, ≥100 runs each):**

- **Property 1 — verdict** (`tests/ghost-map-verdict.property.test.ts`): generate a point, a small set of lake polygons (including empty) and coverage polygons; assert `verdictFor`/`evaluatePlace` returns exactly one kind, outside-coverage is never `not-near`, and when `distanceText` is present it is `about <10k> m` within 5 m of the unrounded `lakeDistanceM`.
- **Property 2 — states** (`tests/ghost-map-states.property.test.ts`): generate city names and overlay years, seeded with the `name` of every `src/cities/*.json` and the Earliest_Available_Overlay year of every `public/data/*/overlays.json`; for all nine `SYSTEM_STATE_IDS` assert non-empty copy with no leftover `{…}` placeholder and, except `loading`, at least one Next_Action.
- **Property 3 — banned words** (`tests/ghost-map-copy.property.test.ts`): generate city names (and include every real `src/cities/*.json` name); assert no verdict label, result-card model string or state copy matches `/will flood|unsafe|illegal|encroach/i`.

**Example / integration tests (Vitest), covering Requirement 13.7 item by item:**

- Dark style transform preserves sources and attribution and sets a dark background (1.1–1.3); camera/marker use `[lng,lat]` (1.4–1.6); mocked map click sets the place and leaves centre, zoom, bearing and pitch unchanged (14.1–14.3).
- City loader requests the four `dataPath` files, parses typed fields, shows loading then ready (2.1–2.3); on failure it shows `data-unavailable` when online and `offline` when offline, and its retry refetches (2.4–2.6).
- `buildNominatimUrl` params (viewbox from bbox, `bounded=1`, `limit=1`); `classifyNominatimResponse` for 200-one-result, 200-empty, 429 and 500; fake-timer tests for the 1 s submit disable, the "no query per keystroke" rule, and retry resubmission (3.1–3.5, 3.10, 3.11); a test that submitting while offline sends no request (3.8); a test that the submitted text is never stored or logged (3.13); preset taps query nothing (3.12).
- `selectPanel` exhaustively: all ten precedence branches, each of the four failure kinds crossed with `online` true/false, confirming the offline / search-unavailable / data-unavailable split and the `blocked-offline` → `offline` rule (2.4, 2.5, 3.6–3.10, 5.7, 10.5, 10.8, 14.4).
- `formatResultCard` for each confidence phrase, each `existsToday` phrase, null vs named lake ("an unnamed tank"), source title/year lookup, and `null` for `not-traced` (5.1–5.9); tests that `docs/ATTRIBUTION.md` and `docs/PROJECT_BRIEF.md` contain the three confidence phrases (5.10, 16.1).
- `haloBands`: buffer ring distances ≈ `alignmentRmsM` and 100 m within tolerance at several latitudes and zoom levels across the city, each band tagged with its lake id (6.2, 6.3, 6.5).
- `sliderSteps`: today-first, available-only, oldest-first, labels from `oldMaps`; shuffled and all-unavailable inputs (7.1, 7.2). `earliestAvailableOverlayYear` returns 1914 for Bengaluru, skips unavailable entries, and returns null when none are available, and the loading copy built from it reads "Summoning the 1914 map…" (10.10).
- Proof panel hides the headline when `headlineAvailable` is false and shows it when true; RMS rendered as "about N m" (8.1–8.5).
- `sourceCredits` lists every `stats.sources` entry plus the basemap, Nominatim and MIT credits, with and without the traced-data entry in the fixture, and renders the traced-data row with licence "CC BY 4.0" and its `data/LICENSE` link when present (9.1–9.6).
- System-state copy: the exact strings for welcome, search rate-limited, offline, search-unavailable, data-unavailable, outside-the-city and not-traced-yet, each templated from a City_Config `name` where applicable (10.9, 10.11–10.17); Neer is not rendered over a verdict (10.6).
- **Link targets (15.1–15.4):** for every `NextAction` of kind `link` that carries a `repoPath`, assert the file exists on disk relative to the repo root — which makes `docs/TRACE_YOUR_CITY.md` a hard requirement of the suite — and assert `TRACE_GUIDE_ACTION.href` is the `main` blob URL for that same path. The same helper checks the repo-file hrefs the Sources_Panel emits (`LICENSE`, `data/LICENSE`). A content test asserts the guide mentions georeferencing, the coverage polygon, `RFC7946=YES` and `COORDINATE_PRECISION=7` (15.2).
- Accessibility smoke tests: focus order and visible focus on search, presets, slider and panel controls; a reduced-motion flag disables halo and camera animation; the result card exposes the verdict, nearest lake and distance as text (12.1, 12.3, 12.4). Contrast (12.2) and 360 px layout (12.5) are checked by review against the palette and a narrow-viewport snapshot.

**Existing suite (Requirement 13.10):** after the distance move, `npx vitest run` must pass every current test, including `tests/distance*.test.ts` and `tests/stats*.test.ts`, with their `scripts/lib/distance.ts` imports unchanged. This is the acceptance check for the re-export.

**Build order (for tasks).** First the traced-data licence entry in the pipeline (Decision 4), so the Sources_Panel has something real to read. Then the distance move into `src/lib/geo.ts` with the re-export, landing early so the existing suite stays green. Then the working map + dark basemap + search + result card; then the time slider; then the halos; then the proof and sources panels; then Neer's nine system states. The two doc deliverables (`docs/TRACE_YOUR_CITY.md`, and the brief/attribution corrections) land with the system-states and sources work that depends on them.

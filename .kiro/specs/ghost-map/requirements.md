# Requirements Document

## Introduction

The ghost-map feature is the Ghost Lakes web app: a static MapLibre map that lets a visitor type an address, see whether that spot sits on or near a former lake bed traced from an old map, slide between the old map and today's streets, and read how the answer was reached. It is the user-facing half of the project; the data-pipeline spec already produces the files it loads.

Scope follows sections 4, 5, 8.4, 11 and 12 of `docs/PROJECT_BRIEF.md`, trimmed to roughly one day of build time, with these decisions:

1. **The app reads only the pipeline outputs** in `public/data/<city>/`: `overlays.json`, `lakes.geojson`, `coverage.geojson`, `stats.json` and `oldmap-<mapId>.jpg`, plus the hand-edited `src/cities/<city>.json`. Field shapes come from `src/cities/types.ts` and `scripts/lib/types.ts`; the app invents no field absent from those files.
2. **One distance implementation, shared.** `lakeDistanceM`, `nearestLakeWithDistance` and `nearestLake` move from `scripts/lib/distance.ts` into `src/lib/geo.ts`, and `scripts/lib/distance.ts` becomes a re-export of them, so the pipeline and its existing tests (`tests/distance*.test.ts`, `tests/stats*.test.ts`) keep working with unchanged imports. Verdicts use these functions, and the verdict text comes from the existing `src/lib/verdict.ts`. No second distance function and no second verdict rule are written, so the app and `npm run data:check` can never disagree.
3. **In scope:** dark basemap, address search, picking a place by clicking or tapping the map, result card verdict, time slider (1914 ↔ today), lake halos with an uncertainty halo, proof panel, sources panel and Neer's system states, including a welcome state shown before the first search.
4. **Out of scope for this spec:** rain haunting (its own spec), flood-point and drain map layers, the flood-point count on the result card, the 1950s US Army Map Service overlay, and the first-visit guided tour (replaced by the welcome state, Requirement 10).
5. **Three distinct connection states instead of one catch-all "offline".** A lost connection, a failing search service and a failed data load each get their own state and their own next action, because the fix differs: `offline` (the browser reports no connection), `search-unavailable` (online, but Nominatim timed out or returned a non-429 error) and `data-unavailable` (online, but the city's data files did not load). The HTTP 429 search rate-limited state is unchanged. The full state set is welcome, loading, no-results, search rate-limited, offline, search-unavailable, data-unavailable, outside-the-city and not-traced-yet.
6. **Two deliberate deviations from the brief's section 11.1 copy.** The loading copy fills its year from the earliest available overlay rather than the brief's hard-coded "1955", so Bengaluru reads "Summoning the 1914 map…" and no city can show a year it has no map for. The not-traced-yet copy is rewritten, because the brief's "These maps only cover [areas]" reads as a contradiction for a place inside the city but outside the coverage polygon.
7. **The traced data is credited as CC BY 4.0, with no fallback.** `data/LICENSE` exists and holds the CC BY 4.0 licence text. Because the app reads only `public/data/<city>/` at runtime, the licence reaches the Sources_Panel through one added `stats.json` `sources` entry written by the data pipeline. That pipeline change belongs to the data-pipeline spec but is tracked as the first task of this feature.
8. Only the start city **Bengaluru** ships, but nothing city-specific is hard-coded; the Active_City comes from a City_Config, and any city name in app copy comes from the City_Config `name`.

Inputs inspected for this spec (Bengaluru, built from the 1914 map):

- `public/data/bangalore/overlays.json`: one Overlay_Result, `id: "blr-1914"`, `available: true`, `image: "data/bangalore/oldmap-blr-1914.jpg"`, four `coordinates` as `[lng, lat]`, `alignmentRmsM: 66`.
- `public/data/bangalore/lakes.geojson`: 11 Polygon features with properties `id`, `name` (string or null), `sourceMap`, `sourceYear`, `confidence` (`high`, `medium`, `low`), `areaM2`, `existsToday`.
- `public/data/bangalore/coverage.geojson`: 1 Polygon feature with properties `sourceMap`, `sourceYear`.
- `public/data/bangalore/flood-points.geojson`: an empty FeatureCollection (no points yet).
- `public/data/bangalore/stats.json`: `lakesTraced: 11`, `floodPoints: 0`, `floodPointsWithin100m: 0`, `shareWithin100m: null`, `headlineAvailable: false`, a plain `method` sentence, and a `sources` list of `{ title, source, license, year }` that currently names only the 1914 map.
- `src/cities/bangalore.json`: `id`, `name` (`"Bengaluru"`), `center` (`[lng, lat]`), `zoom`, `bbox` (`[west, south, east, north]`), `oldMaps` (each with `id`, `title`, `year`, `scale`, `source`, `license`), `presets` (each with `name` and `lngLat`), `dataPath`.
- `data/LICENSE`: present, holding the Creative Commons Attribution 4.0 International licence text.
- `docs/TRACE_YOUR_CITY.md`: not present yet; Requirement 15 requires it, because a system state links to it.
- Repository remote: `https://github.com/souparno-nag/ghost-lakes.git`, default branch `main`.

## Glossary

- **Ghost_Map_App**: the static Vite + React + TypeScript single-page app, built with MapLibre GL JS and turf.js, that this spec describes. No backend, no API keys.
- **Active_City**: the City_Config the app currently shows. Bengaluru for this release.
- **City_Config**: the hand-edited file `src/cities/<city>.json`, typed by `CityConfig` in `src/cities/types.ts`, holding `id`, `name`, `center`, `zoom`, `bbox`, `oldMaps`, `presets` and `dataPath`.
- **Basemap**: the OpenFreeMap "liberty" vector tile style, restyled to a dark theme, serving OpenStreetMap data with no API key.
- **Map_View**: the MapLibre map component and its camera.
- **Map_Click**: a click or tap on the Map_View's map canvas that is not part of a drag, pan or zoom gesture and does not land on a map control.
- **City_Data_Loader**: the code that fetches the Active_City's pipeline outputs from `public/data/<city>/` at start-up.
- **Overlays_Data**: the parsed contents of `overlays.json`, a list of Overlay_Result entries (`id`, `available`, `image`, `coordinates`, `alignmentRmsM`).
- **Earliest_Available_Overlay**: among the Overlays_Data entries whose `available` is `true`, the entry with the lowest `year` on the City_Config `oldMaps` entry of the same `id`. `blr-1914`, year 1914, for Bengaluru.
- **Lakes_Data**: the parsed FeatureCollection from `lakes.geojson`.
- **Coverage_Data**: the parsed FeatureCollection from `coverage.geojson`.
- **Stats_Data**: the parsed object from `stats.json`.
- **Online_Status**: the browser's `navigator.onLine` value, which the Ghost_Map_App reads to tell a lost connection apart from a service that is failing while the connection works.
- **Address_Search**: the search control that turns typed text into a Selected_Place using Nominatim.
- **Search_Submit_Control**: the Address_Search button that submits the search text; pressing Enter in the search box counts as using it.
- **Search_Timeout**: 10 seconds, the longest the Address_Search waits for a Nominatim response before treating the request as failed.
- **Nominatim**: the OpenStreetMap geocoding service, used under its usage policy (at most 1 request per second, query on submit only).
- **Preset**: one entry of `City_Config.presets`, a named neighbourhood with a fixed `lngLat`.
- **Selected_Place**: the `[lng, lat]` position the app is currently answering for, from a search result, a Preset or a Map_Click.
- **Geo_Module**: `src/lib/geo.ts`, the only home of the Lake_Distance implementation (`lakeDistanceM`, `nearestLakeWithDistance`, `nearestLake`) and its types (`LngLat`, `DistanceLake`, `NearestLakeResult`).
- **Pipeline_Distance_Module**: `scripts/lib/distance.ts`, which re-exports the Geo_Module's distance functions and types for the data pipeline and its tests.
- **Lake_Distance**: the metres from a point to the nearest lake edge (0 when inside a lake), computed by `lakeDistanceM` / `nearestLakeWithDistance` in the Geo_Module.
- **Nearest_Lake**: the lake returned alongside the Lake_Distance by `nearestLakeWithDistance`.
- **Covered_Point**: a Selected_Place that lies inside (or on the edge of) at least one Coverage_Data polygon, tested with `turf.booleanPointInPolygon`.
- **Verdict_Engine**: `verdictFor` from `src/lib/verdict.ts`, which maps `{ inCoverage, distanceM }` to one Verdict.
- **Verdict**: one of `on` ("On a former lake bed"), `near` ("Near a former lake bed"), `not-near` ("Not near a traced former lake") or `not-traced` ("We haven't traced old maps for this area yet"), with optional rounded distance text.
- **Result_Card**: the panel that states the Verdict and its evidence for a Selected_Place.
- **Lake_Layer**: the MapLibre layers that draw Lakes_Data as spectral halos.
- **Uncertainty_Halo**: the soft, feathered band around each lake edge whose width in ground metres comes from the source overlay's `alignmentRmsM`.
- **Time_Slider**: the control that fades between the "today" view and each available old-map Overlay_Step.
- **Overlay_Step**: one Time_Slider position for an Overlay_Result whose `available` is `true`, showing its old-map image at its `coordinates`.
- **Proof_Panel**: the panel that shows the method, counts and alignment error from Stats_Data and Overlays_Data.
- **Sources_Panel**: the panel that credits every data layer from Stats_Data `sources` plus the Basemap, the search provider, the traced data and the repository license.
- **Attribution_File**: `docs/ATTRIBUTION.md`, the written credit for every data layer, which the Sources_Panel mirrors.
- **Brief_File**: `docs/PROJECT_BRIEF.md`, the project brief this spec draws its scope and copy from.
- **Traced_Data_License_File**: `data/LICENSE`, the file naming the license of the traced lake and coverage data. Present in the repository, holding the Creative Commons Attribution 4.0 International license text.
- **Traced_Data_License**: "CC BY 4.0", the license named by the Traced_Data_License_File, under which the traced lake and coverage data is published.
- **Trace_Guide**: `docs/TRACE_YOUR_CITY.md`, the guide that explains how to trace a new city's lakes from an old map.
- **Trace_Guide_URL**: `https://github.com/souparno-nag/ghost-lakes/blob/main/docs/TRACE_YOUR_CITY.md`, the GitHub link to the Trace_Guide on the repository's default branch, used because the deployed site serves only files under `public/`.
- **System_States**: the set of non-verdict app states, each with State_Copy and (except loading) at least one Next_Action, all defined in `src/content/states.ts`: welcome, loading, no-results, search rate-limited, offline, search-unavailable, data-unavailable, outside-the-city and not-traced-yet.
- **Neer**: the original water-drop ghost whose voice carries System_States copy, including the welcome state; never shown over a Verdict.
- **State_Copy**: the short message for one System_State.
- **Next_Action**: an obvious control a System_State offers (for example a retry button, Preset chips or a link). A state may offer more than one.
- **Test_Suite**: the project's Vitest tests in `tests/`, run with `npx vitest run`.
- **Banned_Phrases**: the strings "will flood", "unsafe", "illegal" and "encroach", which no app-generated copy may contain.

## Requirements

### Requirement 1: Base map

**User Story:** As a visitor, I want a calm dark map of today's streets that loads without any setup, so that I have a clear backdrop for the lost lakes.

#### Acceptance Criteria

1. THE Map_View SHALL render a MapLibre GL JS map from the OpenFreeMap "liberty" vector style restyled to a dark theme.
2. THE Map_View SHALL load the Basemap without any API key.
3. THE Map_View SHALL display the OpenStreetMap and OpenMapTiles attribution carried by the tile source.
4. WHEN the Active_City loads, THE Map_View SHALL center on the City_Config `center` at the City_Config `zoom`.
5. WHEN a Selected_Place is set from a search result or a Preset, THE Map_View SHALL move the camera to the Selected_Place position in `[lng, lat]` order.
6. WHEN a Selected_Place is set, THE Map_View SHALL show a marker at the Selected_Place position.

### Requirement 2: Load the city data

**User Story:** As a visitor, I want the app to load one city's traced data at start-up, so that every panel reads the same numbers the pipeline produced.

#### Acceptance Criteria

1. WHEN the Ghost_Map_App starts, THE City_Data_Loader SHALL load the Active_City's `overlays.json`, `lakes.geojson`, `coverage.geojson` and `stats.json` from `public/data/<city>/` using the `dataPath` of the City_Config.
2. THE City_Data_Loader SHALL read Overlays_Data, Lakes_Data, Coverage_Data and Stats_Data using the field names and types defined in `src/cities/types.ts` and `scripts/lib/types.ts`.
3. WHILE the Active_City's data files are loading, THE System_States SHALL show the loading state.
4. WHILE Online_Status is `true`, IF loading any required data file fails, THEN THE System_States SHALL show the data-unavailable state with a retry Next_Action.
5. WHILE Online_Status is `false`, IF loading any required data file fails, THEN THE System_States SHALL show the offline state with a retry Next_Action.
6. WHEN a visitor uses the retry Next_Action of the data-unavailable state or of the offline state shown after a failed data load, THE City_Data_Loader SHALL load the Active_City's data files again.
7. THE Ghost_Map_App SHALL select the Active_City from a City_Config without hard-coding a city in any component.

### Requirement 3: Address search

**User Story:** As a homebuyer, I want to type an address or tap a neighbourhood and have the map go there, so that I can check a specific place in seconds.

#### Acceptance Criteria

1. WHEN a visitor submits search text, THE Address_Search SHALL query Nominatim once with `viewbox` set to the City_Config `bbox` and `bounded=1`.
2. THE Address_Search SHALL query Nominatim only on an explicit submit and SHALL NOT query on each keystroke.
3. THE Address_Search SHALL send at most one Nominatim request per second.
4. WHEN the Address_Search sends a Nominatim request, THE Address_Search SHALL disable the Search_Submit_Control, including submission by the Enter key, for 1 second from the moment the request is sent.
5. WHEN Nominatim returns at least one result, THE Address_Search SHALL set the Selected_Place to the first result's `[lng, lat]`.
6. IF Nominatim returns a successful response with no result, THEN THE System_States SHALL show the no-results state offering the City_Config presets as selectable Next_Action chips.
7. WHILE Online_Status is `true`, IF a Nominatim request fails with a network error, with no response within the Search_Timeout, or with an HTTP error status other than 429, THEN THE System_States SHALL show the search-unavailable state offering a retry Next_Action and the City_Config presets as selectable Next_Action chips.
8. WHILE Online_Status is `false`, IF a visitor submits search text, THEN THE System_States SHALL show the offline state with a retry Next_Action and SHALL send no Nominatim request.
9. WHILE Online_Status is `false`, IF a Nominatim request fails, THEN THE System_States SHALL show the offline state with a retry Next_Action.
10. IF Nominatim responds with HTTP status 429, THEN THE System_States SHALL show the search rate-limited state with a retry Next_Action.
11. WHEN a visitor uses the retry Next_Action of the search rate-limited state, of the search-unavailable state, or of the offline state shown after a search attempt, THE Address_Search SHALL resubmit the current search text under the same rules as a visitor submit, including the 1-second disable of criterion 4.
12. WHEN a visitor taps a Preset, THE Address_Search SHALL set the Selected_Place to the Preset `lngLat` without querying Nominatim.
13. THE Address_Search SHALL NOT store or log the submitted search text.

### Requirement 4: Verdict computation

**User Story:** As a resident, I want the on / near / not-near answer computed the same way the pipeline computes it, so that the app and the data checks always agree.

#### Acceptance Criteria

1. THE Verdict_Engine SHALL compute the Lake_Distance and Nearest_Lake for a Selected_Place with `lakeDistanceM` and `nearestLakeWithDistance` from the Geo_Module, and SHALL NOT implement a second distance function.
2. THE Ghost_Map_App SHALL determine whether a Selected_Place is a Covered_Point with `turf.booleanPointInPolygon` over the Coverage_Data polygons.
3. THE Verdict_Engine SHALL produce the Verdict for a Selected_Place by calling `verdictFor` with the Covered_Point result and the unrounded Lake_Distance.
4. FOR ALL Selected_Places, THE Verdict_Engine SHALL return exactly one Verdict kind among `on`, `near`, `not-near` and `not-traced`.
5. IF a Selected_Place is not a Covered_Point, THEN THE Verdict_Engine SHALL return the `not-traced` kind regardless of the Lake_Distance.
6. WHERE Lakes_Data is empty, THE Verdict_Engine SHALL treat the Lake_Distance as absent and return `not-near` for a Covered_Point.

### Requirement 5: Result card

**User Story:** As a visitor, I want a short card that states the verdict and the evidence behind it, so that I understand the answer and can read it without looking at the map.

#### Acceptance Criteria

1. WHEN the Verdict kind is `on`, `near` or `not-near`, THE Result_Card SHALL show the Verdict `label` as the most prominent text.
2. THE Result_Card SHALL show the Verdict `distanceText` for the `near` and `not-near` kinds and SHALL show no distance for the `on` kind.
3. WHERE the Nearest_Lake `name` is non-null, THE Result_Card SHALL show that name; WHERE the Nearest_Lake `name` is null, THE Result_Card SHALL show the phrase "an unnamed tank".
4. THE Result_Card SHALL show the source map title and year of the Nearest_Lake, taking the title from the City_Config `oldMaps` entry whose `id` equals the Nearest_Lake `sourceMap` and the year from the Nearest_Lake `sourceYear`.
5. THE Result_Card SHALL show the Nearest_Lake `confidence` in plain words, mapping `high` to "clearly drawn", `medium` to "partly visible" and `low` to "faint or cut off at the map edge".
6. THE Result_Card SHALL show the Nearest_Lake's present-day status as "Still a lake today" when `existsToday` is `true` and as "No longer a lake on today's map" when `existsToday` is `false`.
7. WHEN the Verdict kind is `not-traced`, THE System_States SHALL show the not-traced-yet state in place of the Result_Card evidence.
8. THE Result_Card SHALL state in text every lake fact the Map_View shows for the Selected_Place, so that the answer is complete without the map.
9. THE Result_Card SHALL limit the present-day status to the two phrases of criterion 6 and SHALL state no reason why a lake is no longer present.
10. THE Attribution_File SHALL describe the `confidence` values with the same words as criterion 5: `high` = "clearly drawn", `medium` = "partly visible", `low` = "faint or cut off at the map edge".

### Requirement 6: Lake halos and uncertainty

**User Story:** As a cautious reader, I want lake edges drawn as soft glows rather than hard lines, so that I see the answer carries tens of metres of uncertainty.

#### Acceptance Criteria

1. THE Lake_Layer SHALL draw each Lakes_Data feature as a spectral cyan-teal glow with a blurred, feathered edge rather than a hard outline.
2. THE Lake_Layer SHALL draw an Uncertainty_Halo that extends outward from each lake edge by a ground distance, in metres, of at least the `alignmentRmsM` of the Overlays_Data entry whose `id` equals the lake's `sourceMap`.
3. THE Lake_Layer SHALL draw an outer halo band reaching the 100 m "near" threshold used by the Verdict_Engine.
4. WHEN a Selected_Place has a Nearest_Lake within the `near` or `on` range, THE Lake_Layer SHALL emphasise that lake's halo.
5. THE Lake_Layer SHALL keep the ground width of the Uncertainty_Halo and of the outer halo band at their metre values from criteria 2 and 3, within 10% or 1 screen pixel (whichever is larger), at every zoom level the Map_View allows and at each lake's latitude, scaling the drawn width with zoom and latitude instead of using a fixed screen-pixel width.

### Requirement 7: Time slider

**User Story:** As a visitor, I want to fade between the 1914 map and today's streets, so that I can see the old lake sitting under today's city.

#### Acceptance Criteria

1. THE Time_Slider SHALL offer one "today" position and one Overlay_Step for each Overlays_Data entry whose `available` is `true`, ordered oldest first.
2. THE Time_Slider SHALL omit any Overlays_Data entry whose `available` is `false`.
3. WHEN an Overlay_Step is selected, THE Map_View SHALL add a MapLibre `image` source using that entry's `image` pinned to its four `coordinates` in `[top-left, top-right, bottom-right, bottom-left]` order and show the Lake_Layer over it.
4. WHILE an Overlay_Step is selected, THE Map_View SHALL label the overlay with the source map title and year from the matching City_Config `oldMaps` entry.
5. WHEN the "today" position is selected, THE Map_View SHALL hide the old-map image and keep the Lake_Layer visible as ghost outlines over the Basemap.
6. WHEN the Time_Slider moves between the "today" position and an Overlay_Step, THE Map_View SHALL change the old-map image opacity to fade between the two views.

### Requirement 8: Proof panel

**User Story:** As a journalist, I want the method, the counts and the alignment error in one place, so that I can judge and cite the project's claim.

#### Acceptance Criteria

1. THE Proof_Panel SHALL show the Stats_Data `method` text and the `lakesTraced` count.
2. THE Proof_Panel SHALL show each available overlay's `alignmentRmsM` as an alignment error in metres.
3. WHILE Stats_Data `headlineAvailable` is `true`, THE Proof_Panel SHALL show the headline statistic from `floodPointsWithin100m`, `floodPoints` and `shareWithin100m`.
4. WHILE Stats_Data `headlineAvailable` is `false`, THE Proof_Panel SHALL hide the headline statistic.
5. THE Proof_Panel SHALL present the alignment error as approximate uncertainty and SHALL NOT present it as a safety judgement.

### Requirement 9: Sources panel

**User Story:** As a data owner, I want every layer credited with its license and link, so that the app respects the sources it stands on.

#### Acceptance Criteria

1. THE Sources_Panel SHALL list every entry of Stats_Data `sources` with its `title`, `license`, `year` and a link to its `source`.
2. THE Sources_Panel SHALL credit the Basemap as OpenStreetMap data served through OpenFreeMap under ODbL, with a link to `https://www.openstreetmap.org/copyright`.
3. THE Sources_Panel SHALL credit Nominatim as the OpenStreetMap search service used under its usage policy.
4. THE Sources_Panel SHALL show the repository's MIT license with a link to the `LICENSE` file.
5. THE Sources_Panel SHALL credit the traced lake and coverage data under the Traced_Data_License, with a link to the Traced_Data_License_File.
6. THE Stats_Data `sources` SHALL include one entry for the traced lake and coverage data whose `license` is the Traced_Data_License, written by the data pipeline from the Traced_Data_License_File, so that the license reaches the Sources_Panel through `public/data/<city>/stats.json`.
7. THE Attribution_File SHALL credit the traced lake and coverage data under the Traced_Data_License, with a link to the Traced_Data_License_File.

### Requirement 10: Neer and the system states

**User Story:** As a first-time visitor, I want every welcome, loading, empty and error moment to speak kindly and tell me what to do next, so that I am guided rather than stuck.

#### Acceptance Criteria

1. THE System_States SHALL define, in `src/content/states.ts`, a State_Copy for each of the welcome, loading, no-results, search rate-limited, offline, search-unavailable, data-unavailable, outside-the-city and not-traced-yet states.
2. THE System_States SHALL reuse the Brief_File section 11.1 copy for the no-results (address not found) and offline states.
3. THE System_States SHALL give every state except loading at least one Next_Action: the welcome state the City_Config presets, the no-results state the City_Config presets, the search rate-limited state a retry, the offline state a retry, the search-unavailable state a retry and the City_Config presets, the data-unavailable state a retry, the outside-the-city state the City_Config presets, and the not-traced-yet state a link to the Trace_Guide_URL.
4. THE System_States SHALL offer no Next_Action for the loading state.
5. WHEN a Selected_Place resolves outside the City_Config `bbox`, THE System_States SHALL show the outside-the-city state in place of the Result_Card and the not-traced-yet state.
6. THE Ghost_Map_App SHALL show Neer only in System_States, including the welcome state, and never over a Verdict.
7. FOR ALL states defined in `src/content/states.ts`, each State_Copy SHALL be non-empty, and each state except loading SHALL have at least one Next_Action.
8. WHILE the Active_City data has loaded and no Selected_Place has been set, THE System_States SHALL show the welcome state, with Neer, in place of the Result_Card.
9. THE System_States SHALL use the welcome State_Copy "Type an address, or tap a place below, to see whether a lake once lay there."
10. THE System_States SHALL build the loading State_Copy as "Summoning the {year} map…", with `{year}` taken from the City_Config `oldMaps` year of the Earliest_Available_Overlay, so that the Bengaluru City_Config gives "Summoning the 1914 map…".
11. THE System_States SHALL use the search rate-limited State_Copy "The search service needs a breather. Try again in a few seconds."
12. THE System_States SHALL use the offline State_Copy "You're offline. The ghosts will wait."
13. THE System_States SHALL use the search-unavailable State_Copy "I can't reach the search service right now. Try again, or tap a place below."
14. THE System_States SHALL use the data-unavailable State_Copy "The old maps didn't load. Let's try that again."
15. THE System_States SHALL build the outside-the-city State_Copy as "That spot is beyond the edges of my old maps. I only haunt {name} for now.", with `{name}` taken from the Active_City City_Config `name`, so that the Bengaluru City_Config gives "That spot is beyond the edges of my old maps. I only haunt Bengaluru for now."
16. THE System_States SHALL build the not-traced-yet State_Copy as "I haven't wandered this far yet. The old maps I've traced only cover part of {name}.", with `{name}` taken from the Active_City City_Config `name`, so that the Bengaluru City_Config gives "I haven't wandered this far yet. The old maps I've traced only cover part of Bengaluru."
17. THE System_States SHALL take every city name that appears in State_Copy from the Active_City City_Config `name`.

### Requirement 11: Honest, non-alarming copy

**User Story:** As a resident, I want the app to describe the past honestly without scaring me about my home, so that I trust what it says.

#### Acceptance Criteria

1. FOR ALL app-generated copy, including Verdict labels, Result_Card text, Proof_Panel text and every State_Copy, the text SHALL exclude every Banned_Phrase.
2. THE Result_Card SHALL present every distance as the rounded "about N m" text from `src/lib/verdict.ts`, rounded to the nearest 10 m.
3. THE Verdict labels and Result_Card verdict text SHALL come only from `src/lib/verdict.ts` and SHALL exclude Neer's playful System_States lines.
4. THE Ghost_Map_App SHALL keep playful wording to the System_States, and SHALL keep Verdict, distance, Proof_Panel and Sources_Panel text plain.

### Requirement 12: Accessibility and layout

**User Story:** As a keyboard or screen-reader user on any device, I want the controls reachable and the map's signals stated in text, so that I can use the app on a phone or a laptop.

#### Acceptance Criteria

1. THE Ghost_Map_App SHALL make the search box, presets, Time_Slider and panel controls reachable and operable by keyboard, with a visible focus indicator on each.
2. THE Ghost_Map_App SHALL meet WCAG AA contrast for text and controls on the dark theme.
3. WHERE `prefers-reduced-motion` is set, THE Ghost_Map_App SHALL disable camera fly animations and halo animations.
4. THE Result_Card SHALL provide a text alternative for every map-only signal, so that the verdict, the nearest lake and the distance are available without the map.
5. THE Ghost_Map_App SHALL lay out usably on a 360 px wide phone screen and on a laptop screen.

### Requirement 13: Code layout and tests

**User Story:** As a maintainer, I want business logic in tested pure functions and thin components, so that the app stays correct and quick to change before the deadline.

#### Acceptance Criteria

1. THE Ghost_Map_App SHALL keep verdict, distance and copy logic in pure functions under `src/lib/` and `src/content/`, reusing the Geo_Module and `src/lib/verdict.ts`, with React components kept thin.
2. THE Ghost_Map_App SHALL keep all System_States copy in `src/content/states.ts` and SHALL NOT place state copy in component JSX.
3. THE Ghost_Map_App SHALL have a fast-check property test, running at least 100 generated cases, that for any Selected_Place the Verdict_Engine returns exactly one Verdict kind, a point outside coverage never returns `not-near`, and the displayed distance is a multiple of 10 m within 5 m of the unrounded Lake_Distance.
4. THE Ghost_Map_App SHALL have a fast-check property test, running at least 100 generated cases, that each of the nine states defined in `src/content/states.ts` has non-empty State_Copy and, except for the loading state, at least one Next_Action, with templated copy filled from the `name` of every City_Config in `src/cities/` and from the Earliest_Available_Overlay year of every Overlays_Data file in `public/data/`.
5. THE Ghost_Map_App SHALL have a fast-check property test, running at least 100 generated cases, that no Verdict label, Result_Card string or State_Copy contains a Banned_Phrase, with State_Copy built from the `name` of every City_Config in `src/cities/`.
6. THE Ghost_Map_App SHALL limit its property tests to the three of criteria 3, 4 and 5, and SHALL cover every other behaviour in this spec with Vitest example tests.
7. THE Ghost_Map_App SHALL cover with Vitest example tests: the 1-second search submit disable; the HTTP 429 rate-limited state; the choice between the offline, search-unavailable and data-unavailable states from Online_Status and the kind of failure; Map_Click selection and the outside-the-city check; Result_Card formatting (including confidence and present-day status wording); Time_Slider step filtering; Uncertainty_Halo sizing across zoom levels and latitudes; Proof_Panel headline hiding; Sources_Panel listing including the traced-data entry under the Traced_Data_License; the loading copy year taken from the Earliest_Available_Overlay; and the existence of every file a Next_Action links to.
8. THE Geo_Module SHALL hold the only implementation of `lakeDistanceM`, `nearestLakeWithDistance` and `nearestLake`.
9. THE Pipeline_Distance_Module SHALL re-export `lakeDistanceM`, `nearestLakeWithDistance`, `nearestLake` and the `LngLat`, `DistanceLake` and `NearestLakeResult` types from the Geo_Module, and SHALL contain no distance implementation of its own.
10. WHEN `npx vitest run` executes after the distance implementation moves to the Geo_Module, THE Test_Suite SHALL pass every existing test, including `tests/distance*.test.ts` and `tests/stats*.test.ts`, with their imports from `scripts/lib/distance.ts` unchanged.

### Requirement 14: Pick a place on the map

**User Story:** As a resident exploring the map, I want to click or tap any spot and get the answer for it, so that I can check places I can see but cannot name.

#### Acceptance Criteria

1. WHEN a Map_Click occurs, THE Ghost_Map_App SHALL set the Selected_Place to the clicked or tapped position in `[lng, lat]` order.
2. WHEN a Map_Click inside the City_Config `bbox` sets the Selected_Place, THE Result_Card SHALL show the Verdict that the Verdict_Engine computes for that position.
3. WHEN a Map_Click sets the Selected_Place, THE Map_View SHALL keep the camera center, zoom, bearing and pitch unchanged.
4. IF a Map_Click position lies outside the City_Config `bbox`, THEN THE System_States SHALL show the outside-the-city state in place of the Result_Card.

### Requirement 15: Trace-your-city guide and working links

**User Story:** As a visitor whose area has not been traced, I want the "help trace this area" link to open a real guide, so that I can add my own city instead of hitting a dead end.

#### Acceptance Criteria

1. THE Trace_Guide SHALL exist in the repository at `docs/TRACE_YOUR_CITY.md`.
2. THE Trace_Guide SHALL describe georeferencing an old-map scan in QGIS, tracing the lake outlines and the coverage polygon, and exporting both layers as GeoJSON with `RFC7946=YES` and `COORDINATE_PRECISION=7`.
3. THE not-traced-yet state's Next_Action SHALL link to the Trace_Guide_URL.
4. FOR ALL Next_Actions that link to a file in the repository, the linked file SHALL exist in the repository.

### Requirement 16: Documentation of these decisions

**User Story:** As a maintainer returning to the project, I want the brief and the attribution file to match the app's wording and record why it differs, so that the documents and the code stay one story.

#### Acceptance Criteria

1. THE Brief_File SHALL describe the `confidence` values with the same words as Requirement 5 criterion 5: `high` = "clearly drawn", `medium` = "partly visible", `low` = "faint or cut off at the map edge".
2. THE Brief_File section 19 decision log SHALL record the ghost-map decisions: the three distinct connection states (offline, search-unavailable, data-unavailable); the loading copy year taken from the Earliest_Available_Overlay instead of the brief's literal "1955"; the traced data credited under the Traced_Data_License with no fallback license; the reworded not-traced-yet copy; and the Trace_Guide link used by the not-traced-yet state.

## Notes

1. **The traced-data license needs one small pipeline change (Requirement 9.6).** At runtime the app reads only `public/data/<city>/` and the bundled City_Config, and the Traced_Data_License_File sits outside `public/`, so its license name has to reach the app through a build step. Today `stats.json` `sources` lists only the old maps (`statsSources` in `scripts/lib/stats.ts`). The change is to add one traced-data entry, with its license read from `data/LICENSE`, to `stats.json` `sources`. That work belongs to the data-pipeline spec, but it is tracked as the first task of this feature so the Sources_Panel has something to read. This spec widens the pipeline's scope no further. The deployed site does not serve `LICENSE` or `data/LICENSE`, so their links, like the Trace_Guide_URL, point to the files in the public GitHub repository.
2. **Deviations from the Brief_File section 11.1 copy are deliberate.** The loading copy is templated on the Earliest_Available_Overlay year (Requirement 10.10) rather than fixed at "1955", and the not-traced-yet copy is rewritten (Requirement 10.16) because "These maps only cover [areas]" reads as a contradiction for a place inside the city but outside the coverage polygon. Requirement 16.2 records both in the brief's decision log.

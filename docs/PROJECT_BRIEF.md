# Ghost Lakes: Project Brief

> The single source of truth for this project. Kiro: read this before writing specs, designs, tasks or code. If anything here conflicts with a request, ask before deviating. Keep this file updated when decisions change (log changes in section 19).

---

## 1. One-line summary

Ghost Lakes reveals the lakes cities buried. Type an address to see whether it sits on a former lake bed, traced from 1950s maps and satellite water records, overlaid on today's streets and flood spots. When heavy rain is forecast, the ghost lakes rise, showing where water may return.

## 2. Context: the hackathon

- **Event:** Kiroween 2026 (Kiro's Halloween hackathon on Devpost).
- **Category:** Frankenstein: stitching together technologies that don't normally belong together (1950s army paper maps + satellite water history + today's open map data + live weather forecasts).
- **Hard deadline:** Fri 4 Dec 2026, 2:00 PM PT = **Sat 5 Dec 2026, 3:30 AM IST**. Target submission: **Fri 4 Dec, ~10 PM IST**.
- **Judging (Official Rules):** Stage One is pass/fail: the project must reasonably fit the theme and reasonably use Kiro. Stage Two scores five equally weighted criteria (20% each, out of 10):
  - **Potential Impact:** a real problem for a real audience; useful, intuitive, accessible; would people actually use it?
  - **Technological Implementation:** how thoroughly and skilfully Kiro is used; a thoughtful AI development strategy; a variety of Kiro tools; evidence of experimentation.
  - **Design:** a complete, coherent, polished product, not a proof of concept.
  - **Innovation:** creative and new; unusual technologies or public resources combined in a unique way.
  - **Presentation:** the video shows it working end to end and explains the problem, the audience and why it matters.
- **Judges may decide from the text, images and video alone.** The Devpost page and video must stand on their own.
- **The app must stay free and testable until judging ends (29 Jan 2027, 1:00 PM PT).** Host somewhere that won't expire.
- **Insufficient Kiro use can disqualify.** All materials must be in English. Pre-existing work must be disclosed (there is none: everything is built new).
- **Submission requirements that affect the code:**
  - Public GitHub repo with an OSI license (MIT) visible in the About panel.
  - The `.kiro/` folder at the repo root, committed, **never gitignored**.
  - All source, assets, processed data and run instructions in the repo.
  - A working, publicly reachable app URL.
  - A demo video under 3 minutes; a write-up of how Kiro was used (specs, hooks, steering, MCP, property-based testing, powers, Crew, CLI vs IDE).
- **Build window:** only work done during the submission period counts. Keep commits small and frequent.

### 2.1 What the judges asked for (Devpost updates, 1 Dec 2026)

| Judge | What they look for (paraphrased) | What we do |
|---|---|---|
| Vivek Velso, CTO, AWS Hero | A real problem, and a project that makes you think it couldn't have been built before Kiro | Pitch: a designer turned 1950s army maps into a tested geospatial app in four days, because specs made the geometry explicit and property tests made it trustworthy |
| Floor Mesters, Sr. Manager UX, Kiro | "Scare me, then make it easy": a ghost that guides you, an error that makes you smile, and you still know what to tap next | Neer the lake ghost (11.1); playful system states that always offer a next action; one obvious action per screen |
| Sameer Ali, creator | Projects that outlive the hackathon: open-source tools, learning resources, help for a specific community | Open lake data, a "Trace your city" guide and a city template (section 21) |
| Geethanjali Jayakumar Uma, Kiro Specialist TAM | Show how specs, steering and hooks got you there, not just the result; bonus if Kiro surprised you | `docs/kiro-log.md` with a "surprise" field; screenshots of each spec stage; Kiro shown in the video |
| Sergio Rodriguez Inclan, Kiro Ambassador | Simple, focused solutions; a clean, intuitive interface | One primary action (search); nice-to-haves stay optional |
| Dustin Ellis, Kiro Ambassador | Technological implementation and presentation; breadth across Kiro surfaces and capabilities; a demo that states the problem and shows it solved | Kiro breadth plan (section 20); video shot list (17.1) |

Organiser tips to follow: name the Kiro features in the project description, add Kiro to "Built With", show a spec, a hook and steering docs on screen in the video, keep `/.kiro` at the repo root, and never commit API keys.

## 3. Problem and users

**Problem.** Many Indian cities have built over their lakes, ponds and the channels connecting them. Those low-lying former lake beds are where water collects in heavy rain. Bengaluru is the clearest example: it once had 261 lakes, and today barely 85 remain under the city corporation; the Majestic bus stand stands on the former Dharmambudhi lake. Homebuyers, renters and residents have no simple way to know whether a place sits on a former lake bed.

**Primary users.**
1. Homebuyers and renters checking a locality before committing.
2. Residents who want to understand why their street floods.
3. Journalists, civic groups and students telling the story of lost lakes.

**Value.** A 10-second, evidence-backed answer ("this spot is ~60 m from the bed of a lake visible on a 1950s map"), with sources shown, plus a reason to care right now (the rain forecast).

**Non-goals (do NOT build).**
- A flood prediction or hydrological model.
- Legal claims about any property, building or owner.
- User accounts, a backend server, a database, or anything that needs API keys.
- Native mobile apps.

## 4. Honesty and safety rules (always apply)

These rules override style preferences. Kiro must follow them in code, UI copy, tests and docs.

1. **Never say** a place "will flood", "is unsafe", "is illegal" or "is encroached". Say "near a former lake bed", "within X m of a lake shown on a [year] map", "areas like this often collect water in heavy rain".
2. **Always show uncertainty.** Old maps are misaligned by tens of metres. Lake edges are drawn as soft halos, never hard lines. Distances are rounded (to 10 m) and prefixed with "about".
3. **Every data layer is credited** in `docs/ATTRIBUTION.md` and in the app's Sources panel, with license and link. No layer ships without an attribution entry.
4. **The rain feature is an awareness note, not a warning.** Always link to the official weather source and say so.
5. **Headline numbers are computed from data in the repo**, never typed in by hand, and state their method (e.g., "X% of BBMP flood-prone points lie within 100 m of a traced former lake").
6. **No personal data.** Address searches are not stored or logged.
7. **Humour only in system states.** Onboarding, loading, errors, empty states, offline and the 404 page may be playful. Verdicts about a place, distances, rain notes and the proof panel are always plain and serious.

## 5. Core user flows (MVP)

1. **Land on the map.** A brief eerie moment (mist clears and the ghost lakes fade in; skipped with reduced motion), then immediately one obvious action: the search box. On the first visit, Neer the lake ghost offers a three-step tour (tell me a place → slide back to 1955 → check the rain) with a single "Got it" button.
2. **Search an address** (or tap a preset neighbourhood). The map flies there; a result card shows:
   - verdict: "On / Near (≤100 m) / Not near a former lake bed"
   - distance to the nearest traced lake (rounded), lake name if known, and the map + year it comes from
   - nearby flood-prone points (count within 250 m)
   - "How we know" link to sources
3. **Slide back in time.** A slider fades the georeferenced 1950s map over today's map, so the user sees the lake in the old map exactly where today's buildings are.
4. **Rain haunting.** For the selected point, show the next 3 days of forecast rain. If heavy rain is forecast, the ghost lakes visibly "rise" (stronger glow, ripple animation) with a plain note and a link to the official forecast.
5. **Proof panel.** The headline stat about flood points vs. lost lakes, with method and sources.
6. **Sources / About page.** Every dataset, its license, its limits, and how lakes were traced.
7. **Friendly system states.** Every loading, error, empty and offline state has a short line in Neer's voice and a clear next action (preset neighbourhoods, the official forecast link, "Help trace this area"). See 11.1.

**Nice-to-have (only after MVP is deployed):**
- Satellite water-loss layer (JRC Global Surface Water, post-1984).
- Building timeline 2016–2023 (Google Open Buildings 2.5D Temporal) showing when buildings appeared on lake beds.
- A second city (AMS insets also exist for Madras, Hyderabad, Bombay).
- Shareable link per searched place (coordinates in the URL hash).

## 6. Architecture

- **Static web app.** No backend. Everything is prebuilt files plus two public APIs called from the browser.
- **Stack:** Vite + React + TypeScript (strict). MapLibre GL JS for the map. turf.js for geometry. ESLint (+ optional Prettier).
- **Basemap:** OpenFreeMap vector tiles (free, no API key), restyled dark. Style URL to start from: `https://tiles.openfreemap.org/styles/liberty` (or positron).
- **Old map overlay:** MapLibre `image` source pinned by four corner coordinates `[top-left, top-right, bottom-right, bottom-left]` as `[lng, lat]`.
- **Geocoding:** Nominatim (OpenStreetMap) search, limited to the city's bounding box (`viewbox` + `bounded=1`). Policy: max 1 request/second, search on submit only (no autocomplete on every keystroke), show OSM attribution. Fallback: preset neighbourhood list in the city config, so the demo never depends on geocoding.
- **Rain:** Open-Meteo forecast API, called directly from the browser (CORS supported, no key, free for non-commercial use, CC BY 4.0 with attribution "Weather data by Open-Meteo.com").
  - Example: `https://api.open-meteo.com/v1/forecast?latitude=12.97&longitude=77.59&daily=precipitation_sum&hourly=precipitation&timezone=Asia%2FKolkata&forecast_days=3`
- **Data pipeline:** TypeScript scripts run with `tsx` on Node 20+. Input: traced GeoJSON + OpenCity KML. Output: cleaned GeoJSON + `stats.json` in `public/data/<city>/`.
- **Tests:** Vitest + fast-check (property-based tests).
- **Hosting:** Netlify (free plan), deployed with Kiro's Netlify power so deployment is Kiro work too. Fallback: GitHub Pages (then set Vite `base` to the repo sub-path). The site must stay up until 29 Jan 2027.
- **No API keys anywhere in the main app.** Nominatim, Open-Meteo and OpenFreeMap need none. Any future secret goes in a `.env` file listed in `.gitignore`.

```
[QGIS: georeference + trace]  -> data/traced/<city>/*.geojson
[OpenCity KML downloads]       -> data/raw/<city>/*.kml
          |
   scripts/build-data.ts  (tsx; turf; togeojson)
          v
public/data/<city>/lakes.geojson, coverage.geojson, flood-points.geojson, drains.geojson, stats.json
public/data/<city>/oldmap-<id>.jpg (web copy) + overlays.json (corner coords, alignment RMS)
(src/cities/<city>.json is read-only input; the pipeline never writes it)
          |
   React + MapLibre app (static)  <-- Nominatim (search), Open-Meteo (rain)
```

## 7. Multi-city design (scope may grow)

Never hard-code a city in components. Everything city-specific lives in `src/cities/<city>.json` and `public/data/<city>/`.

```ts
// src/cities/types.ts
export interface CityConfig {
  id: string;                    // "bengaluru"
  name: string;                  // "Bengaluru"
  center: [number, number];      // [lng, lat]
  zoom: number;
  bbox: [number, number, number, number]; // [west, south, east, north]
  oldMaps: OldMapOverlay[];
  presets: { name: string; lngLat: [number, number] }[];
  dataPath: string;              // "data/bengaluru"
}
// Hand-edited input only. Computed fields live in public/data/<city>/overlays.json (8.3).
export interface OldMapOverlay {
  id: string;                    // "ams-1955-inset"
  title: string;                 // "US Army Map Service, Bangalore and Vicinity"
  year: number;                  // 1955
  scale: string;                 // "1:25,000"
  source: string;                // URL
  license: string;               // "Copyright expired (US Army Map Service)"
  imageFile: string;             // original scan in data/raw/<city>/
  worldFile: string;             // QGIS .wld / .jgw
  controlPointFile: string;      // QGIS .points
  lakesFile: string;             // data/traced/<city>/lakes-<mapId>.geojson
  coverageFile: string;          // data/traced/<city>/coverage-<mapId>.geojson
}
```

The full field list (including optional `floodPointSource` and `drainSource`) is in `.kiro/specs/data-pipeline/requirements.md`, Requirement 1.

## 8. Data

### 8.1 Sources (start city: Bengaluru)

| Layer | Source | Format | License / terms | Notes |
|---|---|---|---|---|
| Former lakes (primary) | US Army Map Service, Series U502, sheet ND 44-13 verso "Bangalore and Vicinity" 1:25,000 (1950s). Scans on Wikimedia Commons / UT Austin PCL | JPG (~5,000 px) | Copyright expired | Georeference in QGIS, trace lakes by hand |
| Former lakes (backup/extra) | Bangalore 1914 city map (marks water bodies); Survey of India 1-inch sheets 1914–1945 via Old Maps Online | JPG | Check each source's terms | Use if AMS scan is too blurry |
| Cross-check only | MOD Foundation ecology map (108 lost lakes from 1790–1969 maps) | CSV | No license found: do not copy without permission | Use only to validate tracing |
| Flood-prone points | OpenCity: "Flooding locations in Bengaluru Urban" (BBMP) | KML | Public domain | Also BBMP low-lying areas |
| Stormwater drains | OpenCity: "Bengaluru Stormwater Drains Map 2022" | KML | Public domain | Primary/secondary drains |
| Basemap, today's streets | OpenStreetMap via OpenFreeMap | Vector tiles | ODbL (OSM) | Attribution in map corner |
| Geocoding | Nominatim | API | OSM usage policy | 1 req/s, no autocomplete |
| Rain forecast | Open-Meteo | API (JSON) | CC BY 4.0, non-commercial free tier | <10,000 calls/day |
| (Nice-to-have) Water lost since 1984 | JRC Global Surface Water, transitions band (3 = lost permanent, 6 = lost seasonal), 30 m | GeoTIFF / Earth Engine | Free with acknowledgement | Misses small ponds and pre-1984 losses |
| (Nice-to-have) Buildings 2016–2023 | Google Open Buildings 2.5D Temporal, ~4 m | Raster / Earth Engine | CC BY 4.0 + ODbL | Shows when buildings appeared |

### 8.2 Tracing procedure (manual, in QGIS)

1. Load the old map JPG in QGIS Georeferencer. Add control points at grid intersections / known landmarks (≥6, spread across the image). Use a **Helmert** (or linear) transform so the image stays a quadrilateral for the MapLibre overlay. Target CRS: EPSG:4326. Tick **"Create world file only (linear transforms)"** so the original JPG stays untouched and QGIS writes a world file (`.jgw`) next to it.
2. Record the residual error (RMS, metres) for the attribution page.
3. Create a polygon layer `lakes_<mapid>` and trace each water body visible on the old map within the demo neighbourhoods. Attributes: `name` (if printed), `confidence` (`high` = clearly drawn, `medium` = partly visible, `low` = faint or cut off at the map edge). Also draw one `coverage` polygon around the area you actually checked; this is what stops the app saying "not near" for places nobody traced.
4. Export both layers as GeoJSON (EPSG:4326, layer options `RFC7946=YES`, `COORDINATE_PRECISION=7`) to `data/traced/<city>/lakes-<mapid>.geojson` and `data/traced/<city>/coverage.geojson`.
5. Commit the JPG, its world file (`.jgw` or `.wld`) and the `.points` control-point file to `data/raw/<city>/`. The pipeline computes the four overlay corners from the world file and the original image size (read from the JPG header), computes the alignment RMS from the `.points` file, and writes both to `public/data/<city>/overlays.json`; nothing is copied by hand. It also writes a web copy of the image (sharp, long side at most 2048 px, JPEG quality 80) to `public/data/<city>/oldmap-<mapId>.jpg`; the original stays only in `data/raw/`. World-file math: lines are A, D, B, E, C, F; `x = A·col + B·row + C`, `y = D·col + E·row + F`, where (C, F) is the centre of the top-left pixel, so the image's outer corners are at pixel (−0.5, −0.5), (W−0.5, −0.5), (W−0.5, H−0.5), (−0.5, H−0.5).

### 8.3 Processed file schemas (`public/data/<city>/`)

`lakes.geojson`: FeatureCollection of Polygon/MultiPolygon:
```ts
interface LakeProps {
  id: string;            // stable, e.g. "blr-ams1955-012"
  name: string | null;   // printed name if legible
  sourceMap: string;     // OldMapOverlay.id
  sourceYear: number;    // e.g. 1955
  confidence: "high" | "medium" | "low";
  areaM2: number;        // computed by turf
  existsToday: boolean;  // true if a lake is still there on OSM (default false)
}
```

`flood-points.geojson`: FeatureCollection of Point: `{ id, label, source, sourceYear, nearestLakeId, distanceToLakeM }`.

`drains.geojson`: FeatureCollection of LineString: `{ id, kind: "primary" | "secondary" | "tertiary" | "unknown", source }`.

`coverage.geojson`: FeatureCollection of Polygon/MultiPolygon: `{ sourceMap, sourceYear }`. The areas actually checked on each old map.

`overlays.json`: generated home of the computed overlay fields, one entry per `OldMapOverlay` in the city config, sorted by year. The pipeline never writes these back into `src/cities/<city>.json`.
```ts
interface OverlayResult {
  id: string;                    // matches OldMapOverlay.id
  available: boolean;            // false until all five input files exist
  image: string | null;          // web copy path under public/
  coordinates: [[number, number], [number, number], [number, number], [number, number]] | null; // TL, TR, BR, BL
  alignmentRmsM: number | null;  // control-point RMS, metres, rounded; > 150 m prints a warning
}
```

`stats.json` (no timestamp, so identical inputs give byte-identical output):
```ts
interface CityStats {
  lakesTraced: number;
  floodPoints: number;
  floodPointsWithin100m: number;
  shareWithin100m: number | null; // 0..1, rounded to 2 dp; null when floodPoints = 0
  headlineAvailable: boolean;     // false when no flood-point data has been added
  method: string;                 // plain-English description
  sources: { title: string; source: string; license: string; year: number }[];
}
```

### 8.4 Verdict logic (single source of truth)

```
distance = distance from point to nearest lake polygon edge (0 if inside)
inside polygon          -> "On a former lake bed"
0 < distance <= 100 m   -> "Near a former lake bed"
distance > 100 m        -> "Not near a traced former lake"
Display distance rounded to nearest 10 m, prefixed "about".
If the point is outside every traced area (coverage polygon), say "We haven't traced old maps for this area yet".
```
The coverage polygon (areas actually traced) must exist, so the app never claims "not near" for places nobody traced.

### 8.5 Rain logic

Use daily `precipitation_sum` (mm) for the next 3 days. Reference: IMD 24-hour categories: moderate 15.6–64.4 mm, heavy 64.5–115.5 mm, very heavy 115.6–204.4 mm. Urban waterlogging starts well below "heavy", so:
- `>= 35 mm` in a day: "Wet days ahead" (ghost lakes glow stronger)
- `>= 64.5 mm`: "Heavy rain forecast" (ghost lakes rise animation)
Keep thresholds in one config constant; copy must link to the official forecast and avoid "flood warning" language.

## 9. Repository structure

```
ghost-lakes/
├─ .kiro/
│  ├─ steering/        product.md, tech.md, structure.md, data-honesty.md,
│  │                   geo-conventions.md, design.md, project-brief.md (refs this file)
│  ├─ specs/           data-pipeline/, ghost-map/, rain-haunting/
│  └─ hooks/           lint-on-save.json, rebuild-data.json, test-scripts.json, kiro-log.json
├─ data/
│  ├─ raw/<city>/      KML downloads, original scans (small files only)
│  └─ traced/<city>/   GeoJSON exported from QGIS
├─ public/data/<city>/ processed files + old map image(s) the app loads
├─ scripts/            build-data.ts, lib/*.ts (pure functions, tested)
├─ src/
│  ├─ cities/          <city>.json, _template.json, types.ts
│  ├─ map/             MapView.tsx, layers.ts, style.ts
│  ├─ features/        search/, result-card/, time-slider/, rain/, proof/, sources/, guide/
│  ├─ content/         states.ts (Neer and all system-state copy, tested)
│  ├─ lib/             verdict.ts, geo.ts, rain.ts (pure, tested)
│  └─ App.tsx, main.tsx, styles/
├─ tests/              *.test.ts (unit + property-based)
├─ docs/               ATTRIBUTION.md, kiro-log.md, writeup.md, TRACE_YOUR_CITY.md,
│                      PROJECT_BRIEF.md (this file)
├─ LICENSE (MIT), README.md
```

## 10. Coding conventions

- TypeScript `strict: true`. No `any` without a comment explaining why.
- **Coordinates are always `[lng, lat]`** (GeoJSON order). Distances in metres. CRS EPSG:4326 everywhere.
- Geometry via turf.js only; no hand-rolled haversine.
- Business logic (verdict, distances, rain thresholds, data cleaning) lives in **pure functions** in `src/lib/` and `scripts/lib/`, fully tested. React components stay thin.
- No secrets, no API keys, no backend calls except Nominatim and Open-Meteo.
- Network calls: timeouts, error states with friendly copy, and a cached last result.
- Accessibility: keyboard-reachable controls, visible focus, WCAG AA contrast on the dark theme, `prefers-reduced-motion` disables animations, text alternative for every map-only signal (the result card states everything the map shows).
- Responsive: works on a 360 px wide phone and a laptop.
- Scripts: `npm run dev`, `npm run build`, `npm run test`, `npm run lint`, `npm run data:build`, `npm run data:check -- --city <id>` (validates a city's config, coverage, attribution and confidence fields).

## 11. Design language

- **Mood:** calm, eerie, trustworthy. "A séance with the city's past", not a horror movie. No skulls, blood or jump scares.
- **Map:** near-black/ink-blue basemap, muted streets, labels low-contrast.
- **Ghost lakes:** spectral cyan/teal glow with blurred, feathered edges (this is also the honest way to show uncertainty). Two halo bands: inner (on the bed), outer (~100 m, "near").
- **Old map overlay:** sepia, adjustable opacity via the time slider; label "1955 · US Army Map Service".
- **Rain state:** gentle ripple and rising glow; respects reduced motion.
- **Type:** one clean sans for UI, an optional serif/typewriter accent for map captions and dates.
- **Copy voice:** plain, short, kind. Explain jargon in a few words. Always "about" + rounded numbers.
- **Result card:** verdict (large), one-line explanation, distance, source map + year, flood points nearby, "How we know".
- **"Scare me, then make it easy":** every screen has one obvious next action. The eerie mood sets the scene; it never hides the controls.

### 11.1 Neer, the lake ghost (guide and system states)

Neer is a small, original water-drop ghost ("neer" means water in several Indian languages). Design our own: do not reuse Kiro's ghost logo or any existing character. Neer appears only in onboarding and system states, never on top of a verdict (rule 7 in section 4).

| State | Copy (draft) | Next action |
|---|---|---|
| First visit | "I'm Neer. I remember where the water used to be. Tell me a place." | Search box focused; "Show me around" (3-step tour) |
| Loading old maps | "Summoning the 1955 map…" | — |
| Address not found | "Even ghosts get lost. I couldn't find that one." | Try a landmark; preset neighbourhood chips |
| Outside traced area | "I haven't wandered this far yet. These maps only cover [areas]." | "Help trace this area" → Trace your city guide |
| Rain forecast unavailable | "The weather spirits aren't answering right now." | Link to the official forecast |
| Offline | "You're offline. The ghosts will wait." | Retry |
| 404 | "This page is lost, like so many of the city's lakes." | Back to the map |

All state copy lives in one table (`src/content/states.ts`) so it can be tested (section 12).

## 12. Specs plan (create in Kiro spec mode, in this order)

### Spec 1: `data-pipeline`
Convert traced lake GeoJSON, the traced coverage polygon and OpenCity KML into clean, validated GeoJSON in `public/data/<city>/`; compute each flood point's nearest lake and distance; write `stats.json`; compute old-map overlay corners and alignment RMS from QGIS files and write them to `public/data/<city>/overlays.json` (city configs stay read-only); write a resized web copy of the old map image into `public/data/<city>/`; fail loudly on invalid geometry. KML flood-point and drain ingestion is optional and scheduled last; the empty flood-point/drain path is required.
**Property tests (fast-check):**
- Distance is never negative; it is 0 if and only if the point is inside a lake polygon.
- Distance is symmetric under feature reordering (shuffling the lake list never changes results).
- Moving a point farther from all lakes along a straight line away never decreases its distance (monotonicity, for a single convex lake).
- `shareWithin100m` is always within 0..1 and equals `floodPointsWithin100m / floodPoints`.
- KML parser (optional): parsing a small fixture KML in `tests/fixtures/` returns every coordinate within 1e-7 degrees of the fixture values (example test, not a round trip).
- Reproducibility: building twice on identical inputs gives byte-identical output files.
- Every output feature has all required properties (schema check over generated inputs).
- World-file transform round-trip: pixel → [lng, lat] → pixel returns the original pixel within 1e-6 px for any non-degenerate world file; the four corners are distinct and in TL, TR, BR, BL order (catches the classic half-pixel offset bug).

### Spec 2: `ghost-map`
MapLibre map with dark restyled OpenFreeMap basemap; lakes as glowing halos; flood points and drains as toggleable layers; old map image overlay with time slider; address search (Nominatim bounded + presets); result card using `verdict.ts`; proof panel; sources page; Neer onboarding tour and system states (11.1); URL hash for shareable place.
**Property tests:**
- `verdict()` returns exactly one of the three verdicts (or "not traced") for any point.
- Points outside the coverage polygon never get "Not near".
- Rounded display distance is always a multiple of 10 and within 5 m of the true distance.
- UI copy generator never contains banned words ("will flood", "unsafe", "illegal", "encroach").
- Every system state in `states.ts` has non-empty copy and a next action (loading excepted), and no state copy contains banned words.
- Verdict copy comes only from `verdict.ts` and never includes Neer's playful lines.

### Spec 3: `rain-haunting`
Fetch the 3-day Open-Meteo forecast for the selected point; classify days by thresholds; drive the glow/rise animation; show an awareness note linking to the official forecast; cache and handle errors/offline.
**Property tests:**
- Classification is monotonic: more rain never yields a lower category.
- Any valid API response (generated) parses without throwing; invalid responses yield an error state, never a crash.

## 13. Steering files to create (`.kiro/steering/`)

| File | Inclusion | Content |
|---|---|---|
| `product.md` | always (generated, then edited) | Sections 1, 3, 5 of this brief, condensed |
| `tech.md` | always (generated, then edited) | Section 6 + 10 condensed |
| `structure.md` | always (generated, then edited) | Section 9 |
| `data-honesty.md` | always | Section 4 verbatim |
| `geo-conventions.md` | `fileMatch`, pattern `scripts/**/*.ts` and `src/{lib,map}/**/*.ts` | `[lng, lat]`, metres, EPSG:4326, turf only, schemas from 8.3, verdict logic 8.4 |
| `design.md` | `fileMatch`, pattern `src/**/*.{tsx,css}` | Section 11 |
| `project-brief.md` | `manual` (call with `#project-brief`) | One line: `#[[file:docs/PROJECT_BRIEF.md]]` to pull in this whole brief when needed |

Steering front matter format:
```markdown
---
inclusion: fileMatch
fileMatchPattern: "src/**/*.tsx"
---
```

## 14. Hooks (`.kiro/hooks/*.json`)

Format (Kiro hooks v1): one JSON file per hook, PascalCase trigger, regex matcher, action `command` or `agent`.

`lint-on-save.json`
```json
{ "version": "v1", "hooks": [{
  "name": "lint-on-save",
  "trigger": "PostFileSave",
  "matcher": "\\.(ts|tsx)$",
  "action": { "type": "command", "command": "npx eslint --fix" }
}]}
```

`rebuild-data.json`
```json
{ "version": "v1", "hooks": [{
  "name": "rebuild-data",
  "trigger": "PostFileSave",
  "matcher": "data/(traced|raw)/.*\\.(geojson|kml)$",
  "action": { "type": "command", "command": "npm run data:build" }
}]}
```

`test-scripts.json`: run `npx vitest run` when files in `scripts/` or `src/lib/` are saved.

`kiro-log.json`: after each spec task completes, an agent prompt appends one line to `docs/kiro-log.md`: date, task, which Kiro features were used (spec / hook / steering / MCP / PBT / power / CLI agent / Crew), anything notable, and a "surprise" note whenever Kiro did something unexpected, good or bad (judges asked for this). (Create this one through Kiro's hook UI so the task-completion trigger name is correct.)

Avoid hooks that trigger on their own output (e.g., an agent hook on Stop that edits files and stops again).

## 15. Kiro Crew companion (separate repo, optional, Friday)

- **Repo:** `ghost-lakes-monsoon-watch` (separate public repo, required for the Best Kiro Crew App prize).
- **What it does:** on a schedule (e.g., daily 7 AM IST), checks the Open-Meteo forecast for each preset neighbourhood that is on/near a ghost lake; if a day crosses the threshold, posts a short Telegram message ("Heavy rain forecast Thu for <area>, which sits near the former <lake> lake bed. Official forecast: <link>").
- **Setup:** install Kiro Crew (`curl -fsSL https://download.crew.kiro.dev/cli.sh | sh`, `kirocrew setup`, `kirocrew gateway`, dashboard at `http://localhost:5476`); connect Telegram (ask Crew to "set up the Telegram channel"); add a scheduled job; package as a Crew App (app manifest + skill + schedule, optional small React dashboard via the App Kit).
- **Data:** reads `stats.json` / presets from the main repo's deployed site (public URL), so no data duplication.
- **Cut line:** drop entirely if the main app isn't deployed by Thursday night.
- **How it's judged:** the Kiro team reviews the top 50 eligible submissions that include a Crew repo link, on value/usefulness and technical innovation. The Crew app must be new, its repo must be under the same GitHub account as the main submission, and it needs a short write-up of its features and functionality.
- **Secrets:** the Telegram bot token lives in `~/.kiro/crew/.env` on your machine, never in the repo. Add `.env` to `.gitignore` anyway.
- **Evidence:** the bot doesn't have to run 24/7 for judging. Record a short clip of it posting an alert for the video and write-up.

## 16. Schedule and cut lines (IST)

| When | Must be done | Cut if late |
|---|---|---|
| Tue 1 Dec | **Request Kiro credits (closes 1:30 AM IST Wed = 12:00 PM PT Tue).** Repo + scaffold + steering + hooks; scan sharpness checked; georeference; trace lakes for 2–3 neighbourhoods; sketch Neer | Third neighbourhood |
| Wed 2 Dec | `data-pipeline` spec complete with property tests (do part of it in Kiro CLI with the `cartographer` agent); map shell showing lakes, flood points, drains | Drains layer styling |
| Thu 3 Dec | `ghost-map` (search, result card, time slider, proof, sources, Neer states) + `rain-haunting`; **deployed via the Netlify power by evening** | URL sharing, second city, tour animation |
| Fri 4 Dec AM | Crew bot (optional); `docs/TRACE_YOUR_CITY.md` | Whole Crew bot |
| Fri 4 Dec PM | Video (<3 min), write-up, blog post, #KiroweenHackathon26 social post; secret scan; 30-second test of the Devpost page; submit by ~10 PM | Blog polish |
| Sat 5 Dec 00:00–03:30 | Buffer only | — |

**Fallback:** if no old map is sharp enough to trace by end of Tue 1 Dec, stop and reconsider the project (fallback idea: Poltergeist).

## 17. Demo video, Devpost page and write-up

### 17.1 Video (under 3:00, public on YouTube)

Organiser rules and tips: show the project working in the first 10–15 seconds; write a script first; start already set up (no sign-up or setup on screen); cut all loading and waiting; never type live (paste, or cut to the result); one strong example per feature; jump cuts to remove pauses; record in short clips; on-screen text for key points; no music, trademarks or copyrighted material without rights; show it on the device it was built for (laptop browser; a phone clip is a bonus); keep the team story for the written description.

| Time | Shot | On-screen text |
|---|---|---|
| 0:00–0:12 | Address pasted → map flies in → ghost lake glows → result card "Near a former lake bed, about 60 m" | "Is your home on a buried lake?" |
| 0:12–0:30 | Time slider: the 1955 map fades over today's streets; the lake sits under today's buildings | "Bengaluru once had 261 lakes. About 85 remain under the city." |
| 0:30–0:50 | Proof panel; flood points over ghost lakes | The computed stat from `stats.json` |
| 0:50–1:05 | Rain forecast makes the ghost lakes rise; one of Neer's playful system states | "Scary, then simple" |
| 1:05–2:15 | How Kiro built it: one spec's requirements → design → tasks; `data-honesty.md` steering; a hook firing on save; a property test catching a real bug (shrunk counterexample); the CLI `cartographer` agent; the Netlify power deploying; the Crew bot posting to Telegram | Name each Kiro feature on screen |
| 2:15–2:50 | Built to last: open lake data, Trace-your-city guide, next cities | "Trace your city" |
| 2:50–2:58 | Name + live URL | — |

### 17.2 Devpost page (the 30-second test)

- **First paragraph says what, who, why.** Draft: "Ghost Lakes shows whether a home sits on a lake the city built over. It's for homebuyers, renters and residents of fast-growing Indian cities, where former lake beds are where water collects in heavy rain. Built spec-first with Kiro."
- **Name the Kiro features** in the description: specs, steering (all three inclusion modes), hooks, property-based testing, Kiro CLI custom agent, Netlify power, MCP, Kiro Crew.
- **Built With:** kiro, kiro-cli, kiro-crew, typescript, react, vite, maplibre-gl, turf, vitest, fast-check, openstreetmap, openfreemap, nominatim, open-meteo, qgis, netlify.
- **Images:** result card, before/after time slider, Neer's states, a spec screenshot, the proof stat. Judges may score from text, images and video alone.
- **Links:** live app (must stay up until 29 Jan 2027), GitHub repo, YouTube video, blog post, social post, Crew repo.

### 17.3 Before submitting

- `.kiro/` at the repo root and not in `.gitignore`; MIT license visible in the About panel.
- Secret scan: `git grep -n -i -E "token|secret|api[_-]?key"` finds nothing sensitive (the main app has no keys by design; the Crew token lives outside the repo).
- `docs/ATTRIBUTION.md` lists every source in 8.1 with license and link; the app's Sources page mirrors it.
- README: what it is, the live link, how to run (`npm i && npm run dev`), how to rebuild data, how to add a city.

### 17.4 Write-up

Generated mostly from `docs/kiro-log.md`. Lead with the pitch line (adjust to your own story): a designer turned 1950s army maps into a tested geospatial app in four days. Cover: spec-driven vs vibe coding; which hooks saved time; which steering rule mattered most (data honesty); what property tests caught; IDE vs CLI differences; powers and MCP; Crew; **where Kiro surprised us**.

## 18. Glossary

- **Georeferencing:** aligning a scanned map image to real-world coordinates by matching points.
- **GeoJSON:** standard JSON format for map shapes (points, lines, polygons). Coordinates are `[lng, lat]`.
- **KML:** Google Earth's XML map format; converted to GeoJSON in the pipeline.
- **Kere / kunte / katte:** Kannada words for tanks and ponds of decreasing size. The smallest ones were lost first and are often invisible in satellite data, which is why old maps matter.
- **Rajakaluve:** Bengaluru's primary stormwater drains, many of them former channels linking lakes.
- **Halo:** the soft, blurred band drawn around a traced lake to show both the lake bed and the alignment uncertainty.

## 19. Open questions and decision log

Open:
- Is the AMS inset sharp enough to trace? (Check first, Tue 1 Dec.)
- Exact preset neighbourhoods (pick after tracing; Majestic / former Dharmambudhi lake is a known example).
- MOD Foundation permission to use their lost-lakes data (cross-check only until then).

Decisions:
- 1 Dec 2026: Ghost Lakes chosen; Frankenstein category; TypeScript only; static site; OpenFreeMap + MapLibre; Nominatim + presets; Open-Meteo; Crew bot optional in a separate repo.
- 1 Dec 2026 (judge guidance and Official Rules): Neer guide + playful system states (humour never in verdicts); open lake data + Trace-your-city guide + city template; Netlify + Netlify power for hosting, site kept up until 29 Jan 2027; Kiro breadth plan (IDE, CLI custom agent, Crew, powers, MCP); kiro-log records surprises.
- 3 Dec 2026 (data-pipeline requirements review): first traced map is the 1914 Bangalore map (Wagner & Debes, public domain, Wikimedia Commons); the 1950s AMS overlay is optional until its files exist. Computed overlay fields (`available`, `image`, `coordinates`, `alignmentRmsM`) go to generated `public/data/<city>/overlays.json`; `src/cities/*.json` are read-only inputs. Web copy of each old map via sharp (long side ≤ 2048 px, JPEG quality 80); corners come from the original image size (2717 × 2348 px for 1914) and the world file; originals stay in `data/raw/`. Alignment RMS > 150 m is a warning, not an error. No `generatedAt` in `stats.json`, so builds are byte-identical for identical inputs. KML parser tested against a fixture in `tests/fixtures/` instead of a print/parse round trip (no KML printer). Flood-point and drain KML ingestion is optional and scheduled last; the empty flood-point/drain path and the "headline unavailable" stats are required.
- 3 Dec 2026 (ghost-map spec): three distinct connection states instead of one "offline": `offline` (browser reports no connection), `search-unavailable` (online, but Nominatim timed out or errored) and `data-unavailable` (online, but the city data did not load), each with its own next action. The loading copy takes its year from the earliest available overlay ("Summoning the 1914 map…" for Bengaluru) instead of the literal "1955" in section 11.1. The traced lakes and coverage are credited under CC BY 4.0 from `data/LICENSE`, with no fallback licence. The not-traced-yet copy is reworded to "I haven't wandered this far yet. The old maps I've traced only cover part of {name}.", because "These maps only cover [areas]" contradicts a place inside the city but outside the coverage polygon. The not-traced-yet state links to the Trace-your-city guide, `docs/TRACE_YOUR_CITY.md` on GitHub `main`. Confidence wording: `high` = clearly drawn, `medium` = partly visible, `low` = faint or cut off at the map edge.

## 20. Kiro breadth plan

Judges reward "a variety of Kiro tools" and "evidence of experimentation". Use each item below for real work, and capture the evidence as you go.

| Kiro surface / capability | Where we use it | Evidence to capture |
|---|---|---|
| IDE: spec-driven development | Three specs: data-pipeline, ghost-map, rain-haunting | Screenshots of requirements → design → tasks for one spec |
| Steering (always, fileMatch, manual) | The files in section 13 | `data-honesty.md` on screen; one example where it changed Kiro's output |
| Hooks (command and agent actions) | Section 14 | A clip of `rebuild-data` firing on save |
| Property-based testing | fast-check properties in section 12 | The failing property and shrunk counterexample from one real bug |
| Kiro CLI + custom agent | A `cartographer` agent for data QA: validates traced GeoJSON against section 8, checks coverage, flags low-confidence lakes. Run it from the terminal while building the pipeline (let Kiro create the agent so the config format matches your version) | A terminal clip; notes on how the CLI felt different from the IDE |
| MCP | One server used for real work, e.g., a browser-automation MCP (Playwright) to check the deployed site's states and take screenshots, or a docs MCP (Context7) for MapLibre APIs | What it saved you |
| Powers | The Netlify power to deploy; the Figma power for Neer and the result card, if your Figma plan supports Figma's MCP | A deploy clip; a design-to-code note |
| Kiro Crew | Monsoon Watch bot in its own repo (section 15) | A clip of a Telegram alert |
| Kiro Web (optional) | Only on a paid plan, e.g., one async task such as drafting the Trace-your-city guide | — |

Also check Kiro's Regional Restrictions page at kiro.dev in case a feature or model isn't available in India.

## 21. Built to outlive the hackathon

- **Open data:** publish traced lakes as `public/data/<city>/lakes.geojson` under CC BY 4.0 (traced from copyright-expired maps), with the method and the alignment error. OSM-derived files stay under ODbL.
- **Trace your city guide** (`docs/TRACE_YOUR_CITY.md`): find an AMS "and Vicinity" inset or another old map → georeference in QGIS (steps in 8.2) → trace → add `src/cities/<city>.json` from the template → run `npm run data:check -- --city <id>` → open a pull request.
- **City template:** `src/cities/_template.json` plus the validation script, so nobody can ship a city without coverage, attribution and confidence fields.
- **Community:** offer the dataset back to civic open-data groups (e.g., OpenCity) and say so in the README.
- **Learners:** the README doubles as a short tutorial on georeferencing old maps and testing geospatial code with property-based tests.
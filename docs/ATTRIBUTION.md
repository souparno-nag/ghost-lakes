# Data attribution

This file credits every data layer that Ghost Lakes shows or computes from. Each entry says what the layer is, where the app uses it, its license, where to find the original, and its known limits. The app's Sources panel shows the same credits.

The data pipeline (`npm run data:build` and `npm run data:check -- --city <id>`) reads this file. It stops the build if the file is missing, or if it does not name the `id` of every available old-map overlay and the `title` of every declared flood-point or drain source.

## Summary

| Layer | Used in the app for | License | Original |
|---|---|---|---|
| 1914 Bangalore city map, overlay `blr-1914` | Time slider; source of the traced lakes | Public domain | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Bangalore_1914.jpg) |
| Traced lakes and coverage, 1914 | Lake halos, distances, result card, proof panel | CC BY 4.0 ([`data/LICENSE`](../data/LICENSE)) | `data/traced/bangalore/` |
| OpenStreetMap data via OpenFreeMap tiles | Basemap of today's streets; address search | ODbL 1.0 | [openstreetmap.org/copyright](https://www.openstreetmap.org/copyright), [openfreemap.org](https://openfreemap.org) |
| Open-Meteo forecast | 3-day rain note | CC BY 4.0 | [open-meteo.com](https://open-meteo.com) |

## 1914 Bangalore city map (`blr-1914`)

**What it is.** A printed city map of Bangalore from 1914, scanned and hosted on Wikimedia Commons. It shows the city's tanks (lakes) as they were drawn that year.

| Field | Value |
|---|---|
| Overlay id | `blr-1914` (in `src/cities/bangalore.json`) |
| Title in the city config | Bangalore city map, Wagner & Debes, Leipzig (Baedeker's Indien, 1914) |
| Publisher | Wagner & Debes, Leipzig, 1914 (listed as the creator on Commons) |
| Published in | Karl Baedeker, *Indien: Handbuch für Reisende*, Leipzig, 1914 |
| Scale | 1:50,000 (printed under the map title) |
| Host | Wikimedia Commons, file `Bangalore_1914.jpg`, 2,717 × 2,348 px |
| License | Public domain (Commons license tag `PD-1923`: published before 1923) |
| Source | <https://commons.wikimedia.org/wiki/File:Bangalore_1914.jpg> |

**Files in this repository.**

- `data/raw/bangalore/bangalore-1914.jpg`: the original scan from Commons. The pipeline never changes it.
- `data/raw/bangalore/bangalore-1914.wld` and `bangalore-1914.jpg.points`: the world file and control points, made by the project maintainer in the QGIS Georeferencer.
- `public/data/bangalore/oldmap-blr-1914.jpg`: a smaller web copy (long side at most 2048 px) that the pipeline makes for the app.

**Where the app uses it.** The time slider fades the map over today's streets. The image is pinned by four corner coordinates that the pipeline computes from the world file and writes to `public/data/bangalore/overlays.json`.

**Known limits.**

- The map was aligned to today's coordinates by hand, with a Helmert transform (shift, rotation and uniform scale) fitted to control points. The pipeline computes the alignment error from the enabled control points: about 66 m RMS. The current value is `alignmentRmsM` in `public/data/bangalore/overlays.json`. If this note and that file disagree, the file is right.
- RMS is an average. Some places on the map are off by more, especially far from any control point. A Helmert transform cannot correct paper stretch or drawing errors in the original.
- The map covers central Bangalore only. Outside its corners the app has no 1914 data.
- At 1:50,000, small ponds may be missing or simplified.

## Traced lakes and coverage (1914)

**What it is.** Hand-traced outlines of the lakes shown on the 1914 map, plus one outline of the area that was checked for lakes. The project maintainer traced both in QGIS on top of the georeferenced 1914 map. Each lake has its printed name (if any), a `confidence` value (`high` = clearly drawn, `medium` = partly visible, `low` = faint or cut off at the map edge) and an `exists_today` flag.

**Files in this repository.**

- Traced inputs: `data/traced/bangalore/lakes-1914.geojson` and `data/traced/bangalore/coverage-1914.geojson`. The QGIS project is in `data/qgis/`.
- Cleaned outputs from the pipeline: `public/data/bangalore/lakes.geojson`, `coverage.geojson` and `stats.json`. The number of traced lakes is `lakesTraced` in `stats.json`.

**Where the app uses it.** Lake halos on the map, the verdict and distance on the result card, the "not traced yet" message for places outside the coverage area, and the lake count in the proof panel.

**License.** Creative Commons Attribution 4.0 International (CC BY 4.0); the full text is in [`data/LICENSE`](../data/LICENSE) ([on GitHub](https://github.com/souparno-nag/ghost-lakes/blob/main/data/LICENSE)). This covers the traced lakes and coverage only; the code in this repository is under the MIT License in [`LICENSE`](../LICENSE). The tracings are derived from the public-domain 1914 map above. The data pipeline reads `data/LICENSE` and writes this credit into `stats.json` `sources`, which the app's Sources panel lists; the build stops if the file is missing or is not the CC BY 4.0 text.

**Known limits.**

- Lake edges are approximate. They carry the map's alignment error (about 66 m RMS, above) plus tracing error: at 1:50,000, a 1 mm line on paper is 50 m on the ground. This is why the app draws lake edges as soft halos and rounds distances to 10 m with "about".
- The outlines show each lake as drawn in 1914. They do not show depth or seasonal changes in the shoreline.
- Only the coverage area was checked. For places outside it, the app says the area has not been traced yet instead of saying no lake was there.
- A result such as "within about 60 m of a lake shown on a 1914 map" describes the old map only. It makes no claim about any property, building or owner.

## OpenStreetMap data via OpenFreeMap tiles

**What it is.** Today's streets, buildings, water and place names, from OpenStreetMap (© OpenStreetMap contributors). OpenFreeMap serves this data as vector tiles in the OpenMapTiles schema, with no API key.

**Where the app uses it.**

- The basemap under every other layer. The app starts from the OpenFreeMap "liberty" style (`https://tiles.openfreemap.org/styles/liberty`) and restyles it dark.
- Address search, through OpenStreetMap's Nominatim service, limited to the city's bounding box. Nominatim results are OpenStreetMap data under the same license. The app follows the [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/): at most 1 request per second, and a search only when the user submits. The search text is sent to Nominatim; Ghost Lakes does not store or log it.

**License.** OpenStreetMap data is under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/). The map must show a visible credit to OpenMapTiles and OpenStreetMap. OpenFreeMap asks for "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" (the OpenFreeMap part is optional). MapLibre shows this credit in the map corner from the tile source's attribution, so it must be kept when the style is changed.

**Links.**

- OpenStreetMap copyright and license: <https://www.openstreetmap.org/copyright>
- OpenFreeMap: <https://openfreemap.org>
- OpenMapTiles: <https://openmaptiles.org>

**Known limits.** OpenStreetMap is edited by volunteers, so streets, buildings and names can be missing or out of date. OpenFreeMap's public instance is free and comes with no uptime guarantee.

## Open-Meteo weather forecast

**What it is.** The daily rain forecast (`precipitation_sum`, in mm) for the next 3 days at the selected point, from the Open-Meteo forecast API. The browser calls the API directly, with no key.

**Where the app uses it.** The rain note and the glow and ripple of the ghost lakes when heavy rain is forecast. The rain note is an awareness note, not a warning, and the app links to the official forecast next to it. The categories apply IMD 24-hour rainfall thresholds to Open-Meteo's daily totals; they do not turn the forecast into a prediction about the selected place.

**License.** Open-Meteo API data is under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app's Sources panel shows "Weather data by Open-Meteo.com" with the license link, and each result-card forecast shows "Forecast: Open-Meteo" linked to <https://open-meteo.com>. The free API is for non-commercial use only, under 10,000 calls a day. Ghost Lakes has no ads or subscriptions; adding either would need a paid Open-Meteo plan.

**Links.**

- Open-Meteo: <https://open-meteo.com>
- License: <https://open-meteo.com/en/licence>
- Terms of use: <https://open-meteo.com/en/terms>

**Known limits.** The forecast comes from weather models with grid cells kilometres wide, not from a rain gauge at the address. It can be wrong, especially for local thunderstorms, and Open-Meteo gives no guarantee of accuracy. Ghost Lakes does not model where rain water goes. Areas near former lake beds often collect water in heavy rain, but the rain note makes no prediction for a particular place.

## Files in the repository that the app does not use yet

- `data/raw/bangalore/ams-1950s-vicinity.jpg`: a scan of a 1950s US Army Map Service sheet, kept for a later 1950s overlay. It is not declared in `src/cities/bangalore.json` and no app layer uses it. Its source URL and license must be recorded here before it becomes an overlay.

## Adding a new layer

Every layer needs an entry in this file before it ships.

1. Add a section with what the layer is, where the app uses it, its license, a link to the original, and its known limits. Add a row to the summary table.
2. For an old map, write its overlay `id` from `src/cities/<city>.json` exactly as it appears there (for example `blr-1914`). For a flood-point or drain source, write its `title` from the city config exactly. The pipeline searches this file for those strings and stops the build if one is missing.
3. Give the same `source` URL and `license` in the city config. The pipeline rejects empty values.
4. Add the same credit to the app's Sources panel.
5. Do not copy a dataset into the repository if its license is unclear or does not allow reuse.

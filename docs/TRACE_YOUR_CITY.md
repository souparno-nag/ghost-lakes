# Trace your city

Ghost Lakes only knows about lakes someone has traced by hand from an old map. This guide shows how to add a new area or a new city: georeference an old-map scan in QGIS, trace the lakes and the area you checked, export both as GeoJSON, then add a city config and run the data pipeline.

You need [QGIS](https://qgis.org) 3.x, Node 20 or later, and a clone of this repository (`npm install` once).

The Bengaluru files are a worked example throughout: `src/cities/bangalore.json`, `data/raw/bangalore/` and `data/traced/bangalore/`.

## 1. Find an old map

Look for a scan that is out of copyright, shows lakes or tanks clearly, and has a printed scale. Good places to look are Wikimedia Commons and the US Army Map Service "and Vicinity" sheets in the University of Texas PCL map collection.

Write down the title, year, scale, the page where the scan is hosted and its licence. You will need all of them for the city config and for `docs/ATTRIBUTION.md`.

Save the scan as a JPG in `data/raw/<city>/`, for example `data/raw/pune/pune-1950.jpg`. Keep raw files under 10 MB, since they are committed to the repository.

## 2. Georeference the scan in QGIS

1. Open **Layer → Georeferencer** and load the JPG.
2. Add control points at places you can find both on the scan and on today's map: road junctions, railway crossings, temples, grid intersections. Use at least 6, spread across the whole image, not bunched in one corner.
3. In **Transformation Settings**:
   - Transformation type: **Helmert** (or Linear). These keep the image a straight-sided quadrilateral, which the app needs to pin the map by its four corners. Do not use polynomial or thin plate spline.
   - Target CRS: **EPSG:4326**.
   - Tick **Create world file only (linear transforms)**, so QGIS leaves the JPG untouched and writes a world file next to it.
4. Run the georeferencer, then **save the control points** (File → Save GCP Points As…). This writes `<image>.jpg.points`.

You should now have three files side by side, for example:

```
data/raw/<city>/<map>.jpg
data/raw/<city>/<map>.wld        (QGIS may name it .jgw; either works, the config names the file)
data/raw/<city>/<map>.jpg.points
```

The pipeline reads the control points to work out the map's alignment error in metres and shows it in the app. Old maps are rarely accurate, so expect an error of tens of metres. The Bengaluru 1914 map is off by about 66 m. If the error comes out above 150 m, the build warns you; try removing a badly placed control point or adding better-spread ones.

## 3. Trace the lakes

1. Load the georeferenced scan in QGIS as a raster layer.
2. Create a new polygon layer (GeoPackage is fine) in EPSG:4326, named for example `lakes_1950`, with these fields:

| Field | Type | Meaning |
|---|---|---|
| `fid` | integer | A unique whole number per lake. QGIS fills this in. It becomes part of the lake's id, so don't renumber lakes once published. |
| `name` | text | The name printed on the map, if you can read it. Leave it empty if not. |
| `confidence` | text | `high` = clearly drawn, `medium` = partly visible, `low` = faint or cut off at the map edge. |
| `exists_today` | boolean | `true` if there is still a lake there on today's map, otherwise `false` or empty. |

3. Trace each lake you can see, following the drawn shoreline. Keep outlines simple and closed, with no edges crossing each other. Draw a lake with an island as a polygon with a hole.

Trace what the map shows, nothing more. If you are unsure whether something is a lake, give it `low` confidence or leave it out.

## 4. Trace the coverage polygon

Create a second polygon layer, for example `coverage_1950`, and draw **one polygon around the area you actually checked** for lakes. Every traced lake must sit inside it.

This polygon matters. Outside it, the app says "We haven't traced old maps for this area yet" instead of "Not near a traced former lake". Without it, the app would claim a place is not near a lake just because nobody looked there. Draw it only around the area you went over carefully, not the whole map sheet.

## 5. Export both layers as GeoJSON

For each layer: right-click → **Export → Save Features As…**

- Format: **GeoJSON**
- CRS: **EPSG:4326**
- Layer options: **`RFC7946=YES`** and **`COORDINATE_PRECISION=7`**

Save them as:

```
data/traced/<city>/lakes-<year>.geojson
data/traced/<city>/coverage-<year>.geojson
```

`RFC7946=YES` writes coordinates in `[lng, lat]` order with the standard ring winding. Seven decimal places is about 1 cm on the ground, which is far finer than the map's own accuracy.

## 6. Add the city config

Copy `src/cities/_template.json` to `src/cities/<city>.json` and fill in every field:

- `id`: the city id, the same as the file name without `.json`, for example `pune`.
- `name`: the city name as the app should show it.
- `center`, `zoom`: where the map opens. All coordinates are `[lng, lat]`.
- `bbox`: `[west, south, east, north]` around the city. The centre and every preset must fall inside it.
- `oldMaps`: one entry per old map, with its `id` (for example `pune-1950`), `title`, `year`, `scale`, `source` and `license`, and the paths to the five files from steps 2 to 5 (`imageFile`, `worldFile`, `controlPointFile`, `lakesFile`, `coverageFile`).
- `presets`: a few well-known places, each with a `name` and a `lngLat`. These work even when search is down.
- `dataPath`: `data/<city>`.

Leave out `floodPointSource` and `drainSource` unless you have those datasets.

To show the new city in the app, point `ACTIVE_CITY` in `src/cities/active.ts` at the new JSON file.

## 7. Credit the sources

Add an entry to `docs/ATTRIBUTION.md` for the new old map (its `id`, title, year, source link and licence) and for any other dataset you added. The data check fails if a layer has no attribution entry.

Traced lake and coverage data in this repository is published under **CC BY 4.0** (see [`data/LICENSE`](../data/LICENSE)). By contributing tracings you agree to publish them under the same licence. The code is under the MIT licence in [`LICENSE`](../LICENSE).

## 8. Build and check

```
npm run data:build
npm run data:check -- --city <id>
```

`data:build` writes the cleaned files to `public/data/<city>/`: `lakes.geojson`, `coverage.geojson`, `overlays.json`, `stats.json` and a web-sized copy of the old map. `data:check` validates the config, geometry, coverage, attribution and confidence values and writes nothing. Each problem is reported with the file and the rule it breaks. Fix them and run the build again.

Then run `npm run dev`, search for a few places you traced, and slide back in time to check that the lakes line up with the old map.

## 9. Open a pull request

Commit the config, the raw and traced files, the rebuilt `public/data/<city>/` files and the attribution entry, and open a pull request.

## A note on wording

The app describes places as "near a former lake bed" or "within about N m of a lake shown on a [year] map". It makes no predictions about water and no claims about any property or owner. Please keep the same plain, factual tone in any names or notes you add.

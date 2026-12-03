# Requirements Document

## Introduction

The data pipeline turns hand-traced QGIS exports, QGIS world files and (later) OpenCity KML downloads into the clean, validated files the Ghost Lakes app loads from `public/data/<city>/`. It runs offline with `tsx` on Node 20+ through two commands: `npm run data:build` (build every city) and `npm run data:check -- --city <id>` (validate one city without writing output).

Scope follows sections 7, 8 and 12 of `docs/PROJECT_BRIEF.md`, with these changes agreed with the user (decision log, 3 Dec 2026):

1. The first traced map is the **1914 Bangalore city map**, not the 1950s US Army Map Service sheet. The 1950s overlay is optional in the City_Config and becomes available only when its files exist, so the time slider shows 1914 → today and adds a 1950s step later.
2. **City configs are inputs only.** Computed overlay fields (`available`, `image`, `coordinates`, `alignmentRmsM`) go to a generated file, `public/data/<city>/overlays.json`. The pipeline never writes to `src/cities/`.
3. The pipeline computes each overlay's **alignment error (RMS, metres)** from the QGIS control-point file, so the "tens of metres" uncertainty shown in the app is computed from data in the repo. An RMS above 150 m is a Warning; the build continues.
4. The app loads a **web copy of each old map** made with sharp (long side at most 2048 px, JPEG quality 80). Overlay corners come from the original image size and the world file. The original scan stays in `data/raw/`.
5. **Builds are reproducible.** Identical inputs give byte-identical outputs, so the Stats_File has no generation timestamp.
6. **Flood-point and drain ingestion (Requirements 14 to 16) is optional and scheduled last.** The path with no flood points and no drains is required (Requirements 9 and 10.5): the pipeline writes empty collections and marks the headline statistic as unavailable instead of producing a fabricated or divide-by-zero number.
7. The KML parser is tested against a small fixture file instead of a print-and-parse round trip, so no KML printer is built.

Inputs inspected for this spec (Bangalore):

- `data/traced/bangalore/lakes-1914.geojson`: 11 Polygon features with properties `fid` (integer), `name` (string), `confidence` (string), `exists_today` (boolean). Attribute typos found during inspection (for example `confidence` values with a stray `e` prefix and a duplicated lake name) are being fixed in QGIS by the maintainer. The pipeline reports such values through the validations below and does not correct them.
- `data/traced/bangalore/coverage-1914.geojson`: 1 Polygon feature with property `fid`.
- `data/raw/bangalore/bangalore-1914.wld`: six-line world file with non-zero rotation terms (Helmert transform), made in QGIS against the JPEG below.
- `data/raw/bangalore/bangalore-1914.jpg.points`: QGIS control points with columns `mapX,mapY,sourceX,sourceY,enable,dX,dY,residual` (residuals in pixels), preceded by a `#CRS:` comment line.
- `data/raw/bangalore/bangalore-1914.jpg`: 2717 × 2348 px, read from the JPEG header (Requirement 5.2).

## Glossary

- **Pipeline**: the build command `npm run data:build`, made of a thin CLI entry point in `scripts/build-data.ts` and pure functions in `scripts/lib/`.
- **Checker**: the validation command `npm run data:check -- --city <id>`, which runs every Pipeline validation for one city and writes no files.
- **City_Config**: the hand-edited input file `src/cities/<city>.json`, typed by `CityConfig` in `src/cities/types.ts`. The file name without extension is the city id and matches the directory names under `data/` and `public/data/`. The Pipeline reads City_Config files and never writes them.
- **City_Template**: the file `src/cities/_template.json`, a City_Config with placeholder values that the Pipeline skips.
- **Old_Map_Overlay**: one entry in `City_Config.oldMaps`, describing a scanned historical map with input fields only: id, title, year, scale, source URL, license and input file paths.
- **Overlay_Result**: the computed fields for one Old_Map_Overlay: `id`, `available`, `image`, `coordinates` and `alignmentRmsM`.
- **Overlays_File**: the generated file `public/data/<city>/overlays.json`, holding one Overlay_Result per Old_Map_Overlay. The app reads overlay placement from this file.
- **Available_Overlay**: an Old_Map_Overlay whose Image_File, World_File, Control_Point_File, Traced_Lake_File and Coverage_File all exist.
- **Pending_Overlay**: an Old_Map_Overlay for which none of those five input files exist.
- **Image_File**: the original scanned map JPEG in `data/raw/<city>/`, the file against which the World_File was made in QGIS.
- **Web_Image**: the resized JPEG copy of an Image_File that the app loads, at `public/data/<city>/oldmap-<mapId>.jpg`, generated with sharp.
- **World_File**: the six-line QGIS world file (`.wld` or `.jgw`) for an Image_File. Lines in order are A, D, B, E, C, F, with `lng = A·col + B·row + C` and `lat = D·col + E·row + F`, where (C, F) is the centre of the top-left pixel.
- **Control_Point_File**: the QGIS georeferencer `.points` file for an Image_File.
- **Alignment_RMS**: the root-mean-square of the `residual` column over enabled rows of the Control_Point_File, converted from pixels to metres.
- **Corner_Coordinates**: four `[lng, lat]` positions in the order top-left, top-right, bottom-right, bottom-left, equal to the World_File transform of pixel positions (−0.5, −0.5), (W−0.5, −0.5), (W−0.5, H−0.5), (−0.5, H−0.5) for an Image_File W pixels wide and H pixels high.
- **Traced_Lake_File**: a GeoJSON FeatureCollection exported from QGIS at `data/traced/<city>/lakes-<mapId>.geojson`, holding Polygon or MultiPolygon features with properties `fid`, `name`, `confidence` and `exists_today`.
- **Coverage_File**: a GeoJSON FeatureCollection exported from QGIS at `data/traced/<city>/coverage-<mapId>.geojson`, holding the Polygon or MultiPolygon area that was checked for lakes on one map.
- **Flood_Point_Source**: an optional OpenCity KML file of flood-prone locations declared in the City_Config.
- **Drain_Source**: an optional OpenCity KML file of stormwater drains declared in the City_Config.
- **KML_Parser**: the pure function that converts KML text to a GeoJSON FeatureCollection.
- **KML_Fixture**: a small hand-written KML file in `tests/fixtures/` containing Point, LineString and MultiLineString placemarks with known coordinates, used to test the KML_Parser.
- **Lake_Distance**: the distance in metres from a point to the nearest edge of the nearest lake polygon (including hole edges), equal to 0 when the point is inside a lake polygon and outside its holes. Computed with turf.js.
- **Output_Directory**: `public/data/<city>/`.
- **Lakes_Output**: `lakes.geojson` in the Output_Directory.
- **Coverage_Output**: `coverage.geojson` in the Output_Directory.
- **Flood_Points_Output**: `flood-points.geojson` in the Output_Directory.
- **Drains_Output**: `drains.geojson` in the Output_Directory.
- **Stats_File**: `stats.json` in the Output_Directory.
- **Output_Files**: the Overlays_File, Web_Images, Lakes_Output, Coverage_Output, Flood_Points_Output, Drains_Output and Stats_File of one city.
- **Headline_Statistic**: the share of flood points lying within 100 m of a traced former lake, stored in the Stats_File.
- **Attribution_File**: `docs/ATTRIBUTION.md`, created by an implementation task.
- **Validation_Error**: a message naming the city id, the input file path, the feature `fid` or line number where applicable, and the rule that failed. Any Validation_Error makes the command exit with a non-zero code.
- **Warning**: a message in the same format as a Validation_Error that the command prints and that does not change the exit code or stop the build.

## Requirements

Requirements 1 to 13 are required. Requirements 14 to 16 are optional and scheduled last.

### Requirement 1: City configuration

**User Story:** As a maintainer adding a city, I want all city-specific settings in one typed config file, so that no component or script hard-codes a city.

#### Acceptance Criteria

1. THE City_Config SHALL contain the fields `id`, `name`, `center` (`[lng, lat]`), `zoom`, `bbox` (`[west, south, east, north]`), `oldMaps`, `presets` (each with `name` and `lngLat` as `[lng, lat]`), `dataPath`, and optional `floodPointSource` and `drainSource` entries, each holding a file path, title, source URL and license.
2. THE Old_Map_Overlay SHALL contain only the input fields `id`, `title`, `year`, `scale`, `source`, `license`, `imageFile`, `worldFile`, `controlPointFile`, `lakesFile` and `coverageFile`.
3. WHEN the Pipeline runs, THE Pipeline SHALL build every City_Config in `src/cities/` except the City_Template.
4. IF a City_Config `id` differs from its file name, THEN THE Pipeline SHALL report a Validation_Error.
5. IF `center` or any preset `lngLat` lies outside the City_Config `bbox`, THEN THE Pipeline SHALL report a Validation_Error.
6. IF the City_Config `bbox` has `west >= east` or `south >= north`, THEN THE Pipeline SHALL report a Validation_Error.
7. THE City_Template SHALL contain every City_Config field with placeholder values and one Pending_Overlay example.
8. THE Pipeline SHALL write files only inside Output_Directory paths and the sibling staging directories `public/data/.tmp-<city>/` and `public/data/.bak-<city>/` used for the atomic swap, and SHALL remove both staging directories before it finishes.
9. WHEN the Pipeline or the Checker finishes, THE Pipeline SHALL leave every file under `src/cities/` byte-identical to its state before the run.

### Requirement 2: Optional overlays and time-slider steps

**User Story:** As a visitor, I want the time slider to show only the maps that have actually been traced, so that I never see a step with no data behind it.

#### Acceptance Criteria

1. WHEN all five input files of an Old_Map_Overlay exist, THE Pipeline SHALL write an Overlay_Result to the Overlays_File with `available` set to `true` and the computed `image`, `coordinates` and `alignmentRmsM`.
2. WHEN none of the five input files of an Old_Map_Overlay exist, THE Pipeline SHALL write an Overlay_Result to the Overlays_File with `available` set to `false` and `image`, `coordinates` and `alignmentRmsM` set to `null`, and report a Warning naming the Pending_Overlay.
3. IF some but not all of the five input files of an Old_Map_Overlay exist, THEN THE Pipeline SHALL report a Validation_Error listing the missing files.
4. IF a City_Config has no Available_Overlay, THEN THE Pipeline SHALL report a Validation_Error.
5. THE Pipeline SHALL write the Overlay_Results in the Overlays_File sorted by ascending `year` of the matching Old_Map_Overlay, then by `id`.
6. THE Pipeline SHALL write exactly one Overlay_Result for each Old_Map_Overlay in the City_Config, with the same `id`.

### Requirement 3: Traced lake cleaning and validation

**User Story:** As a maintainer, I want traced lakes validated and normalised, so that tracing mistakes are caught before they reach the map.

#### Acceptance Criteria

1. WHEN a Traced_Lake_File feature has a `confidence` value, after trimming whitespace and lower-casing, other than `high`, `medium` or `low`, THE Pipeline SHALL report a Validation_Error naming the feature `fid` and the value found.
2. WHEN a Traced_Lake_File feature `name` is empty after trimming whitespace, or matches `unnamed` case-insensitively at the start of the trimmed name, THE Pipeline SHALL set the output `name` to `null`.
3. WHEN a Traced_Lake_File feature `name` is otherwise non-empty, THE Pipeline SHALL write the name with leading and trailing whitespace removed.
4. WHEN a Traced_Lake_File feature lacks `exists_today`, THE Pipeline SHALL set the output `existsToday` to `false`.
5. IF a Traced_Lake_File feature `exists_today` is present and is not a boolean, THEN THE Pipeline SHALL report a Validation_Error.
6. IF a Traced_Lake_File feature lacks an integer `fid`, or two features in the same Traced_Lake_File share a `fid`, THEN THE Pipeline SHALL report a Validation_Error.
7. THE Pipeline SHALL assign each lake the id `<cityId>-<mapId>-<fid padded to 3 digits>`.
8. THE Pipeline SHALL compute each lake's `areaM2` with turf.js and write the value rounded to the nearest square metre.
9. THE Pipeline SHALL set each lake's `sourceMap` to the Old_Map_Overlay `id` and `sourceYear` to the Old_Map_Overlay `year`.
10. WHEN two lake features share the same cleaned name, THE Pipeline SHALL keep both features with distinct ids and report a Warning.
11. THE Pipeline SHALL write the Lakes_Output as one FeatureCollection containing the lakes of every Available_Overlay of the city, ordered by `sourceYear` and then by `id`.
12. IF a Traced_Lake_File contains zero features, THEN THE Pipeline SHALL report a Warning.

### Requirement 4: Geometry validation

**User Story:** As a maintainer, I want the build to fail loudly on broken geometry, so that the app never computes a verdict from an invalid shape.

#### Acceptance Criteria

1. IF a Traced_Lake_File or Coverage_File feature has a geometry type other than Polygon or MultiPolygon, THEN THE Pipeline SHALL report a Validation_Error.
2. IF a polygon ring has fewer than 4 positions or its first and last positions differ, THEN THE Pipeline SHALL report a Validation_Error.
3. IF a polygon ring self-intersects, as detected by turf.js, THEN THE Pipeline SHALL report a Validation_Error naming the feature `fid`.
4. IF any position has a non-finite value, a longitude outside −180..180 or a latitude outside −90..90, THEN THE Pipeline SHALL report a Validation_Error.
5. IF any lake or coverage position lies outside the City_Config `bbox`, THEN THE Pipeline SHALL report a Validation_Error that names the feature and notes a possible `[lat, lng]` swap.
6. IF any lake polygon lies entirely outside every Coverage_File polygon of the same Old_Map_Overlay, THEN THE Pipeline SHALL report a Validation_Error.
7. THE Pipeline SHALL write every output coordinate in `[lng, lat]` order in EPSG:4326, rounded to 7 decimal places.
8. THE Pipeline SHALL orient output polygon rings per RFC 7946 (exterior rings counter-clockwise, holes clockwise).

### Requirement 5: Old-map overlay corners and web image

**User Story:** As a visitor using the time slider, I want the old map pinned exactly where QGIS placed it and loaded at a web-friendly size, so that the old lake lines up with today's streets without a slow download.

#### Acceptance Criteria

1. WHEN a World_File contains six finite numbers, THE Pipeline SHALL parse the numbers in the order A, D, B, E, C, F.
2. THE Pipeline SHALL read the Image_File width and height in pixels from the Image_File header.
3. THE Pipeline SHALL compute the Corner_Coordinates from the World_File and the Image_File dimensions, in the order top-left, top-right, bottom-right, bottom-left, as `[lng, lat]`.
4. THE Pipeline SHALL compute the Corner_Coordinates from the Image_File dimensions and leave the Web_Image dimensions out of the corner calculation.
5. IF a World_File has fewer or more than six numeric lines or any non-finite value, THEN THE Pipeline SHALL report a Validation_Error naming the line number.
6. IF the World_File determinant `A·E − B·D` equals 0, THEN THE Pipeline SHALL report a Validation_Error stating the transform is degenerate.
7. IF any of the Corner_Coordinates lies outside the City_Config `bbox`, THEN THE Pipeline SHALL report a Validation_Error.
8. THE Pipeline SHALL generate the Web_Image from the Image_File with sharp as a JPEG at quality 80, with the long side scaled to 2048 px when the Image_File long side exceeds 2048 px and kept at the original size otherwise, preserving the aspect ratio within 1 px.
9. THE Pipeline SHALL set the Overlay_Result `image` to the Web_Image path relative to `public/`.
10. THE Pipeline SHALL leave the Image_File in `data/raw/<city>/` unchanged.
11. THE Pipeline SHALL write the Web_Image as the only copy of each map image in the Output_Directory.
12. FOR ALL non-degenerate World_Files and all pixel positions, transforming pixel → `[lng, lat]` → pixel SHALL return the original pixel within 1e-6 px (round-trip property).
13. FOR ALL non-degenerate World_Files with a north-up orientation and rotation under 45°, and all image dimensions of at least 1 × 1 px, THE Pipeline SHALL return four distinct Corner_Coordinates that form a clockwise quadrilateral on the map in TL, TR, BR, BL order, with TL equal to the transform of pixel (−0.5, −0.5).

### Requirement 6: Alignment error

**User Story:** As a visitor, I want to know how far off the old map may be, so that I read distances with the right amount of doubt.

#### Acceptance Criteria

1. WHEN a Control_Point_File is parsed, THE Pipeline SHALL skip lines starting with `#` and read the columns by header name.
2. THE Pipeline SHALL compute the Alignment_RMS from rows where `enable` equals 1, converting pixel residuals to metres using the World_File pixel size at the Image_File centre, measured with turf.js.
3. THE Pipeline SHALL write `alignmentRmsM` in the Overlay_Result rounded to the nearest metre.
4. IF a Control_Point_File has fewer than 3 enabled rows, THEN THE Pipeline SHALL report a Validation_Error.
5. IF the Alignment_RMS exceeds 150 m, THEN THE Pipeline SHALL print a Warning naming the overlay id and the Alignment_RMS value, and continue the build.

### Requirement 7: Coverage output

**User Story:** As a visitor, I want the app to say "we haven't traced this area yet" instead of "not near", so that I am never told a place is clear when nobody looked.

#### Acceptance Criteria

1. THE Pipeline SHALL write the Coverage_Output as a FeatureCollection containing every Coverage_File polygon of every Available_Overlay, each with properties `sourceMap` and `sourceYear`.
2. IF an Available_Overlay's Coverage_File contains zero polygon features, THEN THE Pipeline SHALL report a Validation_Error.

### Requirement 8: Lake distance

**User Story:** As a maintainer, I want one tested distance function, so that the pipeline and the app agree on every distance.

#### Acceptance Criteria

1. THE Pipeline SHALL compute every Lake_Distance with turf.js functions and no hand-written distance formula.
2. FOR ALL points and non-empty lake sets, THE Lake_Distance SHALL be greater than or equal to 0.
3. FOR ALL points and non-empty lake sets, THE Lake_Distance SHALL equal 0 if and only if the point lies inside a lake polygon and outside its holes.
4. FOR ALL points and non-empty lake sets, reordering the lake features SHALL leave the Lake_Distance and the nearest lake's distance unchanged.
5. FOR ALL single convex lake polygons with every edge 1.4 km long or shorter, and points outside the polygon, moving the point farther along the ray from the polygon centroid through the point SHALL leave the Lake_Distance unchanged or larger, within a tolerance of 0.01 m. (turf.js measures geodesic distance to each edge as a great-circle arc, while the inside test treats the edge as a straight `[lng, lat]` line. On an edge facing the pole the arc bows outward by about L² · tan(lat) / (8 · 6371 km), which is under 0.01 m only for edges up to about 1.4 km at Bangalore's latitude.)

### Requirement 9: Empty flood-point and drain outputs

**User Story:** As the app developer, I want the flood-point and drain files to exist even before any KML is added, so that the map and proof panel load without special cases.

#### Acceptance Criteria

1. WHERE a City_Config omits `floodPointSource`, THE Pipeline SHALL write the Flood_Points_Output as an empty FeatureCollection.
2. WHERE a City_Config omits `drainSource`, THE Pipeline SHALL write the Drains_Output as an empty FeatureCollection.
3. WHERE a City_Config declares a `floodPointSource` or `drainSource` and the optional KML ingestion of Requirements 14 to 16 is not implemented, THE Pipeline SHALL report a Warning naming the declared source and write the matching output as an empty FeatureCollection.

### Requirement 10: Statistics and the headline number

**User Story:** As a visitor reading the proof panel, I want the headline number computed from the repo's data with its method stated, so that I can trust it and see when it does not exist yet.

#### Acceptance Criteria

1. THE Pipeline SHALL write the Stats_File with exactly the fields `lakesTraced`, `floodPoints`, `floodPointsWithin100m`, `shareWithin100m`, `headlineAvailable`, `method` and `sources`.
2. THE Pipeline SHALL set `lakesTraced` to the number of features in the Lakes_Output and `floodPoints` to the number of features in the Flood_Points_Output.
3. THE Pipeline SHALL set `floodPointsWithin100m` to the number of flood points with an unrounded Lake_Distance of 100 m or less.
4. WHILE `floodPoints` is greater than 0, THE Pipeline SHALL set `shareWithin100m` to `floodPointsWithin100m / floodPoints` rounded to 2 decimal places and `headlineAvailable` to `true`.
5. WHILE `floodPoints` equals 0, THE Pipeline SHALL set `floodPointsWithin100m` to 0, `shareWithin100m` to `null`, `headlineAvailable` to `false`, and `method` to a plain-English sentence stating that no flood-point data has been added yet.
6. WHILE `floodPoints` is greater than 0, THE Pipeline SHALL set `method` to a plain-English sentence naming the flood-point source, the 100 m threshold and the traced maps with their years.
7. FOR ALL flood-point sets with at least one point, `shareWithin100m` SHALL lie within 0..1 and equal `floodPointsWithin100m / floodPoints` rounded to 2 decimal places.
8. THE Stats_File `method` and every other output text SHALL exclude the phrases "will flood", "unsafe", "illegal" and "encroach".

### Requirement 11: Output schema and reproducibility

**User Story:** As the app developer, I want every output feature to carry its required properties and every build to be repeatable, so that the map never meets a missing field and data diffs show only real changes.

#### Acceptance Criteria

1. THE Pipeline SHALL write each Lakes_Output feature with properties `id` (string), `name` (string or null), `sourceMap` (string), `sourceYear` (integer), `confidence` (`high`, `medium` or `low`), `areaM2` (number ≥ 0) and `existsToday` (boolean).
2. THE Pipeline SHALL write every Output_File on every successful build, including when a collection is empty.
3. FOR ALL generated valid Traced_Lake_File inputs, every Lakes_Output feature SHALL contain all required properties with the types listed in criterion 1 (schema property).
4. IF any Validation_Error is reported for a city, THEN THE Pipeline SHALL leave that city's existing Output_Files unchanged.
5. WHEN the Pipeline runs twice on identical inputs with identical installed dependency versions, THE Pipeline SHALL produce byte-identical Output_Files on the second run (reproducibility).
6. THE Pipeline SHALL write every Output_File without timestamps, random values or machine-specific paths.
7. FOR ALL generated valid city inputs, building twice SHALL produce byte-identical Overlays_File, Lakes_Output, Coverage_Output, Flood_Points_Output, Drains_Output and Stats_File content (reproducibility property).

### Requirement 12: Attribution

**User Story:** As a data owner, I want every layer credited, so that the app respects licenses and readers can find the originals.

#### Acceptance Criteria

1. IF an Available_Overlay, `floodPointSource` or `drainSource` lacks a non-empty `source` URL or `license`, THEN THE Pipeline SHALL report a Validation_Error.
2. IF the Attribution_File does not contain the `id` of each Available_Overlay and the title of each declared `floodPointSource` and `drainSource`, THEN THE Pipeline SHALL report a Validation_Error naming the missing entry.
3. IF the Attribution_File does not exist, THEN THE Pipeline SHALL report a Validation_Error naming the expected path.
4. THE Attribution_File SHALL list the 1914 Bangalore map with its overlay id, publisher (Wagner & Debes, Leipzig, 1914), host (Wikimedia Commons), license (public domain) and source URL `https://commons.wikimedia.org/wiki/File:Bangalore_1914.jpg`.
5. THE Attribution_File SHALL list OpenStreetMap data served through OpenFreeMap tiles, with the ODbL license and links to `https://www.openstreetmap.org/copyright` and `https://openfreemap.org`.
6. THE Attribution_File SHALL list Open-Meteo with the CC BY 4.0 license, the credit line "Weather data by Open-Meteo.com" and a link to `https://open-meteo.com`.
7. THE Pipeline SHALL write a `sources` list in the Stats_File containing the title, source URL, license and year of every layer used in the build.

### Requirement 13: Commands and code layout

**User Story:** As a maintainer, I want two simple commands and tested pure functions, so that rebuilding and checking data is quick and safe.

#### Acceptance Criteria

1. THE Pipeline SHALL run with `npm run data:build` using `tsx` on Node 20 or later.
2. WHEN `npm run data:check -- --city <id>` runs, THE Checker SHALL run every Pipeline validation in this document for that city, print each Validation_Error and Warning, and write no files.
3. IF the `--city` argument is missing or names no City_Config, THEN THE Checker SHALL print the list of known city ids and exit with a non-zero code.
4. WHEN the Checker finds no Validation_Error, THE Checker SHALL exit with code 0 and print a summary of lake count, coverage polygon count, Available_Overlay ids and Alignment_RMS per overlay.
5. THE Pipeline SHALL implement parsing, cleaning, validation, distance, corner and statistics logic as pure functions in `scripts/lib/`, with file reading, file writing and sharp image processing confined to `scripts/build-data.ts` and the Checker entry point.
6. THE Pipeline SHALL have Vitest and fast-check tests in `tests/` covering the properties in Requirements 5.12, 5.13, 8.2, 8.3, 8.4, 8.5, 10.7, 11.3 and 11.7, each running at least 100 generated cases.

### Requirement 14: KML parsing, optional and scheduled last

**User Story:** As a maintainer, I want OpenCity KML converted faithfully, so that flood points and drains sit exactly where the source put them.

#### Acceptance Criteria

1. WHEN valid KML text is provided, THE KML_Parser SHALL return a GeoJSON FeatureCollection with coordinates in `[lng, lat]` order.
2. IF KML text is not well-formed XML, THEN THE KML_Parser SHALL return an error describing the parse failure.
3. WHEN the KML_Parser parses the KML_Fixture, THE KML_Parser SHALL return one feature per placemark with the expected geometry type and every coordinate within 1e-7 degrees of the value written in the KML_Fixture.

### Requirement 15: Flood-point ingestion, optional and scheduled last

**User Story:** As a journalist, I want each flood-prone point linked to its nearest traced lake, so that I can see how many flood spots sit near lost lakes.

#### Acceptance Criteria

1. WHERE a City_Config declares a `floodPointSource`, THE Pipeline SHALL convert the source's Point placemarks into the Flood_Points_Output with properties `id`, `label`, `source`, `sourceYear`, `nearestLakeId` and `distanceToLakeM`.
2. WHEN a flood-point source placemark has a geometry other than Point, THE Pipeline SHALL skip the placemark and report a Warning.
3. THE Pipeline SHALL set `distanceToLakeM` to the Lake_Distance from the flood point to the Lakes_Output, rounded to the nearest metre, and `nearestLakeId` to the id of the lake at that distance.
4. WHEN the Lakes_Output is empty, THE Pipeline SHALL set `nearestLakeId` and `distanceToLakeM` to `null`.
5. IF a flood point lies outside the City_Config `bbox`, THEN THE Pipeline SHALL skip the point and report a Warning.

### Requirement 16: Drain ingestion, optional and scheduled last

**User Story:** As a resident, I want to see the stormwater drains near former lakes, so that I can understand where water is channelled.

#### Acceptance Criteria

1. WHERE a City_Config declares a `drainSource`, THE Pipeline SHALL convert the source's LineString and MultiLineString placemarks into LineString features in the Drains_Output with properties `id`, `kind` and `source`.
2. WHEN a drain placemark has no recognisable kind, THE Pipeline SHALL set `kind` to `unknown`.

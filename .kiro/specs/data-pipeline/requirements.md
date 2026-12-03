# Requirements Document

## Introduction

The data pipeline turns hand-traced QGIS exports, QGIS world files and (later) OpenCity KML downloads into the clean, validated files the Ghost Lakes app loads from `public/data/<city>/`. It runs offline with `tsx` on Node 20+ through two commands: `npm run data:build` (build every city) and `npm run data:check -- --city <id>` (validate one city without writing output).

Scope follows sections 7, 8 and 12 of `docs/PROJECT_BRIEF.md`, with three changes agreed with the user:

1. The first traced map is the **1914 Bangalore city map**, not the 1950s US Army Map Service sheet. The 1950s overlay is optional in the City_Config and becomes available only when its files exist, so the time slider shows 1914 → today and adds a 1950s step later.
2. **Flood points are not collected yet.** The pipeline accepts an empty flood-point list and marks the headline statistic as unavailable instead of producing a fabricated or divide-by-zero number. Drains are also optional.
3. The pipeline computes each overlay's **alignment error (RMS, metres)** from the QGIS control-point file, so the "tens of metres" uncertainty shown in the app is computed from data in the repo.

Inputs inspected for this spec (Bangalore):

- `data/traced/bangalore/lakes-1914.geojson`: 11 Polygon features with properties `fid` (integer), `name` (string), `confidence` (string), `exists_today` (boolean). Current values include `confidence` of `"emedium"` and `"elow"` (fid 10, 11), names `"eUnnamed_Lake"`, `"eLalBaghLake"`, `"Unnamed pond "` (trailing space), and two features both named `"Sampangi Tank"`.
- `data/traced/bangalore/coverage-1914.geojson`: 1 Polygon feature with property `fid`.
- `data/raw/bangalore/bangalore-1914.wld`: six-line world file with non-zero rotation terms (Helmert transform).
- `data/raw/bangalore/bangalore-1914.jpg.points`: QGIS control points with columns `mapX,mapY,sourceX,sourceY,enable,dX,dY,residual` (residuals in pixels), preceded by a `#CRS:` comment line.
- `data/raw/bangalore/bangalore-1914.jpg`: the JPEG header reports **2717 × 2348 px**, which differs from the 2576 × 2226 px stated in the request. The pipeline therefore reads dimensions from the image file (Requirement 5.2).

## Glossary

- **Pipeline**: the build command `npm run data:build`, made of a thin CLI entry point in `scripts/build-data.ts` and pure functions in `scripts/lib/`.
- **Checker**: the validation command `npm run data:check -- --city <id>`, which runs every Pipeline validation for one city and writes no files.
- **City_Config**: the file `src/cities/<city>.json`, typed by `CityConfig` in `src/cities/types.ts`. The file name without extension is the city id and matches the directory names under `data/` and `public/data/`.
- **City_Template**: the file `src/cities/_template.json`, a City_Config with placeholder values that the Pipeline skips.
- **Old_Map_Overlay**: one entry in `City_Config.oldMaps`, describing a scanned historical map (id, title, year, scale, source URL, license, input file paths) and, after a build, its computed image path, corner coordinates and alignment error.
- **Available_Overlay**: an Old_Map_Overlay whose Image_File, World_File, Control_Point_File, Traced_Lake_File and Coverage_File all exist.
- **Pending_Overlay**: an Old_Map_Overlay for which none of those five input files exist.
- **Image_File**: the scanned map JPEG in `data/raw/<city>/`.
- **World_File**: the six-line QGIS world file (`.wld` or `.jgw`) for an Image_File. Lines in order are A, D, B, E, C, F, with `lng = A·col + B·row + C` and `lat = D·col + E·row + F`, where (C, F) is the centre of the top-left pixel.
- **Control_Point_File**: the QGIS georeferencer `.points` file for an Image_File.
- **Alignment_RMS**: the root-mean-square of the `residual` column over enabled rows of the Control_Point_File, converted from pixels to metres.
- **Corner_Coordinates**: four `[lng, lat]` positions in the order top-left, top-right, bottom-right, bottom-left, equal to the World_File transform of pixel positions (−0.5, −0.5), (W−0.5, −0.5), (W−0.5, H−0.5), (−0.5, H−0.5) for an image W pixels wide and H pixels high.
- **Traced_Lake_File**: a GeoJSON FeatureCollection exported from QGIS at `data/traced/<city>/lakes-<mapId>.geojson`, holding Polygon or MultiPolygon features with properties `fid`, `name`, `confidence` and `exists_today`.
- **Coverage_File**: a GeoJSON FeatureCollection exported from QGIS at `data/traced/<city>/coverage-<mapId>.geojson`, holding the Polygon or MultiPolygon area that was checked for lakes on one map.
- **Flood_Point_Source**: an optional OpenCity KML file of flood-prone locations declared in the City_Config.
- **Drain_Source**: an optional OpenCity KML file of stormwater drains declared in the City_Config.
- **KML_Parser**: the pure function that converts KML text to a GeoJSON FeatureCollection.
- **KML_Printer**: the pure function that converts GeoJSON Point and LineString features back to KML text.
- **Lake_Distance**: the distance in metres from a point to the nearest edge of the nearest lake polygon (including hole edges), equal to 0 when the point is inside a lake polygon and outside its holes. Computed with turf.js.
- **Output_Directory**: `public/data/<city>/`.
- **Lakes_Output**: `lakes.geojson` in the Output_Directory.
- **Coverage_Output**: `coverage.geojson` in the Output_Directory.
- **Flood_Points_Output**: `flood-points.geojson` in the Output_Directory.
- **Drains_Output**: `drains.geojson` in the Output_Directory.
- **Stats_File**: `stats.json` in the Output_Directory.
- **Headline_Statistic**: the share of flood points lying within 100 m of a traced former lake, stored in the Stats_File.
- **Attribution_File**: `docs/ATTRIBUTION.md`.
- **Validation_Error**: a message naming the city id, the input file path, the feature `fid` or line number where applicable, and the rule that failed. Any Validation_Error makes the command exit with a non-zero code.
- **Warning**: a message in the same format as a Validation_Error that does not change the exit code.

## Requirements

### Requirement 1: City configuration

**User Story:** As a maintainer adding a city, I want all city-specific settings in one typed config file, so that no component or script hard-codes a city.

#### Acceptance Criteria

1. THE City_Config SHALL contain the fields `id`, `name`, `center` (`[lng, lat]`), `zoom`, `bbox` (`[west, south, east, north]`), `oldMaps`, `presets` (each with `name` and `lngLat` as `[lng, lat]`), `dataPath`, and optional `floodPointSource` and `drainSource` entries, each holding a file path, title, source URL and license.
2. THE Old_Map_Overlay SHALL contain the input fields `id`, `title`, `year`, `scale`, `source`, `license`, `imageFile`, `worldFile`, `controlPointFile`, `lakesFile` and `coverageFile`, and the computed fields `available`, `image`, `coordinates` and `alignmentRmsM`.
3. WHEN the Pipeline runs, THE Pipeline SHALL build every City_Config in `src/cities/` except the City_Template.
4. IF a City_Config `id` differs from its file name, THEN THE Pipeline SHALL report a Validation_Error.
5. IF `center` or any preset `lngLat` lies outside the City_Config `bbox`, THEN THE Pipeline SHALL report a Validation_Error.
6. IF the City_Config `bbox` has `west >= east` or `south >= north`, THEN THE Pipeline SHALL report a Validation_Error.
7. THE City_Template SHALL contain every City_Config field with placeholder values and one Pending_Overlay example.

### Requirement 2: Optional overlays and time-slider steps

**User Story:** As a visitor, I want the time slider to show only the maps that have actually been traced, so that I never see a step with no data behind it.

#### Acceptance Criteria

1. WHEN all five input files of an Old_Map_Overlay exist, THE Pipeline SHALL set `available` to `true` and write the overlay's `image`, `coordinates` and `alignmentRmsM`.
2. WHEN none of the five input files of an Old_Map_Overlay exist, THE Pipeline SHALL set `available` to `false`, set `image`, `coordinates` and `alignmentRmsM` to `null`, and report a Warning naming the Pending_Overlay.
3. IF some but not all of the five input files of an Old_Map_Overlay exist, THEN THE Pipeline SHALL report a Validation_Error listing the missing files.
4. IF a City_Config has no Available_Overlay, THEN THE Pipeline SHALL report a Validation_Error.
5. THE Pipeline SHALL write `oldMaps` in the City_Config sorted by ascending `year`.
6. WHEN the Pipeline runs twice on unchanged inputs, THE Pipeline SHALL produce a byte-identical City_Config on the second run (idempotence).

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

### Requirement 5: Old-map overlay corners from the world file

**User Story:** As a visitor using the time slider, I want the old map pinned exactly where QGIS placed it, so that the old lake lines up with today's streets.

#### Acceptance Criteria

1. WHEN a World_File contains six finite numbers, THE Pipeline SHALL parse the numbers in the order A, D, B, E, C, F.
2. THE Pipeline SHALL read the Image_File width and height in pixels from the image file header.
3. THE Pipeline SHALL compute the Corner_Coordinates from the World_File and the Image_File dimensions, in the order top-left, top-right, bottom-right, bottom-left, as `[lng, lat]`.
4. IF a World_File has fewer or more than six numeric lines or any non-finite value, THEN THE Pipeline SHALL report a Validation_Error naming the line number.
5. IF the World_File determinant `A·E − B·D` equals 0, THEN THE Pipeline SHALL report a Validation_Error stating the transform is degenerate.
6. IF any of the Corner_Coordinates lies outside the City_Config `bbox`, THEN THE Pipeline SHALL report a Validation_Error.
7. THE Pipeline SHALL copy the Image_File to `public/data/<city>/oldmap-<mapId>.jpg` and set the Old_Map_Overlay `image` to that path relative to `public/`.
8. FOR ALL non-degenerate World_Files and all pixel positions, transforming pixel → `[lng, lat]` → pixel SHALL return the original pixel within 1e-6 px (round-trip property).
9. FOR ALL non-degenerate World_Files with a north-up orientation and rotation under 45°, and all image dimensions of at least 1 × 1 px, THE Pipeline SHALL return four distinct Corner_Coordinates that form a clockwise quadrilateral on the map in TL, TR, BR, BL order, with TL equal to the transform of pixel (−0.5, −0.5).

### Requirement 6: Alignment error

**User Story:** As a visitor, I want to know how far off the old map may be, so that I read distances with the right amount of doubt.

#### Acceptance Criteria

1. WHEN a Control_Point_File is parsed, THE Pipeline SHALL skip lines starting with `#` and read the columns by header name.
2. THE Pipeline SHALL compute the Alignment_RMS from rows where `enable` equals 1, converting pixel residuals to metres using the World_File pixel size at the image centre, measured with turf.js.
3. THE Pipeline SHALL write `alignmentRmsM` rounded to the nearest metre.
4. IF a Control_Point_File has fewer than 3 enabled rows, THEN THE Pipeline SHALL report a Validation_Error.
5. IF the Alignment_RMS exceeds 150 m, THEN THE Pipeline SHALL report a Warning.

### Requirement 7: Coverage output

**User Story:** As a visitor, I want the app to say "we haven't traced this area yet" instead of "not near", so that I am never told a place is clear when nobody looked.

#### Acceptance Criteria

1. THE Pipeline SHALL write the Coverage_Output as a FeatureCollection containing every Coverage_File polygon of every Available_Overlay, each with properties `sourceMap` and `sourceYear`.
2. IF an Available_Overlay's Coverage_File contains zero polygon features, THEN THE Pipeline SHALL report a Validation_Error.

### Requirement 8: KML parsing and printing

**User Story:** As a maintainer, I want OpenCity KML converted faithfully, so that flood points and drains sit exactly where the source put them.

#### Acceptance Criteria

1. WHEN valid KML text is provided, THE KML_Parser SHALL return a GeoJSON FeatureCollection with coordinates in `[lng, lat]` order.
2. IF KML text is not well-formed XML, THEN THE KML_Parser SHALL return an error describing the parse failure.
3. THE KML_Printer SHALL format GeoJSON Point and LineString features as KML Placemarks with coordinates written as `lng,lat`.
4. FOR ALL GeoJSON Point and LineString feature collections with valid coordinates, printing with the KML_Printer and then parsing with the KML_Parser SHALL return every coordinate within 1e-7 degrees of the original (round-trip property).

### Requirement 9: Flood points

**User Story:** As a journalist, I want each flood-prone point linked to its nearest traced lake, so that I can see how many flood spots sit near lost lakes.

#### Acceptance Criteria

1. WHERE a City_Config declares a `floodPointSource`, THE Pipeline SHALL convert the source's Point placemarks into the Flood_Points_Output with properties `id`, `label`, `source`, `sourceYear`, `nearestLakeId` and `distanceToLakeM`.
2. WHERE a City_Config omits `floodPointSource`, THE Pipeline SHALL write the Flood_Points_Output as an empty FeatureCollection.
3. WHEN a flood-point source placemark has a geometry other than Point, THE Pipeline SHALL skip the placemark and report a Warning.
4. THE Pipeline SHALL set `distanceToLakeM` to the Lake_Distance from the flood point to the Lakes_Output, rounded to the nearest metre, and `nearestLakeId` to the id of the lake at that distance.
5. WHEN the Lakes_Output is empty, THE Pipeline SHALL set `nearestLakeId` and `distanceToLakeM` to `null`.
6. IF a flood point lies outside the City_Config `bbox`, THEN THE Pipeline SHALL skip the point and report a Warning.

### Requirement 10: Drains

**User Story:** As a resident, I want to see the stormwater drains near former lakes, so that I can understand where water is channelled.

#### Acceptance Criteria

1. WHERE a City_Config declares a `drainSource`, THE Pipeline SHALL convert the source's LineString and MultiLineString placemarks into LineString features in the Drains_Output with properties `id`, `kind` and `source`.
2. WHEN a drain placemark has no recognisable kind, THE Pipeline SHALL set `kind` to `unknown`.
3. WHERE a City_Config omits `drainSource`, THE Pipeline SHALL write the Drains_Output as an empty FeatureCollection.

### Requirement 11: Lake distance

**User Story:** As a maintainer, I want one tested distance function, so that the pipeline and the app agree on every distance.

#### Acceptance Criteria

1. THE Pipeline SHALL compute every Lake_Distance with turf.js functions and no hand-written distance formula.
2. FOR ALL points and non-empty lake sets, THE Lake_Distance SHALL be greater than or equal to 0.
3. FOR ALL points and non-empty lake sets, THE Lake_Distance SHALL equal 0 if and only if the point lies inside a lake polygon and outside its holes.
4. FOR ALL points and non-empty lake sets, reordering the lake features SHALL leave the Lake_Distance and the nearest lake's distance unchanged.
5. FOR ALL single convex lake polygons and points outside the polygon, moving the point farther along the ray from the polygon centroid through the point SHALL leave the Lake_Distance unchanged or larger, within a tolerance of 0.01 m.

### Requirement 12: Statistics and the headline number

**User Story:** As a visitor reading the proof panel, I want the headline number computed from the repo's data with its method stated, so that I can trust it and see when it does not exist yet.

#### Acceptance Criteria

1. THE Pipeline SHALL write the Stats_File with fields `lakesTraced`, `floodPoints`, `floodPointsWithin100m`, `shareWithin100m`, `headlineAvailable`, `method`, `sources` and `generatedAt` (ISO 8601 date).
2. THE Pipeline SHALL set `lakesTraced` to the number of features in the Lakes_Output and `floodPoints` to the number of features in the Flood_Points_Output.
3. THE Pipeline SHALL set `floodPointsWithin100m` to the number of flood points with an unrounded Lake_Distance of 100 m or less.
4. WHILE `floodPoints` is greater than 0, THE Pipeline SHALL set `shareWithin100m` to `floodPointsWithin100m / floodPoints` rounded to 2 decimal places and `headlineAvailable` to `true`.
5. WHILE `floodPoints` equals 0, THE Pipeline SHALL set `shareWithin100m` to `null`, `headlineAvailable` to `false`, and `method` to a plain-English sentence stating that no flood-point data has been added yet.
6. WHILE `floodPoints` is greater than 0, THE Pipeline SHALL set `method` to a plain-English sentence naming the flood-point source, the 100 m threshold and the traced maps with their years.
7. FOR ALL flood-point sets with at least one point, `shareWithin100m` SHALL lie within 0..1 and equal `floodPointsWithin100m / floodPoints` rounded to 2 decimal places.
8. THE Stats_File `method` and every other output text SHALL exclude the phrases "will flood", "unsafe", "illegal" and "encroach".

### Requirement 13: Output schema

**User Story:** As the app developer, I want every output feature to carry its required properties, so that the map and result card never meet a missing field.

#### Acceptance Criteria

1. THE Pipeline SHALL write each Lakes_Output feature with properties `id` (string), `name` (string or null), `sourceMap` (string), `sourceYear` (integer), `confidence` (`high`, `medium` or `low`), `areaM2` (number ≥ 0) and `existsToday` (boolean).
2. THE Pipeline SHALL write the Lakes_Output, Coverage_Output, Flood_Points_Output, Drains_Output and Stats_File on every successful build, including when a collection is empty.
3. FOR ALL generated valid Traced_Lake_File inputs, every Lakes_Output feature SHALL contain all required properties with the types listed in criterion 1 (schema property).
4. IF any Validation_Error is reported for a city, THEN THE Pipeline SHALL leave that city's existing Output_Directory files and City_Config unchanged.

### Requirement 14: Attribution

**User Story:** As a data owner, I want every layer credited, so that the app respects licenses and readers can find the originals.

#### Acceptance Criteria

1. IF an Available_Overlay, `floodPointSource` or `drainSource` lacks a non-empty `source` URL or `license`, THEN THE Pipeline SHALL report a Validation_Error.
2. IF the Attribution_File does not contain the `id` of each Available_Overlay and the title of each declared `floodPointSource` and `drainSource`, THEN THE Pipeline SHALL report a Validation_Error naming the missing entry.
3. THE Pipeline SHALL write a `sources` list in the Stats_File containing the title, source URL, license and year of every layer used in the build.

### Requirement 15: Commands and code layout

**User Story:** As a maintainer, I want two simple commands and tested pure functions, so that rebuilding and checking data is quick and safe.

#### Acceptance Criteria

1. THE Pipeline SHALL run with `npm run data:build` using `tsx` on Node 20 or later.
2. WHEN `npm run data:check -- --city <id>` runs, THE Checker SHALL run every validation in Requirements 1 to 14 for that city, print each Validation_Error and Warning, and write no files.
3. IF the `--city` argument is missing or names no City_Config, THEN THE Checker SHALL print the list of known city ids and exit with a non-zero code.
4. WHEN the Checker finds no Validation_Error, THE Checker SHALL exit with code 0 and print a summary of lake count, coverage polygon count, Available_Overlay ids and Alignment_RMS per overlay.
5. THE Pipeline SHALL implement parsing, cleaning, validation, distance, corner and statistics logic as pure functions in `scripts/lib/`, with file reading and writing confined to `scripts/build-data.ts` and the Checker entry point.
6. THE Pipeline SHALL have Vitest and fast-check tests in `tests/` covering the properties in Requirements 5.8, 5.9, 8.4, 11.2, 11.3, 11.4, 11.5, 12.7 and 13.3, each running at least 100 generated cases.

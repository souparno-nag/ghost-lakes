# Ghost Lakes

**Find the lakes your city forgot.**

Ghost Lakes overlays hand-traced historical lakes on today’s streets. Search for an address, choose a neighbourhood, or tap the map to see whether a place is on or near a former lake bed shown on an old map.

The current edition covers central Bengaluru with 11 lakes traced from a georeferenced 1914 map.

## What you can do

- Search Bengaluru through OpenStreetMap’s Nominatim service.
- Compare today’s streets with the 1914 map using the time scrubber.
- See the nearest traced lake and an approximate, rounded distance.
- Read the source, map year, confidence, and alignment uncertainty behind each result.
- Check a three-day Open-Meteo rain-awareness note for the selected place.
- Open **How we know** for the method, source credits, limits, and the guide to tracing another city.

## Read results carefully

Ghost Lakes is an awareness and historical research tool, not a flood prediction or hydrological model. A result describes proximity to a lake shown on an old map. It makes no claim about a property, building, owner, safety, legality, or future flooding.

The 1914 map was aligned to modern coordinates by hand and has an RMS alignment error of about 66 m. The app therefore draws soft lake edges, rounds distances to 10 m, and labels them as approximate. Coverage is limited to the area that has been traced.

Address searches are sent directly from the browser to Nominatim. Ghost Lakes does not store or log them.

## Run locally

You need [Node.js 20 or newer](https://nodejs.org/).

```bash
git clone https://github.com/souparno-nag/ghost-lakes.git
cd ghost-lakes
npm install
npm run dev
```

Vite prints the local URL in the terminal.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check and build the production site |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint |
| `npm test` | Run the Vitest suite once |
| `npm run data:build` | Validate source data and rebuild every city |
| `npm run data:check -- --city bangalore` | Validate one city without writing output |

## How it works

Ghost Lakes is a static React app. It has no backend and needs no API keys.

- **Map:** MapLibre GL JS with OpenFreeMap vector tiles, restyled in an ink-dark theme.
- **Geometry:** Turf calculates containment and geodesic distances in metres.
- **Historical overlay:** The georeferenced map image is pinned to four `[longitude, latitude]` corners.
- **Search:** Nominatim runs only when a search is submitted, is bounded to the city, and is limited to one request per second.
- **Rain:** Open-Meteo supplies three-day daily precipitation totals directly to the browser.
- **Data pipeline:** TypeScript scripts clean traced GeoJSON, calculate map-alignment error and statistics, and write deterministic files to `public/data/<city>/`.

```text
src/cities/              City configuration
src/features/            Search, results, rain, proof, guide, and interface states
src/lib/                 Pure verdict, geometry, and rain logic
src/map/                 MapLibre view, layers, and style
scripts/                 Data build and validation pipeline
data/raw/                 Original map scans and georeferencing files
data/traced/              Hand-traced source GeoJSON
public/data/              Generated files loaded by the app
```

Coordinates use GeoJSON order, `[longitude, latitude]`, in EPSG:4326. Distances are in metres.

## Data and attribution

- The 1914 Bangalore city map is public domain and comes from [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Bangalore_1914.jpg).
- The traced lakes and coverage are available under [CC BY 4.0](data/LICENSE).
- Today’s map and search data come from OpenStreetMap under ODbL, with tiles served by OpenFreeMap.
- Weather data comes from Open-Meteo under CC BY 4.0.

See [`docs/ATTRIBUTION.md`](docs/ATTRIBUTION.md) for every layer, license, original source, and known limitation.

## Trace another city

The app keeps city-specific data out of its components. To add a city, start with [`src/cities/_template.json`](src/cities/_template.json) and follow [`docs/TRACE_YOUR_CITY.md`](docs/TRACE_YOUR_CITY.md). Every new layer must also be credited in [`docs/ATTRIBUTION.md`](docs/ATTRIBUTION.md).

## Built with Kiro

The project was developed through requirements, design, task specs, steering rules, hooks, and property-based tests in Kiro. The review trail is in [`.kiro/specs/`](.kiro/specs/) and [`docs/kiro-log.md`](docs/kiro-log.md).

## License

The application code is available under the [MIT License](LICENSE). Data and third-party sources retain the licenses listed in [`docs/ATTRIBUTION.md`](docs/ATTRIBUTION.md).

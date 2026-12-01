---
inclusion: always
---

# Ghost Lakes — Tech

## Architecture

Static web app. No backend. Prebuilt files plus two public APIs called from the browser.

- **Framework:** Vite + React + TypeScript (`strict: true`)
- **Map:** MapLibre GL JS
- **Geometry:** turf.js only — no hand-rolled haversine
- **Basemap:** OpenFreeMap vector tiles (free, no key), restyled dark. Start from `https://tiles.openfreemap.org/styles/liberty`
- **Old map overlay:** MapLibre `image` source pinned by four corner coordinates `[TL, TR, BR, BL]` as `[lng, lat]`
- **Geocoding:** Nominatim (OSM), bounded to city bbox (`viewbox` + `bounded=1`). Max 1 req/s, search on submit only (no keystroke autocomplete). Fallback: preset neighbourhood list in the city config
- **Rain:** Open-Meteo forecast API — CORS-supported, no key, free non-commercial (CC BY 4.0). Attribution: "Weather data by Open-Meteo.com"
- **Data pipeline:** TypeScript scripts run with `tsx` on Node 20+. Input: traced GeoJSON + OpenCity KML. Output: clean GeoJSON + `stats.json` in `public/data/<city>/`
- **Tests:** Vitest + fast-check (property-based)
- **Hosting:** Netlify free plan, deployed via the Kiro Netlify power. Fallback: GitHub Pages (set Vite `base` to the repo sub-path). Site must stay up until 29 Jan 2027
- **No API keys** in the main app. Any future secret goes in `.env`, listed in `.gitignore`

## Coding conventions

- TypeScript `strict: true`. No `any` without a comment explaining why.
- **Coordinates are always `[lng, lat]`** (GeoJSON order). Distances in metres. CRS EPSG:4326 everywhere.
- Business logic (verdict, distances, rain thresholds, data cleaning) lives in **pure functions** in `src/lib/` and `scripts/lib/`, fully tested. React components stay thin.
- Network calls: timeouts, error states with friendly copy, cached last result.
- Accessibility: keyboard-reachable, visible focus, WCAG AA contrast on dark theme, `prefers-reduced-motion` disables animations, text alternative for every map-only signal.
- Responsive: works on a 360 px wide phone and a laptop.
- Scripts: `npm run dev`, `npm run build`, `npm run test`, `npm run lint`, `npm run data:build`, `npm run data:check -- --city <id>`

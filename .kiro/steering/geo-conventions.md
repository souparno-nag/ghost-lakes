---
inclusion: fileMatch
fileMatchPattern: ["scripts/**/*.ts", "src/lib/**/*.ts", "src/map/**/*.ts"]
---

# Geo conventions

## Coordinate order and units

- **Coordinates are always `[lng, lat]`** — GeoJSON order, everywhere. Never `[lat, lng]`.
- Distances in **metres**. CRS **EPSG:4326** everywhere.
- Geometry via **turf.js only**. No hand-rolled haversine or custom trig.

## Processed file schemas (`public/data/<city>/`)

### `lakes.geojson` — FeatureCollection of Polygon/MultiPolygon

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

### `flood-points.geojson` — FeatureCollection of Point

```ts
{ id, label, source, sourceYear, nearestLakeId, distanceToLakeM }
```

### `drains.geojson` — FeatureCollection of LineString

```ts
{ id, kind: "primary" | "secondary" | "tertiary" | "unknown", source }
```

### `stats.json`

```ts
interface CityStats {
  lakesTraced: number;
  floodPoints: number;
  floodPointsWithin100m: number;
  shareWithin100m: number; // 0..1, rounded to 2 dp
  method: string;          // plain-English description
  generatedAt: string;     // ISO date
}
```

## Verdict logic (single source of truth — lives in `src/lib/verdict.ts`)

```
distance = distance from point to nearest lake polygon edge (0 if inside)
inside polygon          -> "On a former lake bed"
0 < distance <= 100 m   -> "Near a former lake bed"
distance > 100 m        -> "Not near a traced former lake"
Display distance rounded to nearest 10 m, prefixed "about".
If the point is outside every traced coverage polygon -> "We haven't traced old maps for this area yet"
```

The coverage polygon (the area actually checked) must exist so the app never claims "not near" for untraced places.

## Old-map overlay corners

The pipeline computes the four corner coordinates from the QGIS world file (`.jgw`). World-file math: lines are A, D, B, E, C, F; `x = A·col + B·row + C`, `y = D·col + E·row + F`, where (C, F) is the centre of the top-left pixel. Outer corners are at pixel (−0.5, −0.5), (W−0.5, −0.5), (W−0.5, H−0.5), (−0.5, H−0.5). Corner order for MapLibre: `[TL, TR, BR, BL]` as `[lng, lat]`.

## Rain thresholds (keep in one config constant)

Based on IMD 24-hour categories:
- `>= 35 mm/day` → "Wet days ahead" (ghost lakes glow stronger)
- `>= 64.5 mm/day` → "Heavy rain forecast" (ghost lakes rise animation)

Never use "flood warning" language. Always link to the official forecast.

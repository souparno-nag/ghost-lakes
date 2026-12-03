// City config types shared by the app and the data pipeline.
// Positions are always [lng, lat] (GeoJSON order), CRS EPSG:4326.

/** Hand-edited input file `src/cities/<city>.json`. The pipeline reads it and never writes it. */
export interface CityConfig {
  id: string
  name: string
  center: [number, number]
  zoom: number
  bbox: [number, number, number, number] // [west, south, east, north]
  oldMaps: OldMapOverlay[]
  presets: { name: string; lngLat: [number, number] }[]
  dataPath: string
  floodPointSource?: SourceSpec
  drainSource?: SourceSpec
}

/** An optional external data source (e.g. an OpenCity KML file) declared in a city config. */
export interface SourceSpec {
  file: string
  title: string
  source: string
  license: string
  /**
   * Year of the dataset (e.g. the year the list was published), an integer. Optional while KML
   * ingestion is not built. `stats.json` credits every layer with a year (Requirement 12.7):
   * a flood-point source without one is credited with the newest `sourceYear` among its flood
   * points, and a drain source that contributes drains must have one.
   */
  year?: number
}

/** One scanned historical map. Input fields only; computed fields live in `OverlayResult`. */
export interface OldMapOverlay {
  id: string
  title: string
  year: number
  scale: string
  source: string
  license: string
  imageFile: string
  worldFile: string
  controlPointFile: string
  lakesFile: string
  coverageFile: string
}

/**
 * Contents of `public/data/<city>/stats.json`, written by the pipeline and read by the app.
 * No generation timestamp, so builds stay reproducible.
 */
export interface CityStats {
  lakesTraced: number
  floodPoints: number
  floodPointsWithin100m: number
  /** 0..1, rounded to 2 dp; null when floodPoints === 0. */
  shareWithin100m: number | null
  headlineAvailable: boolean
  method: string
  sources: { title: string; source: string; license: string; year: number }[]
}

/** Computed placement of one overlay, written by the pipeline to `public/data/<city>/overlays.json`. */
export interface OverlayResult {
  id: string
  available: boolean
  /** Web copy path relative to `public/`, e.g. "data/bangalore/oldmap-blr-1914.jpg". */
  image: string | null
  /** Image corners in TL, TR, BR, BL order, each [lng, lat]. */
  coordinates: [[number, number], [number, number], [number, number], [number, number]] | null
  alignmentRmsM: number | null
}

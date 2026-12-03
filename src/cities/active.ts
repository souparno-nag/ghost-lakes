// The Active_City (ghost-map Requirement 2.7). The single place that chooses which City_Config
// the app shows, so no component names a city. Adding a city means adding its JSON next to this
// file and pointing ACTIVE_CITY at it.
import type { CityConfig } from './types.ts'
import bangalore from './bangalore.json'

export const ACTIVE_CITY: CityConfig = bangalore as CityConfig

// Preset neighbourhood chips (ghost-map Requirements 3.12, 12.1). Tapping a chip hands its
// `lngLat` straight to the caller, which sets the Selected_Place with origin 'preset'. No
// Nominatim call is made, so presets work offline. Native buttons keep them keyboard-operable.
import type { CityConfig } from '../../cities/types.ts'

export type Preset = CityConfig['presets'][number]

export interface PresetChipsProps {
  presets: readonly Preset[]
  onSelect: (preset: Preset) => void
  /** Accessible name for the group. */
  label?: string
}

export function PresetChips({ presets, onSelect, label = 'Places to try' }: PresetChipsProps) {
  if (presets.length === 0) return null
  return (
    <ul className="preset-chips" aria-label={label}>
      {presets.map((preset) => (
        <li key={preset.name}>
          <button type="button" className="preset-chips__chip" onClick={() => onSelect(preset)}>
            {preset.name}
          </button>
        </li>
      ))}
    </ul>
  )
}

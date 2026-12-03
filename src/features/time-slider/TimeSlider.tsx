// Thin Time_Slider (ghost-map Requirements 7.1, 7.4, 7.6, 12.1). A native range input over the
// steps from `sliderSteps` (today first, then each old map oldest first), so arrow keys,
// Home/End and screen readers work without extra code. The value text is the step label.
import { useId } from 'react'
import type { SliderStep } from './steps.ts'

export interface TimeSliderProps {
  steps: readonly SliderStep[]
  selectedId: string
  onSelect: (stepId: string) => void
}

export function TimeSlider({ steps, selectedId, onSelect }: TimeSliderProps) {
  const inputId = useId()
  // Nothing to slide between without at least one old map.
  if (steps.length < 2) return null
  const index = Math.max(0, steps.findIndex((step) => step.id === selectedId))
  const current = steps[index]!

  return (
    <div className="time-slider">
      <label className="time-slider__label" htmlFor={inputId}>
        Slide back in time
      </label>
      <input
        id={inputId}
        className="time-slider__input"
        type="range"
        min={0}
        max={steps.length - 1}
        step={1}
        value={index}
        aria-valuetext={current.label}
        onChange={(event) => {
          const step = steps[Number(event.currentTarget.value)]
          if (step) onSelect(step.id)
        }}
      />
      <output className="time-slider__value" htmlFor={inputId} aria-live="polite">
        {current.label}
      </output>
    </div>
  )
}

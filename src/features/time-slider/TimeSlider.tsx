// Continuous Time_Slider (ghost-map Requirements 7.1, 7.4, 7.6, 12.1). A native range input
// keeps arrow-key, Home/End and screen-reader support. Its numeric position drives old-map opacity;
// the visible and accessible label names whichever discrete step is nearest.
import { useId } from 'react'
import { SLIDER_INCREMENT, nearestStepIndex, type SliderStep } from './steps.ts'

export interface TimeSliderProps {
  steps: readonly SliderStep[]
  position: number
  onPositionChange: (position: number) => void
}

export function TimeSlider({ steps, position, onPositionChange }: TimeSliderProps) {
  const inputId = useId()
  // Nothing to slide between without at least one old map.
  if (steps.length < 2) return null
  const current = steps[nearestStepIndex(position, steps.length)]!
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
        step={SLIDER_INCREMENT}
        value={position}
        aria-valuetext={current.label}
        onChange={(event) => onPositionChange(Number(event.currentTarget.value))}
      />
      <output className="time-slider__value" htmlFor={inputId} aria-live="polite">
        {current.label}
      </output>
    </div>
  )
}

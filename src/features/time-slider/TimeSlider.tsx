// Continuous cartographic time scrubber. The native range keeps keyboard and screen-reader support.
import { useId } from 'react'
import { motion } from 'motion/react'
import { TIME_SLIDER_LABEL } from '../../content/states.ts'
import { SLIDER_INCREMENT, nearestStepIndex, type SliderStep } from './steps.ts'
import { historicalYear, yearAtPosition } from './display.ts'

export interface TimeSliderProps {
  steps: readonly SliderStep[]
  position: number
  onPositionChange: (position: number) => void
  /** Test seam; App supplies the current operating-system preference. */
  reducedMotion?: boolean
  /** Defaults to the current calendar year and can be fixed in examples. */
  todayYear?: number
}

export function TimeSlider({
  steps,
  position,
  onPositionChange,
  reducedMotion = false,
  todayYear = new Date().getFullYear(),
}: TimeSliderProps) {
  const inputId = useId()
  if (steps.length < 2) return null
  const maximum = steps.length - 1
  const oldYear = historicalYear(steps)
  if (oldYear === null) return null
  const year = yearAtPosition(position, maximum, todayYear, oldYear)
  const current = steps[nearestStepIndex(position, steps.length)]!

  return (
    <div className="time-slider" data-reduced-motion={reducedMotion || undefined}>
      <div className="time-slider__heading">
        <label className="time-slider__label" htmlFor={inputId}>
          {TIME_SLIDER_LABEL}
        </label>
        <div className="time-slider__value" aria-hidden="true">
          <motion.span
            key={year}
            className="time-slider__year"
            initial={reducedMotion ? false : { y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
          >
            {year}
          </motion.span>
        </div>
        <output className="time-slider__announcement" htmlFor={inputId} aria-live="polite">
          {current.label}
        </output>
      </div>
      <input
        id={inputId}
        className="time-slider__input"
        type="range"
        min={0}
        max={maximum}
        step={SLIDER_INCREMENT}
        value={position}
        aria-valuetext={current.label}
        onChange={(event) => onPositionChange(Number(event.currentTarget.value))}
      />
      <div className="time-slider__ticks" aria-hidden="true">
        <span>{steps[0]!.label}</span>
        <span>{oldYear}</span>
      </div>
    </div>
  )
}

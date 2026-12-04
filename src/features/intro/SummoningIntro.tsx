import { useCallback, useEffect, useState, type CSSProperties, type MouseEvent } from 'react'
import { motion } from 'motion/react'
import { INTRO_SKIP_LABEL, introCountCopy, introHookCopy } from '../../content/states.ts'

export interface SummoningIntroProps {
  cityName: string
  lakeCount: number
  onComplete: () => void
  reducedMotion: boolean
}

const INTRO_DURATION_MS = 2000
const COUNT_DURATION_MS = 1250

export function SummoningIntro({
  cityName,
  lakeCount,
  onComplete,
  reducedMotion,
}: SummoningIntroProps) {
  const [visibleCount, setVisibleCount] = useState(0)
  const finish = useCallback(() => onComplete(), [onComplete])

  useEffect(() => {
    if (reducedMotion) return
    const count = Math.max(0, lakeCount)
    const intervalMs = count > 0 ? Math.max(40, Math.floor(COUNT_DURATION_MS / count)) : COUNT_DURATION_MS
    const interval = window.setInterval(() => {
      setVisibleCount((current) => {
        if (current >= count) {
          window.clearInterval(interval)
          return count
        }
        return current + 1
      })
    }, intervalMs)
    const timeout = window.setTimeout(finish, INTRO_DURATION_MS)
    const onKeyDown = () => finish()
    window.addEventListener('keydown', onKeyDown, { once: true })
    return () => {
      window.clearInterval(interval)
      window.clearTimeout(timeout)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [finish, lakeCount, reducedMotion])

  if (reducedMotion) return null
  const dotCount = Math.min(24, Math.max(0, lakeCount))
  const stopClick = (event: MouseEvent<HTMLButtonElement>) => event.stopPropagation()

  return (
    <motion.section
      className="summoning-intro"
      role="dialog"
      aria-modal="true"
      aria-label={introCountCopy(lakeCount)}
      onClick={finish}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
    >
      <div className="summoning-intro__mist" aria-hidden="true" />
      <div className="summoning-intro__lakes" aria-hidden="true">
        {Array.from({ length: dotCount }, (_, index) => (
          <span
            className="summoning-intro__lake"
            key={index}
            style={{ '--lake-index': index } as CSSProperties}
          />
        ))}
      </div>
      <div className="summoning-intro__content">
        <p className="summoning-intro__count" aria-hidden="true">
          {introCountCopy(Math.min(visibleCount, lakeCount))}
        </p>
        <p className="summoning-intro__hook">{introHookCopy(cityName)}</p>
        <button
          className="summoning-intro__skip"
          type="button"
          onClick={(event) => {
            stopClick(event)
            finish()
          }}
        >
          {INTRO_SKIP_LABEL}
        </button>
      </div>
    </motion.section>
  )
}

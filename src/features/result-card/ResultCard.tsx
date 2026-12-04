// Thin Result_Card. It renders the existing model unchanged; motion only controls presentation.
import { motion } from 'motion/react'
import { ABOUT_TITLE } from '../../content/states.ts'
import type { VerdictKind } from '../../lib/verdict.ts'
import { RainStrip } from '../rain/RainStrip.tsx'
import type { RainForecastState } from '../rain/rainForecast.ts'
import type { ResultCardModel } from './format.ts'
import { RESULT_REVEAL } from './reveal.ts'

export interface ResultCardProps {
  model: ResultCardModel
  verdictKind?: VerdictKind
  onOpenAbout?: () => void
  rainForecast?: RainForecastState
  /** Test seam; App supplies the current operating-system preference. */
  reducedMotion?: boolean
}

export function ResultCard({
  model,
  verdictKind,
  onOpenAbout,
  rainForecast = { kind: 'idle' },
  reducedMotion = false,
}: ResultCardProps) {
  const { label, detailText, alignmentNote, lake } = model
  const words = label.split(' ')
  const immediate = reducedMotion
  return (
    <motion.section
      className="result-card"
      data-verdict={verdictKind}
      aria-live="polite"
      aria-labelledby="result-card-verdict"
      initial={immediate ? false : { y: 18 }}
      animate={{ y: 0 }}
      exit={immediate ? { opacity: 1 } : { y: 14, opacity: 0 }}
      transition={
        immediate
          ? { duration: 0 }
          : { duration: RESULT_REVEAL.cardDurationS, ease: 'easeOut' }
      }
    >
      <h2 id="result-card-verdict" className="result-card__verdict" aria-label={label}>
        <span className="result-card__words" aria-hidden="true">
          {words.map((word, index) => (
            <motion.span
              className="result-card__word"
              key={`${word}-${index}`}
              initial={immediate ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                immediate
                  ? { duration: 0 }
                  : {
                      duration: RESULT_REVEAL.wordDurationS,
                      delay: index * RESULT_REVEAL.wordStaggerS,
                    }
              }
            >
              {word}
              {index < words.length - 1 ? ' ' : ''}
            </motion.span>
          ))}
        </span>
        <motion.span
          className="result-card__ripple"
          aria-hidden="true"
          initial={immediate ? false : { scaleX: 0, opacity: 0 }}
          animate={{ scaleX: 1, opacity: 1 }}
          transition={
            immediate
              ? { duration: 0 }
              : {
                  duration: RESULT_REVEAL.rippleDurationS,
                  delay: RESULT_REVEAL.rippleDelayS,
                }
          }
        />
      </h2>
      <motion.div
        className="result-card__body"
        initial={immediate ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={
          immediate
            ? { duration: 0 }
            : {
                duration: RESULT_REVEAL.bodyDurationS,
                delay: RESULT_REVEAL.bodyDelayS,
                ease: 'easeOut',
              }
        }
      >
        {detailText && <p className="result-card__distance">{detailText}</p>}
        {alignmentNote && <p className="result-card__alignment">{alignmentNote}</p>}
        {lake && (
          <>
            <p className="result-card__lake">
              <span>{lake.name}</span>
              <span>{lake.sourceYear}</span>
            </p>
            <dl className="result-card__facts">
              <div>
                <dt>Traced from</dt>
                <dd>{lake.sourceMapText}</dd>
              </div>
              <div>
                <dt>On the old map</dt>
                <dd>{lake.confidenceText}</dd>
              </div>
              <div>
                <dt>Today</dt>
                <dd>{lake.todayText}</dd>
              </div>
            </dl>
          </>
        )}
        {onOpenAbout && (
          <button className="result-card__about" type="button" onClick={onOpenAbout}>
            {ABOUT_TITLE}
          </button>
        )}
        <RainStrip forecast={rainForecast} />
      </motion.div>
    </motion.section>
  )
}

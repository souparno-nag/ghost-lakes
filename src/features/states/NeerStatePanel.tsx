// Neer's welcome and system-state presentation. Copy and actions remain sourced from states.ts.
import { motion } from 'motion/react'
import { NEER_LABEL, PRESETS_LABEL, RETRY_LABEL, type SystemStateView } from '../../content/states.ts'
import { PresetChips, type Preset } from '../search/PresetChips.tsx'

export interface NeerStatePanelProps {
  view: SystemStateView
  presets: readonly Preset[]
  onRetry: () => void
  onPreset: (preset: Preset) => void
  swooshing?: boolean
  reducedMotion?: boolean
}

/** Neer: an original water-drop ghost with expressive eyes, a wave and a wavy hem. */
export function NeerMark() {
  return (
    <svg
      className="neer-mark"
      role="img"
      aria-label={NEER_LABEL}
      viewBox="0 0 72 82"
      width="66"
      height="75"
      focusable="false"
    >
      <path
        className="neer-mark__glow"
        d="M36 4 C36 4 10 32 10 51 L10 72 Q17 64 23 72 Q30 80 36 72 Q43 64 49 72 Q56 80 62 72 L62 51 C62 32 36 4 36 4 Z"
      />
      <path
        className="neer-mark__body"
        d="M36 5 C36 5 13 33 13 51 L13 70 Q18 65 24 71 Q30 77 36 71 Q42 65 48 71 Q54 77 59 70 L59 51 C59 33 36 5 36 5 Z"
      />
      <g className="neer-mark__eyes">
        <ellipse className="neer-mark__eye" cx="28" cy="49" rx="3" ry="4" />
        <ellipse className="neer-mark__eye" cx="44" cy="49" rx="3" ry="4" />
      </g>
      <path className="neer-mark__smile" d="M31 58 Q36 62 41 58" />
      <path className="neer-mark__arm neer-mark__arm--wave" d="M56 52 Q67 45 66 35" />
      <path className="neer-mark__arm neer-mark__arm--rest" d="M16 54 Q7 57 5 65" />
    </svg>
  )
}

export function NeerStatePanel({
  view,
  presets,
  onRetry,
  onPreset,
  swooshing = false,
  reducedMotion = false,
}: NeerStatePanelProps) {
  const loading = view.id === 'loading'
  const swoosh = swooshing && !reducedMotion
  return (
    <motion.section
      className="neer-state"
      data-state={view.id}
      data-swooshing={swoosh || undefined}
      data-reduced-motion={reducedMotion || undefined}
      aria-busy={loading}
      initial={reducedMotion ? false : { opacity: 0, y: 8 }}
      animate={swoosh ? { opacity: 0, x: 150, y: -24, rotate: 12 } : { opacity: 1, x: 0, y: 0, rotate: 0 }}
      exit={reducedMotion ? { opacity: 1 } : { opacity: 0, x: 150, y: -24, rotate: 12 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.32, ease: 'easeOut' }}
    >
      <div className="neer-state__voice">
        <NeerMark />
        <p className="neer-state__copy">{view.copy}</p>
      </div>
      {view.nextActions.length > 0 && (
        <div className="neer-state__actions">
          {view.nextActions.map((action, i) => {
            switch (action.kind) {
              case 'retry':
                return (
                  <button key={i} type="button" className="neer-state__retry" onClick={onRetry}>
                    {RETRY_LABEL}
                  </button>
                )
              case 'presets':
                return <PresetChips key={i} presets={presets} onSelect={onPreset} label={PRESETS_LABEL} />
              case 'link':
                return (
                  <a key={i} className="neer-state__link" href={action.href} target="_blank" rel="noreferrer">
                    {action.label}
                  </a>
                )
            }
          })}
        </div>
      )}
    </motion.section>
  )
}

// Neer's state panel (ghost-map Requirements 2.6, 3.11, 10.5, 10.6, 10.8, 13.1, 13.2).
// Thin and hook-free, so tests can call it as a plain function and inspect the element tree.
// It renders one `SystemStateView` from `systemState()` in `src/content/states.ts`: the
// State_Copy beside Neer's water-drop mark, then each Next_Action as a control. All copy and
// labels come from `states.ts`; none is written here. Neer appears only in this panel, which the
// app renders only for a System_State, never over a Verdict.
//
// The caller binds `onRetry` to the right thing (a data reload or a search resubmit) and owns
// the aria-live region the panel sits in, so a change of state is announced.
import { NEER_LABEL, PRESETS_LABEL, RETRY_LABEL, type SystemStateView } from '../../content/states.ts'
import { PresetChips, type Preset } from '../search/PresetChips.tsx'

export interface NeerStatePanelProps {
  view: SystemStateView
  presets: readonly Preset[]
  onRetry: () => void
  onPreset: (preset: Preset) => void
}

/** Neer: an original water-drop ghost with two eyes and a wavy hem. Drawn here, not reused. */
export function NeerMark() {
  return (
    <svg
      className="neer-mark"
      role="img"
      aria-label={NEER_LABEL}
      viewBox="0 0 48 56"
      width="48"
      height="56"
      focusable="false"
    >
      <path
        className="neer-mark__body"
        d="M24 3 C24 3 7 23 7 35 L7 50 Q11 46 15 50 Q19 54 24 50 Q29 46 33 50 Q37 54 41 50 L41 35 C41 23 24 3 24 3 Z"
      />
      <ellipse className="neer-mark__eye" cx="18" cy="34" rx="2.6" ry="3.4" />
      <ellipse className="neer-mark__eye" cx="30" cy="34" rx="2.6" ry="3.4" />
    </svg>
  )
}

export function NeerStatePanel({ view, presets, onRetry, onPreset }: NeerStatePanelProps) {
  const loading = view.id === 'loading'
  return (
    <section className="neer-state" data-state={view.id} aria-busy={loading}>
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
    </section>
  )
}

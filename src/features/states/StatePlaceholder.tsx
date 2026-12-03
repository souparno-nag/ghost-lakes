// TEMPORARY System_State slot for task 7.3; task 13.3 replaces it with the Neer state panel,
// which reads its copy from `systemState()` in `src/content/states.ts` (task 13.1).
//
// Until then this renders no State_Copy at all, only the state id (as a data attribute and a
// visually plain marker) and the state's Next_Actions, so no final copy ends up in a component.
import type { NextAction, SystemStateId } from '../../content/states.ts'
import { PresetChips, type Preset } from '../search/PresetChips.tsx'

export interface StatePlaceholderProps {
  state: SystemStateId
  nextActions: readonly NextAction[]
  presets: readonly Preset[]
  onRetry: () => void
  onPreset: (preset: Preset) => void
}

export function StatePlaceholder({ state, nextActions, presets, onRetry, onPreset }: StatePlaceholderProps) {
  return (
    <section className="state-slot" data-state={state} aria-live="polite" aria-busy={state === 'loading'}>
      <p className="state-slot__id">{state}</p>
      {nextActions.map((action, i) => {
        switch (action.kind) {
          case 'retry':
            return (
              <button key={i} type="button" className="state-slot__retry" onClick={onRetry}>
                Retry
              </button>
            )
          case 'presets':
            return <PresetChips key={i} presets={presets} onSelect={onPreset} />
          case 'link':
            return (
              <a key={i} className="state-slot__link" href={action.href} target="_blank" rel="noreferrer">
                {action.label}
              </a>
            )
        }
      })}
    </section>
  )
}

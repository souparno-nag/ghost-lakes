// Which panel shows (ghost-map Requirements 2.3–2.5, 3.6–3.10, 5.7, 10.5, 10.8, 14.4).
// Pure: one decision table from app state to the Result_Card or one System_State.
//
// Online status is a parameter and is never read from `navigator` here, so every branch is
// testable. Next_Actions come from `nextActionsFor` in `src/content/states.ts`, the single table
// of actions.

import { nextActionsFor, type NextAction, type SystemStateId } from '../content/states.ts'
import type { DistanceLake } from './geo.ts'
import type { PlaceEvaluation } from './evaluate.ts'

/** The latest unresolved search failure. `blocked-offline`: refused before any request was sent. */
export type SearchFailure = 'no-results' | 'rate-limited' | 'unreachable' | 'blocked-offline'

export interface PanelInput<L extends DistanceLake = DistanceLake> {
  /** From `useOnlineStatus`; never read inside this module. */
  online: boolean
  data: 'loading' | 'ready' | 'failed'
  search: SearchFailure | null
  hasSelection: boolean
  /** Null unless data is ready and a place is selected. */
  evaluation: PlaceEvaluation<L> | null
}

/**
 * What a `retry` Next_Action should re-run: the city data load (Requirement 2.6) or the current
 * search (Requirement 3.11). Null for states that offer no retry.
 */
export type RetryTarget = 'data' | 'search' | null

export type Panel =
  | { kind: 'card' }
  | { kind: 'state'; state: SystemStateId; nextActions: NextAction[]; retryTarget: RetryTarget }

function statePanel(state: SystemStateId, retryTarget: RetryTarget = null): Panel {
  return { kind: 'state', state, nextActions: nextActionsFor(state), retryTarget }
}

/** Choose the panel, highest precedence first (design, "src/lib/panel.ts"). */
export function selectPanel<L extends DistanceLake>(input: PanelInput<L>): Panel {
  const { online, data, search, hasSelection, evaluation } = input

  if (data === 'loading') return statePanel('loading')
  if (data === 'failed') return statePanel(online ? 'data-unavailable' : 'offline', 'data')

  if (search === 'rate-limited') return statePanel('search-rate-limited', 'search')
  if (search === 'blocked-offline') return statePanel('offline', 'search')
  if (search === 'unreachable') return statePanel(online ? 'search-unavailable' : 'offline', 'search')
  if (search === 'no-results') return statePanel('no-results')

  // A selection without an evaluation cannot be answered yet, so it reads as no selection.
  if (!hasSelection || evaluation === null) return statePanel('welcome')
  if (!evaluation.inBbox) return statePanel('outside-the-city')
  if (evaluation.verdict.kind === 'not-traced') return statePanel('not-traced-yet')

  return { kind: 'card' }
}

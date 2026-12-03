// Neer and the nine system states (ghost-map Requirement 10). Pure: no IO, no DOM.
//
// This is the single home of every System_State id and its Next_Actions. The State_Copy strings
// and `systemState(id, ctx)` arrive in task 13.1, which extends this file; `nextActionsFor` stays
// the one table of actions, so `selectPanel` and the copy can never disagree about them.

export const SYSTEM_STATE_IDS = [
  'welcome',
  'loading',
  'no-results',
  'search-rate-limited',
  'offline',
  'search-unavailable',
  'data-unavailable',
  'outside-the-city',
  'not-traced-yet',
] as const

export type SystemStateId = (typeof SYSTEM_STATE_IDS)[number]

/** The repository's public GitHub tree, used because the deployed site serves only `public/`. */
export const REPO_FILE_URL = 'https://github.com/souparno-nag/ghost-lakes/blob/main'

export type NextAction =
  /** Retry the thing that failed; the caller binds it to a data reload or a search resubmit. */
  | { kind: 'retry' }
  /** The Active_City's preset neighbourhood chips (from the City_Config `presets`). */
  | { kind: 'presets' }
  /** An external link. `repoPath`, when present, is the repo-relative file the URL points at. */
  | { kind: 'link'; href: string; label: string; repoPath?: string }

/** The not-traced-yet Next_Action: the Trace_Guide on GitHub (Requirements 10.3, 15.3). */
export const TRACE_GUIDE_ACTION: NextAction = {
  kind: 'link',
  href: `${REPO_FILE_URL}/docs/TRACE_YOUR_CITY.md`,
  label: 'Help trace this area',
  repoPath: 'docs/TRACE_YOUR_CITY.md',
}

const NEXT_ACTIONS: Record<SystemStateId, readonly NextAction[]> = {
  welcome: [{ kind: 'presets' }],
  loading: [],
  'no-results': [{ kind: 'presets' }],
  'search-rate-limited': [{ kind: 'retry' }],
  offline: [{ kind: 'retry' }],
  'search-unavailable': [{ kind: 'retry' }, { kind: 'presets' }],
  'data-unavailable': [{ kind: 'retry' }],
  'outside-the-city': [{ kind: 'presets' }],
  'not-traced-yet': [TRACE_GUIDE_ACTION],
}

/**
 * The Next_Actions for one state, per Requirement 10.3 (loading has none, Requirement 10.4).
 * Returns fresh copies so a caller cannot change the table.
 */
export function nextActionsFor(id: SystemStateId): NextAction[] {
  return NEXT_ACTIONS[id].map((action) => ({ ...action }))
}

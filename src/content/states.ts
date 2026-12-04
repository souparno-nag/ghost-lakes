// Neer and the nine system states (ghost-map Requirement 10). Pure: no IO, no DOM.
//
// This is the single home of every System_State id, its State_Copy (Neer's voice) and its
// Next_Actions. No state copy lives in component JSX (Requirement 13.2). `nextActionsFor` is the
// one table of actions, used by both `selectPanel` and `systemState`, so they never disagree.
//
// Two copy lines deliberately differ from the brief's section 11.1 draft (requirements
// Introduction item 6): the loading year comes from the Earliest_Available_Overlay instead of a
// literal "1955", and the not-traced-yet line is reworded. Every city name comes from the Active
// City_Config `name` (Requirement 10.17).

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

/** Label of the `retry` Next_Action button, kept here so no state copy lives in JSX. */
export const RETRY_LABEL = 'Try again'

/** Accessible name of the `presets` Next_Action chip group. */
export const PRESETS_LABEL = 'Places to try'

/** Text alternative for Neer's water-drop mark beside the State_Copy. */
export const NEER_LABEL = 'Neer, the lake ghost'

/** Stable interface labels live with system-state copy rather than in component JSX. */
export const APP_TITLE_GHOST = 'Ghost'
export const APP_TITLE_LAKES = 'Lakes'
export const APP_TAGLINE = 'Find the lakes your city forgot.'
export const SEARCH_SUBMIT_LABEL = 'Search'
export const searchLabel = (cityName: string): string => `Search an address in ${cityName}`
export const ABOUT_TITLE = 'How we know'
export const ABOUT_CLOSE_LABEL = 'Close How we know'
export const TRACE_YOUR_CITY_LABEL = 'Trace your city'
export const SPECS_LABEL = 'Read the project specs'
export const KIRO_LOG_LABEL = 'See how Kiro helped'
export const TIME_SLIDER_LABEL = 'Slide back in time'
export const INTRO_SKIP_LABEL = 'Skip intro'
export const SHEET_EXPAND_LABEL = 'Expand details'
export const SHEET_COLLAPSE_LABEL = 'Collapse details'
export const introCountCopy = (lakeCount: number): string =>
  `${lakeCount} ${lakeCount === 1 ? 'lost lake' : 'lost lakes'} found`
export const introHookCopy = (cityName: string): string =>
  `${cityName}'s old maps still hold surprises. What was here?`
export const ABOUT_SPECS_URL = `${REPO_FILE_URL}/.kiro/specs/ghost-map/requirements.md`
export const ABOUT_KIRO_LOG_URL = `${REPO_FILE_URL}/docs/kiro-log.md`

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

/** What the templated State_Copy is filled from. */
export interface StateContext {
  /** The Active_City City_Config `name`, e.g. "Bengaluru". */
  cityName: string
  /**
   * The City_Config `oldMaps` year of the Earliest_Available_Overlay, from
   * `earliestAvailableOverlayYear` in `src/features/time-slider/steps.ts`; null when no overlay
   * is available.
   */
  oldestOverlayYear: number | null
}

export interface SystemStateView {
  id: SystemStateId
  copy: string
  nextActions: NextAction[]
}

/** Loading copy when the city has no available overlay, so no year is ever invented. */
export const LOADING_COPY_NO_YEAR = 'Summoning the old map…'

const STATE_COPY: Record<SystemStateId, (ctx: StateContext) => string> = {
  // Requirement 10.9
  welcome: () => 'Type an address, or tap a place below, to see whether a lake once lay there.',
  // Requirement 10.10
  loading: ({ oldestOverlayYear }) =>
    oldestOverlayYear === null ? LOADING_COPY_NO_YEAR : `Summoning the ${oldestOverlayYear} map…`,
  // Requirement 10.2 (brief section 11.1, "Address not found")
  'no-results': () => "Even ghosts get lost. I couldn't find that one.",
  // Requirement 10.11
  'search-rate-limited': () => 'The search service needs a breather. Try again in a few seconds.',
  // Requirements 10.2, 10.12 (brief section 11.1, "Offline")
  offline: () => "You're offline. The ghosts will wait.",
  // Requirement 10.13
  'search-unavailable': () =>
    "I can't reach the search service right now. Try again, or tap a place below.",
  // Requirement 10.14
  'data-unavailable': () => "The old maps didn't load. Let's try that again.",
  // Requirement 10.15
  'outside-the-city': ({ cityName }) =>
    `That spot is beyond the edges of my old maps. I only haunt ${cityName} for now.`,
  // Requirement 10.16
  'not-traced-yet': ({ cityName }) =>
    `I haven't wandered this far yet. The old maps I've traced only cover part of ${cityName}.`,
}

/**
 * The State_Copy and Next_Actions for one System_State, templated from the Active_City.
 * Neer speaks only through these states, never over a Verdict (Requirement 10.6).
 */
export function systemState(id: SystemStateId, ctx: StateContext): SystemStateView {
  return { id, copy: STATE_COPY[id](ctx), nextActions: nextActionsFor(id) }
}

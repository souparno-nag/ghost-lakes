import type { RefObject } from 'react'
import { ABOUT_TITLE, APP_TAGLINE, APP_TITLE_GHOST, APP_TITLE_LAKES } from '../../content/states.ts'

/** Product identity. The visually adjacent trigger follows search in the DOM to keep search first. */
export function AppHeader() {
  return (
    <header className="app-header">
      <h1 className="wordmark" aria-label={`${APP_TITLE_GHOST} ${APP_TITLE_LAKES}`}>
        <span className="wordmark__ghost" aria-hidden="true">
          {APP_TITLE_GHOST}
        </span>{' '}
        <span className="wordmark__lakes" aria-hidden="true">
          {APP_TITLE_LAKES}
        </span>
      </h1>
      <p className="app-header__tagline">{APP_TAGLINE}</p>
    </header>
  )
}

export interface AboutTriggerProps {
  onOpen: () => void
  buttonRef?: RefObject<HTMLButtonElement | null>
}

export function AboutTrigger({ onOpen, buttonRef }: AboutTriggerProps) {
  return (
    <button
      ref={buttonRef}
      className="app-header__about"
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
    >
      {ABOUT_TITLE}
    </button>
  )
}

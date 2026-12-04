import { APP_TAGLINE, APP_TITLE_GHOST, APP_TITLE_LAKES } from '../../content/states.ts'

/** Product identity only. Secondary actions join this row in the About-drawer step. */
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

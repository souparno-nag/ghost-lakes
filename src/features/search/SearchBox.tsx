// Thin Address_Search form (ghost-map Requirements 3.2, 3.4, 12.1). Typing only updates the text;
// a query goes out only when the form is submitted, by Enter or the Search_Submit_Control, and
// `onSubmit` (the search controller) refuses it during the 1 s disable. The button is also
// disabled then, which blocks implicit Enter submission in the browser as well.
import { useId, type FormEvent } from 'react'
import { SEARCH_SUBMIT_LABEL, searchLabel } from '../../content/states.ts'

export interface SearchBoxProps {
  text: string
  onTextChange: (text: string) => void
  onSubmit: () => void
  /** False during the 1 s disable after a request, or while the text is blank. */
  canSubmit: boolean
  /** A request is in flight. */
  pending: boolean
  /** City name for the input label, from the City_Config (never hard-coded). */
  cityName: string
}

export function SearchBox({
  text,
  onTextChange,
  onSubmit,
  canSubmit,
  pending,
  cityName,
}: SearchBoxProps) {
  const inputId = useId()
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (canSubmit) onSubmit()
  }
  return (
    <form className="search-box" role="search" onSubmit={handleSubmit}>
      <label htmlFor={inputId} className="search-box__label">
        {searchLabel(cityName)}
      </label>
      <div className="search-box__row">
        <span className="search-box__field">
          <svg
            className="search-box__icon"
            viewBox="0 0 24 24"
            width="20"
            height="20"
            aria-hidden="true"
          >
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m15.4 15.4 4.1 4.1" />
          </svg>
          <input
            id={inputId}
            type="search"
            name="q"
            className="search-box__input"
            value={text}
            onChange={(event) => onTextChange(event.target.value)}
            autoComplete="off"
            enterKeyHint="search"
          />
        </span>
        <button
          type="submit"
          className="search-box__submit"
          disabled={!canSubmit}
          aria-busy={pending}
          data-pending={pending || undefined}
        >
          {SEARCH_SUBMIT_LABEL}
        </button>
      </div>
    </form>
  )
}

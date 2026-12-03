// Thin Address_Search form (ghost-map Requirements 3.2, 3.4, 12.1). Typing only updates the text;
// a query goes out only when the form is submitted, by Enter or the Search_Submit_Control, and
// `onSubmit` (the search controller) refuses it during the 1 s disable. The button is also
// disabled then, which blocks implicit Enter submission in the browser as well.
import { useId, type FormEvent } from 'react'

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
        Search an address in {cityName}
      </label>
      <div className="search-box__row">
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
        <button
          type="submit"
          className="search-box__submit"
          disabled={!canSubmit}
          aria-busy={pending}
        >
          Search
        </button>
      </div>
    </form>
  )
}

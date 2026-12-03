// Thin Sources_Panel (ghost-map Requirements 9.1–9.5, 11.4). Renders the `sourceCredits` list
// as plain links; the credits and their wording come from `sources.ts`. A native
// <details>/<summary> makes the toggle keyboard-operable with no state.
import type { Credit } from './sources.ts'

export interface SourcesPanelProps {
  credits: Credit[]
}

export function SourcesPanel({ credits }: SourcesPanelProps) {
  return (
    <details className="info-panel sources-panel">
      <summary className="info-panel__summary">
        <h2 className="info-panel__heading">Sources</h2>
      </summary>
      <ul className="info-panel__body sources-panel__list">
        {credits.map((credit) => (
          <li key={`${credit.title}|${credit.href}`}>
            <a href={credit.href} target="_blank" rel="noopener noreferrer">
              {credit.title}
            </a>
            {credit.year !== undefined && ` (${credit.year})`} · {credit.license}
          </li>
        ))}
      </ul>
    </details>
  )
}

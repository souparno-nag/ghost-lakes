// Expanded source-credit content for the About drawer.
import type { Credit } from './sources.ts'

export interface SourcesPanelProps {
  credits: Credit[]
}

export function SourcesPanel({ credits }: SourcesPanelProps) {
  return (
    <section className="info-panel sources-panel" aria-labelledby="sources-panel-heading">
      <h2 id="sources-panel-heading" className="info-panel__heading">
        Sources
      </h2>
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
    </section>
  )
}

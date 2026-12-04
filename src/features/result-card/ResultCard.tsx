// Thin Result_Card (ghost-map Requirements 5.1, 5.8, 12.4). Renders a `ResultCardModel` from
// `formatResultCard` as text, so the verdict, the nearest lake and the distance are all readable
// without the map. No verdict, distance or wording rule lives here; the strings come from
// `format.ts` and `src/lib/verdict.ts`. Plain, serious wording only (data-honesty rule 7).
import type { ResultCardModel } from './format.ts'

export interface ResultCardProps {
  model: ResultCardModel
}

export function ResultCard({ model }: ResultCardProps) {
  const { label, detailText, alignmentNote, lake } = model
  return (
    <section className="result-card" aria-live="polite" aria-labelledby="result-card-verdict">
      <h2 id="result-card-verdict" className="result-card__verdict">
        {label}
      </h2>
      {detailText && <p className="result-card__distance">{detailText}</p>}
      {alignmentNote && <p className="result-card__alignment">{alignmentNote}</p>}
      {lake && (
        <dl className="result-card__facts">
          <div>
            <dt>Nearest traced lake</dt>
            <dd>{lake.name}</dd>
          </div>
          <div>
            <dt>Traced from</dt>
            <dd>
              {lake.sourceMapTitle} ({lake.sourceYear})
            </dd>
          </div>
          <div>
            <dt>On the old map</dt>
            <dd>{lake.confidenceText}</dd>
          </div>
          <div>
            <dt>Today</dt>
            <dd>{lake.todayText}</dd>
          </div>
        </dl>
      )}
    </section>
  )
}

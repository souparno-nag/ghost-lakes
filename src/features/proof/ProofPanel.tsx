// Expanded proof content for the About drawer. All numbers and sentences come from ProofModel.
import type { ProofModel } from './proof.ts'

export interface ProofPanelProps {
  model: ProofModel
}

export function ProofPanel({ model }: ProofPanelProps) {
  return (
    <section className="info-panel proof-panel" aria-labelledby="proof-panel-heading">
      <h2 id="proof-panel-heading" className="info-panel__heading">
        How we know
      </h2>
      <div className="info-panel__body">
        {model.headline !== null && <p className="proof-panel__headline">{model.headline}</p>}
        <p className="proof-panel__count">{model.lakesTracedText}</p>
        <p className="proof-panel__method">{model.method}</p>
        {model.alignment.length > 0 && (
          <>
            <h3 className="info-panel__subheading">Alignment error</h3>
            <p className="proof-panel__note">{model.alignmentNote}</p>
            <ul className="proof-panel__alignment">
              {model.alignment.map((line) => (
                <li key={line.overlayId}>
                  {line.mapLabel}: {line.errorText}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  )
}

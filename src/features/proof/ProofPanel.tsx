// Thin Proof_Panel (ghost-map Requirements 8.1–8.5, 11.4). Renders a `ProofModel` from
// `proof.ts`; every number and sentence comes from there. A native <details>/<summary> makes
// the toggle keyboard-operable with no state. Plain, serious wording only.
import type { ProofModel } from './proof.ts'

export interface ProofPanelProps {
  model: ProofModel
}

export function ProofPanel({ model }: ProofPanelProps) {
  return (
    <details className="info-panel proof-panel">
      <summary className="info-panel__summary">
        <h2 className="info-panel__heading">How we know</h2>
      </summary>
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
    </details>
  )
}

import { useState } from 'react'
import { createPortal } from 'react-dom'
import KGGraph from './visualization/KGGraph'

function useStats(triplets = []) {
  const tripleCount   = triplets.length
  const entityCount   = new Set(triplets.flatMap(t => [t.baş, t.uç].filter(Boolean))).size
  const relationCount = new Set(triplets.map(t => t.ilişki).filter(Boolean)).size
  return { tripleCount, entityCount, relationCount }
}

function getTopRelations(triplets = []) {
  const counts = new Map()
  triplets.forEach(triplet => {
    if (!triplet.ilişki) return
    counts.set(triplet.ilişki, (counts.get(triplet.ilişki) || 0) + 1)
  })
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
}

function ExpandIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M1 4.5V1H4.5M7.5 1H11V4.5M11 7.5V11H7.5M4.5 11H1V7.5"
        stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
}


export default function ResultCard({ slotLabel, model, text, kgLabel, promptLabel, embeddingLabel, ontologyLabel, status, triplets, highlight, errorMessage, onDelete }) {
  const [expanded, setExpanded] = useState(false)
  const { tripleCount, entityCount, relationCount } = useStats(status === 'done' ? triplets : [])
  const statusLabel = status === 'done' ? 'Ready' : status === 'loading' ? 'Running' : status === 'error' ? 'Error' : 'Queued'
  const topRelations = getTopRelations(status === 'done' ? triplets : [])
  const highlightedEntities = Array.isArray(highlight) ? highlight.filter(Boolean).slice(0, 6) : []

  return (
    <div className="result-card">
      <div className="result-card-header">
        <div>
          <span className="slot-kicker">{slotLabel}</span>
          <h3 className="result-card-title">{kgLabel}</h3>
        </div>
        <button className="result-card-delete" onClick={onDelete} aria-label="Kartı sil">
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
            <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
          </svg>
        </button>
      </div>

      <div className="result-chips">
        <span className="result-chip">
          <span className="result-chip-dot" />
          {promptLabel}
        </span>
        <span className="result-chip">
          <span className="result-chip-dot result-chip-dot--prompt" />
          {model}
        </span>

        {embeddingLabel && (
          <span className="result-chip">
            <span className="result-chip-dot result-chip-dot--embedding" />
            {embeddingLabel}
          </span>
        )}

        {ontologyLabel && (
          <span className="result-chip">
            <span className="result-chip-dot result-chip-dot--embedding" />
            {ontologyLabel}
          </span>
        )}

        {status === 'done' && (
          <div className="result-card-stats">
            <div className="result-card-stat">
              <span className="result-card-stat-value">{tripleCount}</span>
              <span className="result-card-stat-label">Triple</span>
            </div>
            <span className="result-card-stat-sep" />
            <div className="result-card-stat">
              <span className="result-card-stat-value">{entityCount}</span>
              <span className="result-card-stat-label">Benzersiz Varlık</span>
            </div>
            <span className="result-card-stat-sep" />
            <div className="result-card-stat">
              <span className="result-card-stat-value">{relationCount}</span>
              <span className="result-card-stat-label">Benzersiz İlişki</span>
            </div>
          </div>
        )}
      </div>

      <p className="result-card-text">{text}</p>

      <div className="result-card-body">
        {status === 'loading' && (
          <div className="result-card-state">
            <div className="result-card-loading">
              <span /><span /><span />
            </div>
            <p className="result-card-hint">Tripletler çıkarılıyor…</p>
          </div>
        )}

        {status === 'error' && (
          <div className="result-card-state">
            <p className="result-card-hint result-card-hint--error">
              {errorMessage || 'LLM isteği başarısız.'}
            </p>
          </div>
        )}

        {status === 'done' && (
          <>
            <button
              className="result-card-expand"
              onClick={() => setExpanded(true)}
              aria-label="Grafı büyüt"
            >
              <ExpandIcon />
            </button>
            <KGGraph triplets={triplets ?? []} highlight={highlight ?? []} />
          </>
        )}
      </div>

      <div className={`slot-status slot-status--${status}`}>
        Status: {statusLabel}
      </div>

      {expanded && createPortal(
        <div className="kg-modal-overlay" onClick={() => setExpanded(false)}>
          <div className="kg-modal" onClick={e => e.stopPropagation()}>
            <div className="kg-modal-header">
              <div>
                <span className="kg-modal-kicker">Graph Explorer</span>
                <h2 className="kg-modal-title">{slotLabel} / {kgLabel}</h2>
              </div>
              <div className="kg-modal-chips" aria-label="Configuration">
                <span className="result-chip"><span className="result-chip-dot" />{promptLabel}</span>
                <span className="result-chip"><span className="result-chip-dot result-chip-dot--prompt" />{model}</span>
                {embeddingLabel ? (
                  <span className="result-chip">
                    <span className="result-chip-dot result-chip-dot--embedding" />{embeddingLabel}
                  </span>
                ) : (
                  <span className="result-chip">No embedding required</span>
                )}
                {ontologyLabel && (
                  <span className="result-chip">
                    <span className="result-chip-dot result-chip-dot--embedding" />{ontologyLabel}
                  </span>
                )}
              </div>
              <button
                className="kg-modal-close"
                onClick={() => setExpanded(false)}
                aria-label="Kapat"
              >
                <svg width="11" height="11" viewBox="0 0 10 10" fill="none">
                  <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                </svg>
              </button>
            </div>
            <div className="kg-modal-body">
              <div className="graph-explorer-stage">
                <div className="graph-toolbar">
                  <span>Standard View</span>
                  <strong>{tripleCount} triples</strong>
                </div>
                <KGGraph triplets={triplets ?? []} highlight={highlight ?? []} />
              </div>
              <aside className="graph-side-panel" aria-label="Graph details">
                <section className="graph-panel-section">
                  <span className="graph-panel-kicker">Configuration</span>
                  <h3>{kgLabel}</h3>
                  <div className="graph-stat-grid">
                    <div>
                      <span>Entities</span>
                      <strong>{entityCount}</strong>
                    </div>
                    <div>
                      <span>Relations</span>
                      <strong>{relationCount}</strong>
                    </div>
                    <div>
                      <span>Triples</span>
                      <strong>{tripleCount}</strong>
                    </div>
                  </div>
                </section>

                <section className="graph-panel-section">
                  <span className="graph-panel-kicker">Highlighted Entities</span>
                  {highlightedEntities.length > 0 ? (
                    <div className="entity-chip-list">
                      {highlightedEntities.map(entity => (
                        <span className="entity-chip" key={entity}>{entity}</span>
                      ))}
                    </div>
                  ) : (
                    <p className="graph-panel-note">Backend did not return highlighted entities for this graph.</p>
                  )}
                </section>

                <section className="graph-panel-section">
                  <span className="graph-panel-kicker">Top Relations</span>
                  {topRelations.length > 0 ? (
                    <div className="relation-list">
                      {topRelations.map(([relation, count]) => (
                        <div className="relation-row" key={relation}>
                          <span>{relation}</span>
                          <strong>{count}</strong>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="graph-panel-note">No relation data is available.</p>
                  )}
                </section>
              </aside>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}

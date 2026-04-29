import { useState, useEffect } from 'react'
import './App.css'
import GraphCanvas from './GraphCanvas'
import PlusGraph   from './PlusGraph'
import ResultCard  from './ResultCard'

const GROUPS = [
  {
    id: 'veri',
    cx: 0.1, cy: 0.28,
    nodes: [
      { id: 'Wikipedia',    type: 'step' },
      { id: 'Wikidata',     type: 'step' },
      { id: 'Akademik',     type: 'step' },
      { id: 'Veri Toplama', type: 'step' },
    ],
    links: [
      { source: 'Wikipedia',    target: 'Veri Toplama' },
      { source: 'Wikidata',     target: 'Veri Toplama' },
      { source: 'Akademik',     target: 'Veri Toplama' },
    ],
  },
  {
    id: 'llm',
    cx: 0.9, cy: 0.22,
    nodes: [
      { id: 'LLM',            type: 'step' },
      { id: 'Triple Çıkarım', type: 'step' },
      { id: 'APE / DSPy',     type: 'step' },
    ],
    links: [
      { source: 'APE / DSPy', target: 'LLM' },
      { source: 'LLM',        target: 'Triple Çıkarım' },
    ],
  },
  {
    id: 'dogrulama',
    cx: 0.1, cy: 0.75,
    nodes: [
      { id: 'Wikontic',              type: 'step' },
      { id: 'Ontoloji Doğrulama',    type: 'step' },
      { id: 'Maliyet Optimizasyonu', type: 'step' },
    ],
    links: [
      { source: 'Wikontic',           target: 'Ontoloji Doğrulama' },
      { source: 'Ontoloji Doğrulama', target: 'Maliyet Optimizasyonu' },
    ],
  },
  {
    id: 'sonuc',
    cx: 0.9, cy: 0.78,
    nodes: [
      { id: 'Varlık Tekilleştirme', type: 'step' },
      { id: 'Bilgi Grafı',          type: 'person' },
      { id: '22M+ Triple',          type: 'person' },
    ],
    links: [
      { source: 'Varlık Tekilleştirme', target: 'Bilgi Grafı' },
      { source: 'Bilgi Grafı',          target: '22M+ Triple' },
    ],
  },
]

const MAX = 300

function App() {
  const [text, setText]           = useState('')
  const [models, setModels]       = useState([])
  const [model, setModel]         = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [expanded, setExpanded]   = useState(false)
  const [cards, setCards]         = useState([])

  useEffect(() => {
    fetch('/api/models')
      .then(r => r.json())
      .then(data => {
        setModels(data)
        if (data.length > 0) setModel(data[0].id)
      })
  }, [])

  const isActive = text.length > 0

  function handleSend() {
    if (!text.trim()) return
    setSubmitted(true)
  }

  async function handleGraphSend(sel) {
    if (cards.length >= 3) return
    const cardId = Date.now()

    setCards(prev => [...prev, {
      id:             cardId,
      model,
      text,
      kgLabel:        sel.kgLabel,
      promptLabel:    sel.promptLabel,
      embeddingLabel: sel.embeddingLabel || null,
      status:         'loading',
      triplets:       [],
      highlight:      [],
    }])
    setExpanded(false)

    try {
      const res = await fetch('/api/extract', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          text,
          model,
          prompt_type:     sel.prompt,
          kg_type:         sel.kg,
          embedding_model: sel.embedding || 'contriever',
        }),
      })
      if (!res.ok) throw new Error(res.statusText)
      const data = await res.json()
      setCards(prev => prev.map(c => c.id === cardId
        ? { ...c, status: 'done', triplets: data.triplets, highlight: data.highlight ?? [] }
        : c
      ))
    } catch {
      setCards(prev => prev.map(c => c.id === cardId
        ? { ...c, status: 'error' }
        : c
      ))
    }
  }

  return (
    <div className="app-shell">
      <GraphCanvas groups={GROUPS} hidden={isActive} />

      <aside className="studio-sidebar" aria-label="Experiment setup">
        <div className="brand-lockup">
          <span>Research</span>
          <strong>Studio</strong>
        </div>

        <section className="setup-card">
          <div className="setup-icon" aria-hidden="true">E</div>
          <div>
            <h2>Experiment Setup</h2>
            <p>v2.4.1-alpha</p>
          </div>
        </section>

        <nav className="studio-nav" aria-label="Workflow">
          <div className="studio-nav-item active">
            <span className="nav-icon" aria-hidden="true">P</span>
            Prompt Tech
          </div>
          <div className="studio-nav-item">
            <span className="nav-icon" aria-hidden="true">S</span>
            Source
          </div>
          <div className="studio-nav-item">
            <span className="nav-icon" aria-hidden="true">M</span>
            Model Selection
          </div>
        </nav>

        <div className="sidebar-field">
          <label className="model-label" htmlFor="model-select">Model Selection</label>
          <select
            id="model-select"
            className="model-select"
            value={model}
            onChange={e => setModel(e.target.value)}
          >
            {models.map(m => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
        </div>

      </aside>

      <main className={`page ${submitted ? 'submitted' : ''}`}>
        <header className="topbar">
          <nav className="topbar-tabs" aria-label="Views">
            <button className="topbar-tab active" type="button">Overview</button>
          </nav>
          <div className="topbar-actions">
            <button className="run-button" type="button" disabled={!text.trim()} onClick={handleSend}>
              Run Comparison
            </button>
          </div>
        </header>

        <div className={`container ${submitted ? 'submitted' : ''}`}>
          <section className="hero-copy">
            <div>
              <h1 className="title">Empirical Canvas</h1>
              <p className="subtitle">
                Configure and benchmark information extraction strategies using
                diverse prompting frameworks and retrieval sources.
              </p>
            </div>
            <div className="summary-pills" aria-label="Experiment summary">
              <div className="summary-pill">
                <span>Active Slots</span>
                <strong>{String(cards.length).padStart(2, '0')}</strong>
              </div>
              <div className="summary-pill">
                <span>Limit</span>
                <strong>{cards.length}/3</strong>
              </div>
            </div>
          </section>

          <section className={`input-wrapper ${submitted ? 'submitted' : ''}`}>
            <div className="input-header">
              <div>
                <span className="input-kicker">Input Paragraph</span>
                <h2>Research Text</h2>
              </div>
              <span className="input-status">Ready for benchmark</span>
            </div>
            <div className="textarea-wrapper">
              <textarea
                className="text-input"
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, MAX))}
                placeholder="Ey Türk gençliği! Birinci vazifen; Türk istiklalini, Türk cumhuriyetini, ilelebet muhafaza ve müdafaa etmektir."
                rows={6}
              />
            </div>
            <div className="input-metrics">
              <span className={`char-count ${text.length === MAX ? 'limit' : ''}`}>
                Characters <strong>{text.length}</strong> / {MAX}
              </span>
              <span>Tokens <strong>{Math.ceil(text.trim().length / 4) || 0}</strong></span>
            </div>
          </section>
        </div>

        {submitted && (
          <section className="comparison-section">
            <div className="comparison-header">
              <div>
                <h2>Comparison Slots</h2>
                <span>Live benchmark</span>
              </div>
              <strong>{cards.length}/3</strong>
            </div>
            <div className="results-row">
              {cards.map(card => (
                <ResultCard
                  key={card.id}
                  {...card}
                  onDelete={() => setCards(prev => prev.filter(c => c.id !== card.id))}
                />
              ))}
              {cards.length < 3 && (
                <div className="plus-slot">
                  <PlusGraph
                    key={cards.length}
                    expanded={expanded}
                    onToggle={() => setExpanded(e => !e)}
                    onSend={handleGraphSend}
                  />
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}

export default App

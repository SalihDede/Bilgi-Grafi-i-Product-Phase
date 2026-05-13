import { useState, useEffect, useRef } from 'react'
import './App.css'
import GraphCanvas from './GraphCanvas'
import ResultCard  from './ResultCard'
import TripleComparisonTable from './TripleComparisonTable'
import { downloadJson, parseImportedTriples } from './utils/triplesIO'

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

const KG_OPTIONS = [
  { id: 'kggen', label: 'KG-GEN' },
  { id: 'wicontic', label: 'Wicontic' },
  { id: 'wikipedia', label: 'Wikipedia' },
]

const PROMPT_OPTIONS = [
  { id: 'temel', label: 'Temel Prompt' },
  { id: 'ape', label: 'APE' },
  { id: 'dspy', label: 'DSPy' },
  { id: 'textgrad', label: 'TextGrad' },
]

const EMBEDDING_OPTIONS = [
  { id: 'contriever', label: 'Contriever' },
  { id: 'bge_m3', label: 'BGE-M3' },
  { id: 'turkish_e5_large', label: 'Turkish E5' },
  { id: 'mft_random', label: 'MFT Random' },
]

const ONTOLOGY_LANGUAGE_OPTIONS = [
  { id: 'en', label: 'English Ontology' },
  { id: 'tr', label: 'Turkish Ontology' },
]

function getOptionLabel(options, id) {
  return options.find(option => option.id === id)?.label || id
}

function getCardStats(cards) {
  const completedCards = cards.filter(card => card.status === 'done')
  const entitySet = new Set()
  const relationSet = new Set()
  let tripleCount = 0

  completedCards.forEach(card => {
    const triplets = card.triplets ?? []
    tripleCount += triplets.length
    triplets.forEach(triplet => {
      if (triplet.baş) entitySet.add(triplet.baş)
      if (triplet.uç) entitySet.add(triplet.uç)
      if (triplet.ilişki) relationSet.add(triplet.ilişki)
    })
  })

  return {
    completedCount: completedCards.length,
    tripleCount,
    entityCount: entitySet.size,
    relationCount: relationSet.size,
  }
}

function getTripleKey(triplet) {
  return [
    String(triplet?.baş || '').trim().toLocaleLowerCase('tr-TR'),
    String(triplet?.ilişki || '').trim().toLocaleLowerCase('tr-TR'),
    String(triplet?.uç || '').trim().toLocaleLowerCase('tr-TR'),
  ].join('||')
}

function getReferenceMetrics(cards, referenceCard) {
  if (referenceCard?.status !== 'done') return null

  const referenceKeys = new Set(
    (referenceCard.triplets ?? [])
      .map(getTripleKey)
      .filter(key => key && key !== '||||')
  )
  const slotKeys = cards
    .filter(card => card.status === 'done')
    .flatMap(card => (card.triplets ?? []).map(getTripleKey))
    .filter(key => key && key !== '||||')

  if (referenceKeys.size === 0) {
    return {
      precision: null,
      recall: null,
      matchedCount: 0,
      slotTripleCount: slotKeys.length,
      referenceTripleCount: 0,
    }
  }

  const matchedKeys = new Set(slotKeys.filter(key => referenceKeys.has(key)))
  const matchedSlotCount = slotKeys.filter(key => referenceKeys.has(key)).length

  return {
    precision: slotKeys.length > 0 ? matchedSlotCount / slotKeys.length : null,
    recall: matchedKeys.size / referenceKeys.size,
    matchedCount: matchedKeys.size,
    slotTripleCount: slotKeys.length,
    referenceTripleCount: referenceKeys.size,
  }
}

function formatPercent(value) {
  if (value === null || value === undefined) return '-'
  return `${Math.round(value * 100)}%`
}

function safeFilePart(value) {
  return String(value || 'triples')
    .trim()
    .replace(/\.json$/i, '')
    .replace(/[^a-z0-9-_]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'triples'
}

function App() {
  const [text, setText]           = useState('')
  const [models, setModels]       = useState([])
  const [model, setModel]         = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [cards, setCards]         = useState([])
  const [referenceCard, setReferenceCard] = useState(null)
  const [referenceImportError, setReferenceImportError] = useState('')
  const [isReferenceDragActive, setIsReferenceDragActive] = useState(false)
  const [selectedKg, setSelectedKg] = useState('wikipedia')
  const [selectedPrompt, setSelectedPrompt] = useState('temel')
  const [selectedEmbedding, setSelectedEmbedding] = useState('contriever')
  const [selectedOntologyLanguage, setSelectedOntologyLanguage] = useState('en')
  const referenceInputRef = useRef(null)

  useEffect(() => {
    fetch('/api/models')
      .then(r => r.json())
      .then(data => {
        setModels(data)
        if (data.length > 0) setModel(data[0].id)
      })
  }, [])

  const isActive = text.length > 0
  const summaryStats = getCardStats(cards)
  const referenceMetrics = getReferenceMetrics(cards, referenceCard)
  const availableEmbeddingOptions = selectedOntologyLanguage === 'tr'
    ? EMBEDDING_OPTIONS.filter(option => option.id === 'turkish_e5_large')
    : EMBEDDING_OPTIONS

  function handleSend() {
    if (!text.trim()) return
    setSubmitted(true)
  }

  function handleReferenceFile(file) {
    if (!file) return
    const reader = new FileReader()

    reader.onload = () => {
      try {
        const parsed = parseImportedTriples(reader.result)
        setReferenceCard({
          id: `reference-${Date.now()}`,
          fileName: file.name,
          status: 'done',
          triplets: parsed.triplets,
          highlight: parsed.highlight,
          skipped: parsed.skipped,
          total: parsed.total,
        })
        setReferenceImportError('')
      } catch (error) {
        setReferenceImportError(error.message || 'Referans JSON okunamadı.')
      }
    }

    reader.onerror = () => {
      setReferenceImportError('Dosya okunamadı.')
    }

    reader.readAsText(file)
  }

  function handleReferenceDrop(event) {
    event.preventDefault()
    setIsReferenceDragActive(false)
    handleReferenceFile(event.dataTransfer.files?.[0])
  }

  function handleClearReference() {
    setReferenceCard(null)
    setReferenceImportError('')
    if (referenceInputRef.current) {
      referenceInputRef.current.value = ''
    }
  }

  function handleExportCard(card, slotLabel, type = 'generated') {
    const exportedAt = new Date().toISOString()
    const isReference = type === 'reference'
    const fileStem = isReference
      ? `reference-${safeFilePart(card.fileName)}`
      : `${safeFilePart(slotLabel)}-${safeFilePart(card.kgLabel)}`

    downloadJson({
      schema_version: 1,
      exported_at: exportedAt,
      type,
      metadata: isReference
        ? {
            file_name: card.fileName,
            input_text: text,
            skipped: card.skipped ?? 0,
            total: card.total ?? card.triplets?.length ?? 0,
          }
        : {
            slot: slotLabel,
            model: card.model,
            kg_type: card.kgType ?? null,
            prompt_type: card.promptType ?? null,
            embedding_model: card.embeddingModel ?? null,
            ontology_language: card.ontologyLanguage ?? null,
            input_text: card.text ?? text,
          },
      triplets: card.triplets ?? [],
      highlight: card.highlight ?? [],
    }, `${fileStem}-${exportedAt.slice(0, 10)}.json`)
  }

  function getGeneratedSlotExport(card, slotLabel) {
    return {
      slot: slotLabel,
      metadata: {
        model: card.model,
        kg_type: card.kgType ?? null,
        prompt_type: card.promptType ?? null,
        embedding_model: card.embeddingModel ?? null,
        ontology_language: card.ontologyLanguage ?? null,
      },
      triplets: card.triplets ?? [],
      highlight: card.highlight ?? [],
    }
  }

  function getReferenceExport(card) {
    if (!card) return null

    return {
      metadata: {
        file_name: card.fileName,
        skipped: card.skipped ?? 0,
        total: card.total ?? card.triplets?.length ?? 0,
      },
      triplets: card.triplets ?? [],
      highlight: card.highlight ?? [],
    }
  }

  function handleExportAll() {
    const exportedAt = new Date().toISOString()

    downloadJson({
      schema_version: 1,
      exported_at: exportedAt,
      input_text: text,
      reference: getReferenceExport(referenceCard),
      slots: cards
        .filter(card => card.status === 'done')
        .map(card => getGeneratedSlotExport(
          card,
          `Slot ${String.fromCharCode(65 + cards.findIndex(item => item.id === card.id))}`
        )),
    }, `comparison-bundle-${exportedAt.slice(0, 10)}.json`)
  }

  function handleOntologyLanguageChange(language) {
    setSelectedOntologyLanguage(language)
    if (language === 'tr') {
      setSelectedEmbedding('turkish_e5_large')
    } else if (selectedEmbedding === 'turkish_e5_large') {
      setSelectedEmbedding('contriever')
    }
  }

  function handleAddSlot() {
    const embedding = selectedKg === 'wicontic'
      ? selectedOntologyLanguage === 'tr' ? 'turkish_e5_large' : selectedEmbedding
      : null

    handleGraphSend({
      kg: selectedKg,
      kgLabel: getOptionLabel(KG_OPTIONS, selectedKg),
      prompt: selectedPrompt,
      promptLabel: getOptionLabel(PROMPT_OPTIONS, selectedPrompt),
      embedding,
      embeddingLabel: selectedKg === 'wicontic'
        ? getOptionLabel(EMBEDDING_OPTIONS, embedding)
        : null,
      ontologyLanguage: selectedKg === 'wicontic' ? selectedOntologyLanguage : null,
      ontologyLabel: selectedKg === 'wicontic'
        ? getOptionLabel(ONTOLOGY_LANGUAGE_OPTIONS, selectedOntologyLanguage)
        : null,
    })
  }

  async function handleGraphSend(sel) {
    if (cards.length >= 3) return
    const cardId = Date.now()

    setCards(prev => [...prev, {
      id:             cardId,
      model,
      text,
      kgType:         sel.kg,
      kgLabel:        sel.kgLabel,
      promptType:     sel.prompt,
      promptLabel:    sel.promptLabel,
      embeddingModel: sel.embedding || null,
      embeddingLabel: sel.embeddingLabel || null,
      ontologyLanguage: sel.ontologyLanguage || null,
      ontologyLabel:  sel.ontologyLabel || null,
      status:         'loading',
      triplets:       [],
      highlight:      [],
      errorMessage:   '',
    }])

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
          ontology_language: sel.ontologyLanguage || 'en',
        }),
      })
      if (!res.ok) {
        let message = res.statusText
        try {
          const err = await res.json()
          message = err.detail || message
        } catch {
          // Keep the HTTP status text when the backend does not return JSON.
        }
        throw new Error(message)
      }
      const data = await res.json()
      setCards(prev => prev.map(c => c.id === cardId
        ? { ...c, status: 'done', triplets: data.triplets, highlight: data.highlight ?? [], errorMessage: '' }
        : c
      ))
    } catch (error) {
      setCards(prev => prev.map(c => c.id === cardId
        ? { ...c, status: 'error', errorMessage: error.message || 'LLM isteği başarısız.' }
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

        <section className="reference-import" aria-labelledby="reference-import-title">
          <div className="reference-import-header">
            <div>
              <span className="reference-import-kicker">Reference Triples</span>
              <h2 id="reference-import-title">Ground Truth</h2>
            </div>
            {referenceCard && (
              <button
                className="reference-clear-button"
                type="button"
                onClick={handleClearReference}
                aria-label="Referansı temizle"
              >
                ×
              </button>
            )}
          </div>

          <input
            ref={referenceInputRef}
            className="reference-file-input"
            type="file"
            accept=".json,application/json"
            onClick={event => {
              event.currentTarget.value = ''
            }}
            onChange={event => handleReferenceFile(event.target.files?.[0])}
          />

          {referenceCard ? (
            <div className="reference-loaded">
              <span className="reference-file-name">{referenceCard.fileName}</span>
              <strong>{referenceCard.triplets.length} triple</strong>
              {referenceCard.skipped > 0 && (
                <small>{referenceCard.skipped} satır atlandı</small>
              )}
            </div>
          ) : (
            <div
              className={`reference-dropzone ${isReferenceDragActive ? 'drag-active' : ''}`}
              onDragEnter={event => {
                event.preventDefault()
                setIsReferenceDragActive(true)
              }}
              onDragOver={event => event.preventDefault()}
              onDragLeave={() => setIsReferenceDragActive(false)}
              onDrop={handleReferenceDrop}
            >
              <button
                className="reference-import-button"
                type="button"
                onClick={() => referenceInputRef.current?.click()}
              >
                Import JSON
              </button>
              <span>Drop JSON file here</span>
            </div>
          )}

          {referenceImportError && (
            <p className="reference-import-error">{referenceImportError}</p>
          )}
        </section>

        <div className="studio-controls">
          <section className="control-group" aria-labelledby="prompt-tech-title">
            <div className="control-title" id="prompt-tech-title">
              <span className="nav-icon" aria-hidden="true">P</span>
              Prompt Tech
            </div>
            <div className="segmented-options">
              {PROMPT_OPTIONS.map(option => (
                <button
                  key={option.id}
                  className={`segmented-option ${selectedPrompt === option.id ? 'active' : ''}`}
                  type="button"
                  onClick={() => setSelectedPrompt(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </section>

          <section className="control-group" aria-labelledby="source-title">
            <div className="control-title" id="source-title">
              <span className="nav-icon" aria-hidden="true">S</span>
              Source
            </div>
            <div className="segmented-options">
              {KG_OPTIONS.map(option => (
                <button
                  key={option.id}
                  className={`segmented-option ${selectedKg === option.id ? 'active' : ''}`}
                  type="button"
                  onClick={() => setSelectedKg(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </section>

          {selectedKg === 'wicontic' && (
            <>
              <section className="control-group" aria-labelledby="ontology-language-title">
                <div className="control-title" id="ontology-language-title">
                  <span className="nav-icon" aria-hidden="true">O</span>
                  Ontology
                </div>
                <div className="segmented-options">
                  {ONTOLOGY_LANGUAGE_OPTIONS.map(option => (
                    <button
                      key={option.id}
                      className={`segmented-option ${selectedOntologyLanguage === option.id ? 'active' : ''}`}
                      type="button"
                      onClick={() => handleOntologyLanguageChange(option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </section>

              <section className="control-group" aria-labelledby="embedding-title">
                <div className="control-title" id="embedding-title">
                  <span className="nav-icon" aria-hidden="true">M</span>
                  Embedding Model
                </div>
                <select
                  className="model-select"
                  value={selectedOntologyLanguage === 'tr' ? 'turkish_e5_large' : selectedEmbedding}
                  onChange={e => setSelectedEmbedding(e.target.value)}
                  disabled={selectedOntologyLanguage === 'tr'}
                >
                  {availableEmbeddingOptions.map(option => (
                    <option key={option.id} value={option.id}>{option.label}</option>
                  ))}
                </select>
              </section>
            </>
          )}
        </div>

        <nav className="studio-nav" aria-label="Selected workflow">
          <div className="studio-nav-item">
            <span className="nav-icon" aria-hidden="true">P</span>
            {getOptionLabel(PROMPT_OPTIONS, selectedPrompt)}
          </div>
          <div className="studio-nav-item">
            <span className="nav-icon" aria-hidden="true">S</span>
            {getOptionLabel(KG_OPTIONS, selectedKg)}
          </div>
          <div className={`studio-nav-item ${selectedKg === 'wicontic' ? '' : 'muted'}`}>
            <span className="nav-icon" aria-hidden="true">M</span>
            {selectedKg === 'wicontic'
              ? `${getOptionLabel(ONTOLOGY_LANGUAGE_OPTIONS, selectedOntologyLanguage)} / ${getOptionLabel(EMBEDDING_OPTIONS, selectedOntologyLanguage === 'tr' ? 'turkish_e5_large' : selectedEmbedding)}`
              : 'Embedding not required'}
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
            <section className={`performance-summary ${referenceMetrics ? 'performance-summary--with-reference' : ''}`} aria-label="Performance summary">
              <div className="summary-metric">
                <span>Total Configs</span>
                <strong>{cards.length}</strong>
              </div>
              <div className="summary-metric">
                <span>Completed</span>
                <strong>{summaryStats.completedCount}</strong>
              </div>
              <div className="summary-metric">
                <span>Triples</span>
                <strong>{summaryStats.tripleCount}</strong>
              </div>
              <div className="summary-metric">
                <span>Entities</span>
                <strong>{summaryStats.entityCount}</strong>
              </div>
              <div className="summary-metric">
                <span>Relations</span>
                <strong>{summaryStats.relationCount}</strong>
              </div>
              {referenceMetrics && (
                <>
                  <div className="summary-metric summary-metric--reference">
                    <span>Precision</span>
                    <strong>{formatPercent(referenceMetrics.precision)}</strong>
                  </div>
                  <div className="summary-metric summary-metric--reference">
                    <span>Recall</span>
                    <strong>{formatPercent(referenceMetrics.recall)}</strong>
                  </div>
                </>
              )}
            </section>

            <div className="comparison-header">
              <div>
                <h2>Comparison Slots</h2>
                <span>Live benchmark</span>
              </div>
              <div className="comparison-actions">
                <strong>{cards.length}/3</strong>
                <button
                  className="secondary-action-button"
                  type="button"
                  disabled={cards.filter(card => card.status === 'done').length === 0 && !referenceCard}
                  onClick={handleExportAll}
                >
                  Export All
                </button>
                <button
                  className="add-slot-button"
                  type="button"
                  disabled={cards.length >= 3}
                  onClick={handleAddSlot}
                >
                  Add Slot
                </button>
              </div>
            </div>
            <div className="results-row">
              {referenceCard && (
                <ResultCard
                  variant="reference"
                  slotLabel="Reference"
                  text={text}
                  {...referenceCard}
                  onDelete={handleClearReference}
                  onExport={() => handleExportCard(referenceCard, 'Reference', 'reference')}
                />
              )}
              {cards.map(card => (
                <ResultCard
                  key={card.id}
                  slotLabel={`Slot ${String.fromCharCode(65 + cards.findIndex(item => item.id === card.id))}`}
                  {...card}
                  promptType={card.promptType}
                  onDelete={() => setCards(prev => prev.filter(c => c.id !== card.id))}
                  onExport={() => handleExportCard(
                    card,
                    `Slot ${String.fromCharCode(65 + cards.findIndex(item => item.id === card.id))}`,
                    'generated'
                  )}
                />
              ))}
              {cards.length < 3 && (
                <div className="plus-slot">
                  <button className="plus-slot-button" type="button" onClick={handleAddSlot}>
                    <span>+</span>
                    Add configured slot
                  </button>
                </div>
              )}
            </div>

            <TripleComparisonTable cards={cards} referenceCard={referenceCard} />
          </section>
        )}
      </main>
    </div>
  )
}

export default App

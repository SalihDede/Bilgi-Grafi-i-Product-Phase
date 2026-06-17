import { useState, useEffect, useMemo, useRef } from 'react'
import './App.css'
import GraphCanvas from './GraphCanvas'
import ResultCard  from './ResultCard'
import TripleComparisonTable from './TripleComparisonTable'
import { downloadJson, parseImportedTriples } from './utils/triplesIO'
import {
  LANGUAGE_OPTIONS,
  getInitialLanguage,
  getOptionLabel,
  getSlotLabel,
  getUiText,
  saveLanguage,
} from './i18n'

const GROUPS = [
  {
    id: 'veri',
    cx: 0.1, cy: 0.28,
    nodes: [
      { id: 'wikipedia',      labelKey: 'wikipedia',      type: 'step' },
      { id: 'wikidata',       labelKey: 'wikidata',       type: 'step' },
      { id: 'academic',       labelKey: 'academic',       type: 'step' },
      { id: 'dataCollection', labelKey: 'dataCollection', type: 'step' },
    ],
    links: [
      { source: 'wikipedia', target: 'dataCollection' },
      { source: 'wikidata',  target: 'dataCollection' },
      { source: 'academic',  target: 'dataCollection' },
    ],
  },
  {
    id: 'llm',
    cx: 0.9, cy: 0.22,
    nodes: [
      { id: 'llm',              labelKey: 'llm',              type: 'step' },
      { id: 'tripleExtraction', labelKey: 'tripleExtraction', type: 'step' },
      { id: 'apeDspy',          labelKey: 'apeDspy',          type: 'step' },
    ],
    links: [
      { source: 'apeDspy', target: 'llm' },
      { source: 'llm',     target: 'tripleExtraction' },
    ],
  },
  {
    id: 'dogrulama',
    cx: 0.1, cy: 0.75,
    nodes: [
      { id: 'wikontic',             labelKey: 'wikontic',             type: 'step' },
      { id: 'ontologyValidation',   labelKey: 'ontologyValidation',   type: 'step' },
      { id: 'costOptimization',     labelKey: 'costOptimization',     type: 'step' },
    ],
    links: [
      { source: 'wikontic',           target: 'ontologyValidation' },
      { source: 'ontologyValidation', target: 'costOptimization' },
    ],
  },
  {
    id: 'sonuc',
    cx: 0.9, cy: 0.78,
    nodes: [
      { id: 'entityDeduplication', labelKey: 'entityDeduplication', type: 'step' },
      { id: 'knowledgeGraph',      labelKey: 'knowledgeGraph',      type: 'person' },
      { id: 'triples22m',          labelKey: 'triples22m',          type: 'person' },
    ],
    links: [
      { source: 'entityDeduplication', target: 'knowledgeGraph' },
      { source: 'knowledgeGraph',      target: 'triples22m' },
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
  { id: 'temel', labelKey: 'basicPrompt' },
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
  { id: 'en', labelKey: 'englishOntology' },
  { id: 'tr', labelKey: 'turkishOntology' },
]

function getLocalizedGroups(t) {
  return GROUPS.map(group => ({
    ...group,
    nodes: group.nodes.map(node => ({
      ...node,
      label: t.graphGroups[node.labelKey] || node.id,
    })),
  }))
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
  const [language, setLanguage] = useState(getInitialLanguage)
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
  const t = getUiText(language)
  const graphGroups = useMemo(() => getLocalizedGroups(t), [t])

  useEffect(() => {
    fetch('/api/models')
      .then(r => r.json())
      .then(data => {
        setModels(data)
        if (data.length > 0) setModel(data[0].id)
      })
  }, [])

  useEffect(() => {
    saveLanguage(language)
    document.documentElement.lang = language
  }, [language])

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
        const parsed = parseImportedTriples(reader.result, t.importErrors)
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
        setReferenceImportError(error.message || t.app.referenceReadError)
      }
    }

    reader.onerror = () => {
      setReferenceImportError(t.app.fileReadError)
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
      : `${safeFilePart(slotLabel)}-${safeFilePart(getOptionLabel(KG_OPTIONS, card.kgType, t))}`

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
          getSlotLabel(cards.findIndex(item => item.id === card.id), t)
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
      prompt: selectedPrompt,
      embedding,
      ontologyLanguage: selectedKg === 'wicontic' ? selectedOntologyLanguage : null,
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
      promptType:     sel.prompt,
      embeddingModel: sel.embedding || null,
      ontologyLanguage: sel.ontologyLanguage || null,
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
        ? { ...c, status: 'error', errorMessage: error.message || t.app.llmRequestFailed }
        : c
      ))
    }
  }

  return (
    <div className="app-shell">
      <GraphCanvas groups={graphGroups} hidden={isActive} />

      <aside className="studio-sidebar" aria-label={t.app.sidebarAria}>
        <div className="brand-lockup">
          <span>{t.app.brandResearch}</span>
          <strong>{t.app.brandStudio}</strong>
        </div>

        <section className="setup-card">
          <div className="setup-icon" aria-hidden="true">E</div>
          <div>
            <h2>{t.app.experimentSetup}</h2>
            <p>{t.app.version}</p>
          </div>
        </section>

        <section className="reference-import" aria-labelledby="reference-import-title">
          <div className="reference-import-header">
            <div>
              <span className="reference-import-kicker">{t.app.referenceTriples}</span>
              <h2 id="reference-import-title">{t.app.groundTruth}</h2>
            </div>
            {referenceCard && (
              <button
                className="reference-clear-button"
                type="button"
                onClick={handleClearReference}
                aria-label={t.app.clearReferenceAria}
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
              <strong>{referenceCard.triplets.length} {t.app.tripleUnit}</strong>
              {referenceCard.skipped > 0 && (
                <small>{referenceCard.skipped} {t.app.skippedRows}</small>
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
                {t.app.importJson}
              </button>
              <span>{t.app.dropJson}</span>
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
              {t.app.promptTech}
            </div>
            <div className="segmented-options">
              {PROMPT_OPTIONS.map(option => (
                <button
                  key={option.id}
                  className={`segmented-option ${selectedPrompt === option.id ? 'active' : ''}`}
                  type="button"
                  onClick={() => setSelectedPrompt(option.id)}
                >
                  {getOptionLabel(PROMPT_OPTIONS, option.id, t)}
                </button>
              ))}
            </div>
          </section>

          <section className="control-group" aria-labelledby="source-title">
            <div className="control-title" id="source-title">
              <span className="nav-icon" aria-hidden="true">S</span>
              {t.app.source}
            </div>
            <div className="segmented-options">
              {KG_OPTIONS.map(option => (
                <button
                  key={option.id}
                  className={`segmented-option ${selectedKg === option.id ? 'active' : ''}`}
                  type="button"
                  onClick={() => setSelectedKg(option.id)}
                >
                  {getOptionLabel(KG_OPTIONS, option.id, t)}
                </button>
              ))}
            </div>
          </section>

          {selectedKg === 'wicontic' && (
            <>
              <section className="control-group" aria-labelledby="ontology-language-title">
                <div className="control-title" id="ontology-language-title">
                  <span className="nav-icon" aria-hidden="true">O</span>
                  {t.app.ontology}
                </div>
                <div className="segmented-options">
                  {ONTOLOGY_LANGUAGE_OPTIONS.map(option => (
                    <button
                      key={option.id}
                      className={`segmented-option ${selectedOntologyLanguage === option.id ? 'active' : ''}`}
                      type="button"
                      onClick={() => handleOntologyLanguageChange(option.id)}
                    >
                      {getOptionLabel(ONTOLOGY_LANGUAGE_OPTIONS, option.id, t)}
                    </button>
                  ))}
                </div>
              </section>

              <section className="control-group" aria-labelledby="embedding-title">
                <div className="control-title" id="embedding-title">
                  <span className="nav-icon" aria-hidden="true">M</span>
                  {t.app.embeddingModel}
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

        <nav className="studio-nav" aria-label={t.app.selectedWorkflowAria}>
          <div className="studio-nav-item">
            <span className="nav-icon" aria-hidden="true">P</span>
            {getOptionLabel(PROMPT_OPTIONS, selectedPrompt, t)}
          </div>
          <div className="studio-nav-item">
            <span className="nav-icon" aria-hidden="true">S</span>
            {getOptionLabel(KG_OPTIONS, selectedKg, t)}
          </div>
          <div className={`studio-nav-item ${selectedKg === 'wicontic' ? '' : 'muted'}`}>
            <span className="nav-icon" aria-hidden="true">M</span>
            {selectedKg === 'wicontic'
              ? `${getOptionLabel(ONTOLOGY_LANGUAGE_OPTIONS, selectedOntologyLanguage, t)} / ${getOptionLabel(EMBEDDING_OPTIONS, selectedOntologyLanguage === 'tr' ? 'turkish_e5_large' : selectedEmbedding, t)}`
              : t.app.embeddingNotRequired}
          </div>
        </nav>

        <div className="sidebar-field">
          <label className="model-label" htmlFor="model-select">{t.app.modelSelection}</label>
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
          <nav className="topbar-tabs" aria-label={t.app.viewsAria}>
            <button className="topbar-tab active" type="button">{t.app.overview}</button>
          </nav>
          <div className="topbar-actions">
            <div className="language-toggle" role="group" aria-label={t.language.ariaLabel}>
              {LANGUAGE_OPTIONS.map(option => (
                <button
                  key={option.id}
                  className={`language-toggle-button ${language === option.id ? 'active' : ''}`}
                  type="button"
                  aria-pressed={language === option.id}
                  aria-label={`${t.language.selectLanguage}: ${t.language[option.id]}`}
                  onClick={() => setLanguage(option.id)}
                >
                  <span>{option.shortLabel}</span>
                  <strong>{t.language[option.id]}</strong>
                </button>
              ))}
            </div>
            <button className="run-button" type="button" disabled={!text.trim()} onClick={handleSend}>
              {t.app.runComparison}
            </button>
          </div>
        </header>

        <div className={`container ${submitted ? 'submitted' : ''}`}>
          <section className="hero-copy">
            <div>
              <h1 className="title">{t.app.title}</h1>
              <p className="subtitle">{t.app.subtitle}</p>
            </div>
            <div className="summary-pills" aria-label={t.app.summaryAria}>
              <div className="summary-pill">
                <span>{t.app.activeSlots}</span>
                <strong>{String(cards.length).padStart(2, '0')}</strong>
              </div>
              <div className="summary-pill">
                <span>{t.app.limit}</span>
                <strong>{cards.length}/3</strong>
              </div>
            </div>
          </section>

          <section className={`input-wrapper ${submitted ? 'submitted' : ''}`}>
            <div className="input-header">
              <div>
                <span className="input-kicker">{t.app.inputParagraph}</span>
                <h2>{t.app.researchText}</h2>
              </div>
              <span className="input-status">{t.app.readyForBenchmark}</span>
            </div>
            <div className="textarea-wrapper">
              <textarea
                className="text-input"
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, MAX))}
                placeholder={t.app.textPlaceholder}
                rows={6}
              />
            </div>
            <div className="input-metrics">
              <span className={`char-count ${text.length === MAX ? 'limit' : ''}`}>
                {t.app.characters} <strong>{text.length}</strong> / {MAX}
              </span>
              <span>{t.app.tokens} <strong>{Math.ceil(text.trim().length / 4) || 0}</strong></span>
            </div>
          </section>
        </div>

        {submitted && (
          <section className="comparison-section">
            <section className={`performance-summary ${referenceMetrics ? 'performance-summary--with-reference' : ''}`} aria-label={t.app.performanceSummaryAria}>
              <div className="summary-metric">
                <span>{t.app.totalConfigs}</span>
                <strong>{cards.length}</strong>
              </div>
              <div className="summary-metric">
                <span>{t.app.completed}</span>
                <strong>{summaryStats.completedCount}</strong>
              </div>
              <div className="summary-metric">
                <span>{t.app.triples}</span>
                <strong>{summaryStats.tripleCount}</strong>
              </div>
              <div className="summary-metric">
                <span>{t.app.entities}</span>
                <strong>{summaryStats.entityCount}</strong>
              </div>
              <div className="summary-metric">
                <span>{t.app.relations}</span>
                <strong>{summaryStats.relationCount}</strong>
              </div>
              {referenceMetrics && (
                <>
                  <div className="summary-metric summary-metric--reference">
                    <span>{t.app.precision}</span>
                    <strong>{formatPercent(referenceMetrics.precision)}</strong>
                  </div>
                  <div className="summary-metric summary-metric--reference">
                    <span>{t.app.recall}</span>
                    <strong>{formatPercent(referenceMetrics.recall)}</strong>
                  </div>
                </>
              )}
            </section>

            <div className="comparison-header">
              <div>
                <h2>{t.app.comparisonSlots}</h2>
                <span>{t.app.liveBenchmark}</span>
              </div>
              <div className="comparison-actions">
                <strong>{cards.length}/3</strong>
                <button
                  className="secondary-action-button"
                  type="button"
                  disabled={cards.filter(card => card.status === 'done').length === 0 && !referenceCard}
                  onClick={handleExportAll}
                >
                  {t.app.exportAll}
                </button>
                <button
                  className="add-slot-button"
                  type="button"
                  disabled={cards.length >= 3}
                  onClick={handleAddSlot}
                >
                  {t.app.addSlot}
                </button>
              </div>
            </div>
            <div className="results-row">
              {referenceCard && (
                <ResultCard
                  variant="reference"
                  slotLabel={t.app.referenceSlot}
                  text={text}
                  {...referenceCard}
                  onDelete={handleClearReference}
                  onExport={() => handleExportCard(referenceCard, t.app.referenceSlot, 'reference')}
                  t={t}
                />
              )}
              {cards.map(card => (
                <ResultCard
                  key={card.id}
                  slotLabel={getSlotLabel(cards.findIndex(item => item.id === card.id), t)}
                  {...card}
                  kgLabel={getOptionLabel(KG_OPTIONS, card.kgType, t)}
                  promptLabel={getOptionLabel(PROMPT_OPTIONS, card.promptType, t)}
                  embeddingLabel={card.embeddingModel ? getOptionLabel(EMBEDDING_OPTIONS, card.embeddingModel, t) : null}
                  ontologyLabel={card.ontologyLanguage ? getOptionLabel(ONTOLOGY_LANGUAGE_OPTIONS, card.ontologyLanguage, t) : null}
                  promptType={card.promptType}
                  onDelete={() => setCards(prev => prev.filter(c => c.id !== card.id))}
                  onExport={() => handleExportCard(
                    card,
                    getSlotLabel(cards.findIndex(item => item.id === card.id), t),
                    'generated'
                  )}
                  t={t}
                />
              ))}
              {cards.length < 3 && (
                <div className="plus-slot">
                  <button className="plus-slot-button" type="button" onClick={handleAddSlot}>
                    <span>+</span>
                    {t.app.addConfiguredSlot}
                  </button>
                </div>
              )}
            </div>

            <TripleComparisonTable cards={cards} referenceCard={referenceCard} t={t} />
          </section>
        )}
      </main>
    </div>
  )
}

export default App

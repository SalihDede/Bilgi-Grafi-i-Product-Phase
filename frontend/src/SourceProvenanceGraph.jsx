import { useMemo, useRef, useState } from 'react'
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
} from 'd3-force'
import { getUiText } from './i18n'

const VIEWBOX = { width: 1180, height: 680, padding: 104 }
const PERSISTENT_NODE_LABEL_DEGREE = 3
const DEFAULT_VIEWPORT = { x: 0, y: 0, scale: 1 }
const MIN_ZOOM = 0.72
const MAX_ZOOM = 2.4
const SINGLE_SOURCE_COLORS = ['var(--secondary)', 'var(--blue)', '#8a6500']
const SHARED_SOURCE_COLORS = ['#6b4bd6', '#0f7f8f', '#9b4a8a', '#547025', '#9a4f12']

function normalizeValue(value) {
  return String(value || '').trim()
}

function getTripleKey(triplet) {
  return [
    normalizeValue(triplet.baş).toLocaleLowerCase('tr-TR'),
    normalizeValue(triplet.ilişki).toLocaleLowerCase('tr-TR'),
    normalizeValue(triplet.uç).toLocaleLowerCase('tr-TR'),
  ].join('||')
}

function getNodeId(value) {
  return normalizeValue(value).toLocaleLowerCase('tr-TR')
}

function shorten(value, max = 28) {
  const text = normalizeValue(value)
  if (text.length <= max) return text
  return `${text.slice(0, max - 1)}…`
}

function getSourceDetail(source, copy) {
  return [
    `${source.graphLabel} / ${source.slotLabel}`,
    `${copy.kgSource}: ${source.kgLabel || '-'}`,
    `${copy.prompt}: ${source.promptLabel || '-'}`,
    `${copy.embedding}: ${source.embeddingLabel || copy.notApplicable}`,
    `${copy.ontology}: ${source.ontologyLabel || copy.notApplicable}`,
    `${copy.model}: ${source.model || '-'}`,
  ].join('\n')
}

function getComboLabel(sourceIds, sourceMap, copy, compact = false) {
  const letters = sourceIds
    .map(id => sourceMap.get(id)?.sourceLetter)
    .filter(Boolean)
    .join('+')

  if (!letters) return copy.source
  if (sourceIds.length === 1) return `${copy.source} ${letters}`
  return compact ? `${copy.source} ${letters}` : `${copy.source} ${letters} ${copy.sharedSuffix}`
}

function getEdgeDescription(edge) {
  return `${edge.subject} -> ${edge.object}`
}

function buildGraphModel(cards, copy) {
  const completedCards = cards.filter(card => card.status === 'done')
  const sources = completedCards.map((card, index) => ({
    id: String(card.id),
    slotLabel: card.slotLabel,
    sourceLetter: card.sourceLetter,
    graphLabel: `${copy.source} ${card.sourceLetter}`,
    kgLabel: card.kgLabel,
    promptLabel: card.promptLabel,
    embeddingLabel: card.embeddingLabel,
    ontologyLabel: card.ontologyLabel,
    model: card.model,
    tripleCount: card.triplets?.length ?? 0,
    color: SINGLE_SOURCE_COLORS[index % SINGLE_SOURCE_COLORS.length],
  }))
  const sourceMap = new Map(sources.map(source => [source.id, source]))
  const nodeMap = new Map()
  const edgeMap = new Map()

  function ensureNode(label) {
    const id = getNodeId(label)
    if (!id) return null
    if (!nodeMap.has(id)) {
      nodeMap.set(id, {
        id,
        label: normalizeValue(label),
        degree: 0,
      })
    }
    return nodeMap.get(id)
  }

  completedCards.forEach(card => {
    const sourceId = String(card.id)
    const seenInSource = new Set()

    ;(card.triplets ?? []).forEach(triplet => {
      const subject = normalizeValue(triplet.baş)
      const relation = normalizeValue(triplet.ilişki)
      const object = normalizeValue(triplet.uç)
      if (!subject || !object) return

      const key = getTripleKey(triplet)
      if (!key || key === '||||') return

      const sourceTripleKey = `${sourceId}:${key}`
      if (seenInSource.has(sourceTripleKey)) return
      seenInSource.add(sourceTripleKey)

      const subjectNode = ensureNode(subject)
      const objectNode = ensureNode(object)
      if (!subjectNode || !objectNode) return

      subjectNode.degree += 1
      objectNode.degree += 1

      if (!edgeMap.has(key)) {
        edgeMap.set(key, {
          id: key,
          subject,
          relation,
          object,
          subjectId: subjectNode.id,
          objectId: objectNode.id,
          subjectType: normalizeValue(triplet.baş_tipi),
          objectType: normalizeValue(triplet.uç_tipi),
          sources: [],
          sourceIds: new Set(),
        })
      }

      const edge = edgeMap.get(key)
      if (!edge.sourceIds.has(sourceId)) {
        edge.sourceIds.add(sourceId)
        edge.sources.push(sourceMap.get(sourceId))
      }
    })
  })

  const comboMap = new Map()
  const sourceOrder = new Map(sources.map((source, index) => [source.id, index]))
  const edges = [...edgeMap.values()].map(edge => {
    const sourceIds = [...edge.sourceIds].sort((a, b) => sourceOrder.get(a) - sourceOrder.get(b))
    const comboKey = sourceIds.join('+')

    if (!comboMap.has(comboKey)) {
      const sourceCount = sourceIds.length
      const sharedIndex = comboMap.size - sources.length
      comboMap.set(comboKey, {
        id: comboKey || 'unknown',
        sourceIds,
        sources: sourceIds.map(id => sourceMap.get(id)).filter(Boolean),
        label: getComboLabel(sourceIds, sourceMap, copy, false),
        compactLabel: getComboLabel(sourceIds, sourceMap, copy, true),
        count: 0,
        color: sourceCount === 1
          ? (sourceMap.get(sourceIds[0])?.color ?? SINGLE_SOURCE_COLORS[0])
          : SHARED_SOURCE_COLORS[Math.max(0, sharedIndex) % SHARED_SOURCE_COLORS.length],
      })
    }

    const combo = comboMap.get(comboKey)
    combo.count += 1
    return {
      ...edge,
      sourceIds,
      comboId: combo.id,
    }
  })

  const combos = [...comboMap.values()]
    .sort((a, b) => {
      if (a.sourceIds.length !== b.sourceIds.length) return a.sourceIds.length - b.sourceIds.length
      return a.label.localeCompare(b.label, 'tr')
    })
    .map((combo, index) => ({
      ...combo,
      markerId: `source-graph-arrow-${index}`,
      tooltip: [
        combo.label,
        '',
        ...combo.sources.map(source => getSourceDetail(source, copy)),
      ].join('\n'),
    }))

  const comboById = new Map(combos.map(combo => [combo.id, combo]))
  const edgesWithCombos = edges.map(edge => ({
    ...edge,
    combo: comboById.get(edge.comboId),
  }))

  return {
    sources,
    nodes: [...nodeMap.values()],
    edges: edgesWithCombos,
    combos,
  }
}

function layoutGraph(nodes, edges) {
  const simNodes = nodes.map((node, index) => {
    const angle = (index / Math.max(nodes.length, 1)) * Math.PI * 2
    const radius = 120 + Math.min(nodes.length, 12) * 9
    return {
      ...node,
      radius: Math.max(12, Math.min(24, 10 + node.degree * 2)),
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
    }
  })

  if (simNodes.length <= 1) {
    return simNodes.map(node => ({
      ...node,
      x: VIEWBOX.width / 2,
      y: VIEWBOX.height / 2,
    }))
  }

  const links = edges.map(edge => ({
    source: edge.subjectId,
    target: edge.objectId,
  }))

  const simulation = forceSimulation(simNodes)
    .force('link', forceLink(links).id(node => node.id).distance(190).strength(0.62))
    .force('charge', forceManyBody().strength(-660))
    .force('center', forceCenter(0, 0))
    .force('collide', forceCollide().radius(node => node.radius + 52).strength(0.92))
    .stop()

  for (let i = 0; i < 320; i += 1) {
    simulation.tick()
  }
  simulation.stop()

  const xs = simNodes.map(node => node.x)
  const ys = simNodes.map(node => node.y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const graphWidth = Math.max(1, maxX - minX)
  const graphHeight = Math.max(1, maxY - minY)
  const scale = Math.min(
    (VIEWBOX.width - VIEWBOX.padding * 2) / graphWidth,
    (VIEWBOX.height - VIEWBOX.padding * 2) / graphHeight,
    1.4
  )

  return simNodes.map(node => ({
    ...node,
    x: VIEWBOX.padding + ((node.x - minX) * scale) + ((VIEWBOX.width - VIEWBOX.padding * 2 - graphWidth * scale) / 2),
    y: VIEWBOX.padding + ((node.y - minY) * scale) + ((VIEWBOX.height - VIEWBOX.padding * 2 - graphHeight * scale) / 2),
  }))
}

function getEdgeLayouts(edges, nodeMap) {
  const pairGroups = new Map()

  edges.forEach(edge => {
    const pairKey = `${edge.subjectId}->${edge.objectId}`
    if (!pairGroups.has(pairKey)) pairGroups.set(pairKey, [])
    pairGroups.get(pairKey).push(edge)
  })

  const edgeOffsets = new Map()
  pairGroups.forEach(group => {
    group.forEach((edge, index) => {
      edgeOffsets.set(edge.id, index - ((group.length - 1) / 2))
    })
  })

  return edges.map(edge => {
    const source = nodeMap.get(edge.subjectId)
    const target = nodeMap.get(edge.objectId)
    if (!source || !target) return null

    const dx = target.x - source.x
    const dy = target.y - source.y
    const length = Math.max(Math.hypot(dx, dy), 1)
    const unitX = dx / length
    const unitY = dy / length
    const normalX = -unitY
    const normalY = unitX
    const curve = (edgeOffsets.get(edge.id) || 0) * 38
    const startX = source.x + unitX * (source.radius + 8)
    const startY = source.y + unitY * (source.radius + 8)
    const endX = target.x - unitX * (target.radius + 14)
    const endY = target.y - unitY * (target.radius + 14)
    const labelX = (startX + endX) / 2 + normalX * curve
    const labelY = (startY + endY) / 2 + normalY * curve

    return {
      ...edge,
      path: `M ${startX.toFixed(2)} ${startY.toFixed(2)} Q ${labelX.toFixed(2)} ${labelY.toFixed(2)} ${endX.toFixed(2)} ${endY.toFixed(2)}`,
      labelX,
      labelY,
    }
  }).filter(Boolean)
}

function getActiveGraphState(activeTarget, graph, laidOutEdges) {
  const activeEdgeIds = new Set()
  const activeNodeIds = new Set()
  const connectedNodeIds = new Set()
  const activeSourceIds = new Set()
  const activeComboIds = new Set()

  if (!activeTarget) {
    return {
      activeEdgeIds,
      activeNodeIds,
      connectedNodeIds,
      activeSourceIds,
      activeComboIds,
    }
  }

  if (activeTarget.type === 'edge') {
    const edge = laidOutEdges.find(item => item.id === activeTarget.id)
    if (edge) {
      activeEdgeIds.add(edge.id)
      activeNodeIds.add(edge.subjectId)
      activeNodeIds.add(edge.objectId)
      edge.sourceIds.forEach(id => activeSourceIds.add(id))
      activeComboIds.add(edge.comboId)
    }
  }

  if (activeTarget.type === 'node') {
    activeNodeIds.add(activeTarget.id)
    laidOutEdges
      .filter(edge => edge.subjectId === activeTarget.id || edge.objectId === activeTarget.id)
      .forEach(edge => {
        activeEdgeIds.add(edge.id)
        connectedNodeIds.add(edge.subjectId)
        connectedNodeIds.add(edge.objectId)
        edge.sourceIds.forEach(id => activeSourceIds.add(id))
        activeComboIds.add(edge.comboId)
      })
  }

  if (activeTarget.type === 'source') {
    activeSourceIds.add(activeTarget.id)
    laidOutEdges
      .filter(edge => edge.sourceIds.includes(activeTarget.id))
      .forEach(edge => {
        activeEdgeIds.add(edge.id)
        connectedNodeIds.add(edge.subjectId)
        connectedNodeIds.add(edge.objectId)
        activeComboIds.add(edge.comboId)
      })
  }

  if (activeTarget.type === 'combo') {
    activeComboIds.add(activeTarget.id)
    graph.combos
      .find(item => item.id === activeTarget.id)
      ?.sourceIds.forEach(id => activeSourceIds.add(id))
    laidOutEdges
      .filter(edge => edge.comboId === activeTarget.id)
      .forEach(edge => {
        activeEdgeIds.add(edge.id)
        connectedNodeIds.add(edge.subjectId)
        connectedNodeIds.add(edge.objectId)
      })
  }

  return {
    activeEdgeIds,
    activeNodeIds,
    connectedNodeIds,
    activeSourceIds,
    activeComboIds,
  }
}

function getActiveDetail(activeTarget, graph, laidOutNodes, laidOutEdges, copy) {
  if (!activeTarget) return null

  if (activeTarget.type === 'edge') {
    const edge = laidOutEdges.find(item => item.id === activeTarget.id)
    if (!edge) return null

    return {
      kicker: copy.inspectTriple,
      title: edge.relation || copy.unlabeledRelation,
      body: getEdgeDescription(edge),
      stats: [
        { label: copy.subject, value: edge.subject },
        { label: copy.object, value: edge.object },
        { label: copy.producedBy, value: edge.sources.map(source => source.graphLabel).join(' + ') },
      ],
      sources: edge.sources,
    }
  }

  if (activeTarget.type === 'node') {
    const node = laidOutNodes.find(item => item.id === activeTarget.id)
    if (!node) return null

    const connectedEdges = graph.edges.filter(edge => (
      edge.subjectId === activeTarget.id || edge.objectId === activeTarget.id
    ))
    const sourceIds = new Set(connectedEdges.flatMap(edge => edge.sourceIds))
    const sources = graph.sources.filter(source => sourceIds.has(source.id))
    const relations = [...new Set(connectedEdges.map(edge => edge.relation).filter(Boolean))]

    return {
      kicker: copy.inspectEntity,
      title: node.label,
      body: `${connectedEdges.length} ${copy.connectedTriples}`,
      stats: [
        { label: copy.connections, value: String(node.degree) },
        { label: copy.relations, value: relations.slice(0, 4).join(', ') || '-' },
        { label: copy.producedBy, value: sources.map(source => source.graphLabel).join(' + ') || '-' },
      ],
      sources,
    }
  }

  if (activeTarget.type === 'source') {
    const source = graph.sources.find(item => item.id === activeTarget.id)
    if (!source) return null

    return {
      kicker: copy.inspectSource,
      title: source.graphLabel,
      body: `${source.slotLabel} / ${source.tripleCount} ${copy.triples}`,
      stats: [
        { label: copy.kgSource, value: source.kgLabel || '-' },
        { label: copy.prompt, value: source.promptLabel || '-' },
        { label: copy.embedding, value: source.embeddingLabel || copy.notApplicable },
        { label: copy.ontology, value: source.ontologyLabel || copy.notApplicable },
        { label: copy.model, value: source.model || '-' },
      ],
      sources: [source],
    }
  }

  if (activeTarget.type === 'combo') {
    const combo = graph.combos.find(item => item.id === activeTarget.id)
    if (!combo) return null

    return {
      kicker: copy.inspectShared,
      title: combo.label,
      body: `${combo.count} ${copy.triples}`,
      stats: [
        { label: copy.producedBy, value: combo.sources.map(source => source.graphLabel).join(' + ') },
      ],
      sources: combo.sources,
    }
  }

  return null
}

export default function SourceProvenanceGraph({ cards, t }) {
  const copy = t?.sourceGraph ?? getUiText('tr').sourceGraph
  const stageRef = useRef(null)
  const dragStateRef = useRef(null)
  const suppressGraphClickRef = useRef(false)
  const [open, setOpen] = useState(false)
  const [activeTarget, setActiveTarget] = useState(null)
  const [viewport, setViewport] = useState(DEFAULT_VIEWPORT)
  const graph = useMemo(() => buildGraphModel(cards, copy), [cards, copy])
  const laidOutNodes = useMemo(() => layoutGraph(graph.nodes, graph.edges), [graph.nodes, graph.edges])
  const nodeMap = useMemo(() => new Map(laidOutNodes.map(node => [node.id, node])), [laidOutNodes])
  const laidOutEdges = useMemo(() => getEdgeLayouts(graph.edges, nodeMap), [graph.edges, nodeMap])
  const completedCount = graph.sources.length
  const panelId = 'source-provenance-graph-panel'
  const relationCount = new Set(graph.edges.map(edge => edge.relation).filter(Boolean)).size
  const activeState = useMemo(
    () => getActiveGraphState(activeTarget, graph, laidOutEdges),
    [activeTarget, graph, laidOutEdges]
  )
  const activeDetail = useMemo(
    () => getActiveDetail(activeTarget, graph, laidOutNodes, laidOutEdges, copy),
    [activeTarget, graph, laidOutNodes, laidOutEdges, copy]
  )
  const hasActiveTarget = Boolean(activeTarget)
  const graphTransform = `matrix(${viewport.scale.toFixed(3)} 0 0 ${viewport.scale.toFixed(3)} ${viewport.x.toFixed(2)} ${viewport.y.toFixed(2)})`

  function activateTarget(type, id) {
    if (dragStateRef.current || suppressGraphClickRef.current) return
    setActiveTarget({ type, id })
  }

  function handleInteractiveKeyDown(event, type, id) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      activateTarget(type, id)
    }

    if (event.key === 'Escape') {
      setActiveTarget(null)
    }
  }

  function isStageInteractiveTarget(target) {
    return Boolean(target.closest?.(
      'button, .source-graph-inspector, .source-graph-toolbar, .source-graph-pan-controls'
    ))
  }

  function getSvgDelta(dx, dy) {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect?.width || !rect?.height) return { dx, dy }

    return {
      dx: (dx * VIEWBOX.width) / rect.width,
      dy: (dy * VIEWBOX.height) / rect.height,
    }
  }

  function panGraphBy(dx, dy = 0) {
    setViewport(current => ({
      ...current,
      x: current.x + dx,
      y: current.y + dy,
    }))
  }

  function handleStageWheel(event) {
    if (isStageInteractiveTarget(event.target)) return

    event.preventDefault()
    const rect = stageRef.current?.getBoundingClientRect()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 240 : 1
    const zoomDelta = -event.deltaY * unit * 0.0012

    setViewport(current => {
      const nextScale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.scale * (1 + zoomDelta)))
      if (!rect?.width || !rect?.height || nextScale === current.scale) {
        return { ...current, scale: nextScale }
      }

      const pointerX = ((event.clientX - rect.left) * VIEWBOX.width) / rect.width
      const pointerY = ((event.clientY - rect.top) * VIEWBOX.height) / rect.height
      const scaleRatio = nextScale / current.scale

      return {
        scale: nextScale,
        x: pointerX - ((pointerX - current.x) * scaleRatio),
        y: pointerY - ((pointerY - current.y) * scaleRatio),
      }
    })
  }

  function handleStagePointerDown(event) {
    if (event.button !== 0 || isStageInteractiveTarget(event.target)) return

    const stage = stageRef.current
    if (!stage) return

    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      viewportX: viewport.x,
      viewportY: viewport.y,
      moved: false,
    }
    suppressGraphClickRef.current = false
    stage.setPointerCapture?.(event.pointerId)
    stage.classList.add('source-graph-stage--panning')
    event.preventDefault()
  }

  function handleStagePointerMove(event) {
    const stage = stageRef.current
    const dragState = dragStateRef.current
    if (!stage || !dragState || dragState.pointerId !== event.pointerId) return

    const dx = event.clientX - dragState.startX
    const dy = event.clientY - dragState.startY
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragState.moved = true

    const delta = getSvgDelta(dx, dy)
    setViewport(current => ({
      ...current,
      x: dragState.viewportX + delta.dx,
      y: dragState.viewportY + delta.dy,
    }))
    if (dragState.moved) event.preventDefault()
  }

  function endStagePointer(event) {
    const stage = stageRef.current
    const dragState = dragStateRef.current
    if (!stage || !dragState || dragState.pointerId !== event.pointerId) return

    stage.releasePointerCapture?.(event.pointerId)
    stage.classList.remove('source-graph-stage--panning')
    if (dragState.moved) {
      suppressGraphClickRef.current = true
      window.setTimeout(() => {
        suppressGraphClickRef.current = false
      }, 0)
    } else {
      setActiveTarget(null)
    }

    dragStateRef.current = null
  }

  return (
    <section className="source-graph-disclosure" aria-labelledby="source-graph-title">
      <div className="source-graph-disclosure-header">
        <div>
          <span className="section-kicker">{copy.kicker}</span>
          <h2 id="source-graph-title">{copy.title}</h2>
          <p>{copy.description}</p>
        </div>
        <button
          className="secondary-action-button source-graph-toggle"
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          disabled={completedCount === 0}
          onClick={() => setOpen(current => !current)}
        >
          {open ? copy.closeGraph : copy.openGraph}
        </button>
      </div>

      {completedCount === 0 && (
        <div className="source-graph-empty">
          <strong>{copy.emptyTitle}</strong>
          <span>{copy.emptyBody}</span>
        </div>
      )}

      {open && completedCount > 0 && (
        <div className="source-graph-panel" id={panelId}>
          <div
            className="source-graph-stage"
            ref={stageRef}
            aria-label={copy.canvasAria}
            onWheel={handleStageWheel}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={endStagePointer}
            onPointerCancel={endStagePointer}
          >
            <div className="source-graph-toolbar" aria-label={copy.graphStats}>
              <span>{graph.edges.length} {copy.triples}</span>
              <span>{graph.nodes.length} {copy.entities}</span>
              <span>{relationCount} {copy.relations}</span>
            </div>

            <div className="source-graph-pan-controls" aria-label={copy.panControls}>
              <button
                type="button"
                aria-label={copy.panUp}
                onClick={() => panGraphBy(0, 72)}
              >
                ↑
              </button>
              <button
                type="button"
                aria-label={copy.panLeft}
                onClick={() => panGraphBy(96, 0)}
              >
                ←
              </button>
              <button
                type="button"
                aria-label={copy.panRight}
                onClick={() => panGraphBy(-96, 0)}
              >
                →
              </button>
              <button
                type="button"
                aria-label={copy.panDown}
                onClick={() => panGraphBy(0, -72)}
              >
                ↓
              </button>
            </div>

            {activeDetail && (
              <aside className="source-graph-inspector" aria-live="polite">
                <span className="graph-panel-kicker">{activeDetail.kicker}</span>
                <h3>{activeDetail.title}</h3>
                <p>{activeDetail.body}</p>
                <dl>
                  {activeDetail.stats.map(item => (
                    <div key={`${item.label}-${item.value}`}>
                      <dt>{item.label}</dt>
                      <dd>{item.value}</dd>
                    </div>
                  ))}
                </dl>
                {activeDetail.sources.length > 0 && (
                  <div className="source-detail-chip-row">
                    {activeDetail.sources.map(source => (
                      <span
                        className="source-detail-chip"
                        key={source.id}
                        style={{ '--source-color': source.color }}
                      >
                        {source.graphLabel}
                      </span>
                    ))}
                  </div>
                )}
              </aside>
            )}

            <svg
              className={`source-graph-svg ${hasActiveTarget ? 'source-graph-svg--has-active' : ''}`}
              viewBox={`0 0 ${VIEWBOX.width} ${VIEWBOX.height}`}
              role="img"
              aria-labelledby="source-graph-svg-title"
            >
              <title id="source-graph-svg-title">{copy.graphTitle}</title>
              <defs>
                {graph.combos.map(combo => (
                  <marker
                    id={combo.markerId}
                    key={combo.id}
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill={combo.color} />
                  </marker>
                ))}
              </defs>

              <g className="source-graph-viewport" transform={graphTransform}>
                <g className="source-graph-edges">
                  {laidOutEdges.map(edge => {
                    const sourceLabel = edge.combo?.compactLabel || copy.source
                    const labelWidth = Math.max(70, sourceLabel.length * 7 + 18)
                    const tooltip = [
                      `${edge.subject} -> ${edge.relation || '-'} -> ${edge.object}`,
                      '',
                      edge.combo?.tooltip || '',
                    ].join('\n')
                    const isActive = activeState.activeEdgeIds.has(edge.id)
                    const isDimmed = hasActiveTarget && !isActive

                    return (
                      <g
                        className={[
                          'source-graph-edge-group',
                          isActive ? 'source-graph-edge-group--active' : '',
                          isDimmed ? 'source-graph-edge-group--dimmed' : '',
                        ].filter(Boolean).join(' ')}
                        key={edge.id}
                        role="button"
                        tabIndex={0}
                        aria-label={tooltip.replace(/\n+/g, ' ')}
                        onPointerEnter={() => activateTarget('edge', edge.id)}
                        onFocus={() => activateTarget('edge', edge.id)}
                        onClick={() => activateTarget('edge', edge.id)}
                        onKeyDown={event => handleInteractiveKeyDown(event, 'edge', edge.id)}
                      >
                        <title>{tooltip}</title>
                        <path
                          className="source-graph-edge-hit"
                          d={edge.path}
                        />
                        <path
                          className="source-graph-edge"
                          d={edge.path}
                          stroke={edge.combo?.color}
                          markerEnd={`url(#${edge.combo?.markerId})`}
                        />
                        <path
                          className="source-graph-edge-focus"
                          d={edge.path}
                        />
                        <g className="source-edge-label" transform={`translate(${edge.labelX.toFixed(2)} ${edge.labelY.toFixed(2)})`}>
                          <title>{tooltip}</title>
                          <rect
                            x={-(labelWidth / 2)}
                            y="-15"
                            width={labelWidth}
                            height="22"
                            rx="6"
                            fill={edge.combo?.color}
                          />
                          <text y="0">{sourceLabel}</text>
                          <text className="source-edge-relation" y="19">{shorten(edge.relation || copy.unlabeledRelation, 22)}</text>
                        </g>
                      </g>
                    )
                  })}
                </g>

                <g className="source-graph-nodes">
                  {laidOutNodes.map(node => {
                    const isActive = activeState.activeNodeIds.has(node.id)
                    const isConnected = activeState.connectedNodeIds.has(node.id)
                    const isDimmed = hasActiveTarget && !isActive && !isConnected

                    return (
                      <g
                        className={[
                          'source-node',
                          isActive ? 'source-node--active' : '',
                          isConnected ? 'source-node--connected' : '',
                          isDimmed ? 'source-node--dimmed' : '',
                        ].filter(Boolean).join(' ')}
                        key={node.id}
                        transform={`translate(${node.x.toFixed(2)} ${node.y.toFixed(2)})`}
                        role="button"
                        tabIndex={0}
                        aria-label={node.label}
                        onPointerEnter={() => activateTarget('node', node.id)}
                        onFocus={() => activateTarget('node', node.id)}
                        onClick={() => activateTarget('node', node.id)}
                        onKeyDown={event => handleInteractiveKeyDown(event, 'node', node.id)}
                      >
                        <title>{node.label}</title>
                        <circle className="source-node-hit" r={Math.max(24, node.radius + 12)} />
                        <circle className="source-node-focus-ring" r={node.radius + 7} />
                        <circle className="source-node-dot" r={node.radius} />
                        <text
                          className={[
                            'source-node-label',
                            node.degree >= PERSISTENT_NODE_LABEL_DEGREE ? 'source-node-label--persistent' : '',
                          ].filter(Boolean).join(' ')}
                          y={node.radius + 20}
                        >
                          {shorten(node.label, 26)}
                        </text>
                      </g>
                    )
                  })}
                </g>
              </g>
            </svg>
          </div>

          <aside className="source-graph-side" aria-label={copy.legendAria}>
            <section className="source-graph-side-section">
              <span className="graph-panel-kicker">{copy.sourceLegend}</span>
              <div className="source-card-list">
                {graph.sources.map(source => (
                  <button
                    className={`source-card ${activeState.activeSourceIds.has(source.id) ? 'source-card--active' : ''}`}
                    key={source.id}
                    type="button"
                    style={{ '--source-color': source.color }}
                    title={getSourceDetail(source, copy)}
                    aria-pressed={activeTarget?.type === 'source' && activeTarget.id === source.id}
                    onPointerEnter={() => activateTarget('source', source.id)}
                    onFocus={() => activateTarget('source', source.id)}
                    onClick={() => activateTarget('source', source.id)}
                    onKeyDown={event => handleInteractiveKeyDown(event, 'source', source.id)}
                  >
                    <div className="source-card-heading">
                      <span className="source-card-swatch" aria-hidden="true" />
                      <strong>{source.graphLabel}</strong>
                    </div>
                    <p>{source.kgLabel} / {source.promptLabel}</p>
                    <span>{source.embeddingLabel || copy.notApplicable}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="source-graph-side-section">
              <span className="graph-panel-kicker">{copy.provenanceLegend}</span>
              <ul className="source-legend-list">
                {graph.combos.map(combo => (
                  <li key={combo.id}>
                    <button
                      className={`source-legend-row ${activeState.activeComboIds.has(combo.id) ? 'source-legend-row--active' : ''}`}
                      type="button"
                      style={{ '--combo-color': combo.color }}
                      title={combo.tooltip}
                      aria-pressed={activeTarget?.type === 'combo' && activeTarget.id === combo.id}
                      onPointerEnter={() => activateTarget('combo', combo.id)}
                      onFocus={() => activateTarget('combo', combo.id)}
                      onClick={() => activateTarget('combo', combo.id)}
                      onKeyDown={event => handleInteractiveKeyDown(event, 'combo', combo.id)}
                    >
                      <span className="source-legend-swatch" aria-hidden="true" />
                      <div>
                        <strong>{combo.label}</strong>
                        <span>
                          {combo.count} {copy.triples} / {combo.sources.map(source => source.graphLabel).join(' + ')}
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      )}
    </section>
  )
}

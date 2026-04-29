import { useMemo, useState } from 'react'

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

function getSlotName(index) {
  return `Slot ${String.fromCharCode(65 + index)}`
}

function buildComparisonRows(cards) {
  const completedCards = cards.filter(card => card.status === 'done')
  const rowMap = new Map()

  completedCards.forEach(card => {
    ;(card.triplets ?? []).forEach(triplet => {
      const key = getTripleKey(triplet)
      if (!key || key === '||||') return

      if (!rowMap.has(key)) {
        rowMap.set(key, {
          key,
          subject: normalizeValue(triplet.baş),
          relation: normalizeValue(triplet.ilişki),
          object: normalizeValue(triplet.uç),
          subjectType: normalizeValue(triplet.baş_tipi),
          objectType: normalizeValue(triplet.uç_tipi),
          cards: new Set(),
        })
      }

      rowMap.get(key).cards.add(card.id)
    })
  })

  return [...rowMap.values()]
    .map(row => ({
      ...row,
      matchCount: row.cards.size,
      matchType: row.cards.size > 1 ? 'same' : 'different',
    }))
    .sort((a, b) => {
      if (b.matchCount !== a.matchCount) return b.matchCount - a.matchCount
      return a.subject.localeCompare(b.subject, 'tr')
    })
}

export default function TripleComparisonTable({ cards }) {
  const [filter, setFilter] = useState('all')
  const completedCards = useMemo(() => cards.filter(card => card.status === 'done'), [cards])
  const rows = useMemo(() => buildComparisonRows(cards), [cards])
  const sameCount = rows.filter(row => row.matchType === 'same').length
  const differentCount = rows.filter(row => row.matchType === 'different').length
  const visibleRows = rows.filter(row => filter === 'all' || row.matchType === filter)

  if (completedCards.length === 0) {
    return (
      <section className="triple-compare" aria-label="Triple comparison table">
        <div className="triple-compare-empty">
          <span>Triple Matrix</span>
          <strong>Tablo için tamamlanan slot bekleniyor.</strong>
        </div>
      </section>
    )
  }

  return (
    <section className="triple-compare" aria-label="Triple comparison table">
      <div className="triple-compare-header">
        <div>
          <span>Detailed Comparison</span>
          <h2>Triple Matrix</h2>
        </div>
        <div className="triple-filter-group" aria-label="Triple filters">
          <button
            type="button"
            className={`triple-filter ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All <strong>{rows.length}</strong>
          </button>
          <button
            type="button"
            className={`triple-filter ${filter === 'same' ? 'active' : ''}`}
            onClick={() => setFilter('same')}
          >
            Same <strong>{sameCount}</strong>
          </button>
          <button
            type="button"
            className={`triple-filter ${filter === 'different' ? 'active' : ''}`}
            onClick={() => setFilter('different')}
          >
            Different <strong>{differentCount}</strong>
          </button>
        </div>
      </div>

      <div className="triple-compare-scroll">
        <table className="triple-table">
          <thead>
            <tr>
              <th>Match</th>
              <th>Baş</th>
              <th>İlişki</th>
              <th>Uç</th>
              <th>Tip</th>
              {completedCards.map(card => {
                const originalIndex = cards.findIndex(item => item.id === card.id)
                return <th key={card.id}>{getSlotName(originalIndex)}</th>
              })}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map(row => (
              <tr key={row.key}>
                <td>
                  <span className={`match-badge match-badge--${row.matchType}`}>
                    {row.matchCount}/{completedCards.length}
                  </span>
                </td>
                <td>{row.subject || '-'}</td>
                <td>{row.relation || '-'}</td>
                <td>{row.object || '-'}</td>
                <td>
                  <span className="type-pair">
                    {row.subjectType || '-'} <span>/</span> {row.objectType || '-'}
                  </span>
                </td>
                {completedCards.map(card => (
                  <td key={card.id}>
                    <span className={`slot-presence ${row.cards.has(card.id) ? 'present' : 'missing'}`}>
                      {row.cards.has(card.id) ? 'Var' : '-'}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        {visibleRows.length === 0 && (
          <div className="triple-compare-empty triple-compare-empty--inside">
            <strong>Bu filtrede triple yok.</strong>
          </div>
        )}
      </div>
    </section>
  )
}

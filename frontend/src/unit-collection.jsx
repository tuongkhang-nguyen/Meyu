import React, { useEffect, useState } from 'react'
import { Icon } from './art.jsx'
import { codeOf, curriculumApi, labelOf, rowsOf } from './curriculum-data.js'
import { fetchJson } from './room.js'
import { UnitCover } from './unit-cover.jsx'
import { visibleUnits } from './unit-collection.js'
import './curriculum.css'

const views = { grid: 'Lưới', list: 'Danh sách', compact: 'Thu gọn' }

export function UnitCollection({ book, assets, href, select, selected, disabled, actions, query, onQuery, sort: routeSort, onSort }) {
  const management = Boolean(actions)
  const preference = 'quest.unit-view.' + (management ? 'management' : 'selection')
  const [view, setView] = useState(() => {
    try {
      const saved = localStorage.getItem(preference)
      if (Object.hasOwn(views, saved)) return saved
    } catch { /* Storage can be disabled. */ }
    return management ? 'grid' : 'compact'
  })
  const [localQuery, setQuery] = useState('')
  const [localSort, setSort] = useState('number-asc')
  const sort = ['number-asc', 'number-desc', 'name-asc', 'name-desc'].includes(routeSort) ? routeSort : routeSort == null ? localSort : 'number-asc'
  const changeSort = onSort ?? setSort
  const [loadedAssets, setAssets] = useState(new Map())
  const units = rowsOf(book, 'Units')
  const term = query ?? localQuery
  const changeQuery = onQuery ?? setQuery
  const matching = visibleUnits(units, term, sort)
  const imageKeys = JSON.stringify(view === 'compact' || assets ? [] :
    [...new Set(units.map(row => row.fields.image_key).filter(Boolean))])

  useEffect(() => {
    const keys = JSON.parse(imageKeys)
    if (!keys.length) return
    const abort = new AbortController()
    const requests = []
    for (let i = 0; i < keys.length; i += 50) {
      const params = new URLSearchParams(keys.slice(i, i + 50).map(key => ['keys', key]))
      requests.push(fetchJson(curriculumApi + '/images?' + params, undefined, abort.signal))
    }
    Promise.allSettled(requests).then(results => {
      if (!abort.signal.aborted) setAssets(new Map(results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
        .map(asset => [asset.key, asset])))
    })
    return () => abort.abort()
  }, [imageKeys])

  const counts = new Map()
  for (const { fields } of rowsOf(book, 'Lessons')) counts.set(fields.unit_code, (counts.get(fields.unit_code) ?? 0) + 1)
  if (!units.length) return <p>Giáo trình này chưa có chủ đề.</p>
  return <section className="unit-collection" aria-label="Danh sách chủ đề">
    <div className="unit-toolbar">
      <label>Tìm chủ đề<input type="search" value={term} onChange={event => changeQuery(event.target.value)} /></label>
      <label>Sắp xếp<select value={sort} onChange={event => changeSort(event.target.value)}>
        <option value="number-asc">Số Unit tăng dần</option><option value="number-desc">Số Unit giảm dần</option>
        <option value="name-asc">Tên A–Z</option><option value="name-desc">Tên Z–A</option>
      </select></label>
      <label>Kiểu hiển thị<select value={view} onChange={event => {
        const value = event.target.value
        setView(value)
        try { localStorage.setItem(preference, value) } catch { /* Still usable without storage. */ }
      }}>{Object.entries(views).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <p role="status">{term.trim() ? matching.length + '/' : ''}{units.length} chủ đề</p>
    </div>
    {matching.length ? <ul className="curriculum-cards unit-items" data-unit-view={view}>
      {matching.map(unit => {
        const code = codeOf('Units', unit)
        const { unit_number, unit_type, topic, image_key } = unit.fields
        const name = labelOf(unit)
        const number = unit_type === 'STARTER' ? 'Starter' : unit_number
        const title = view === 'compact' || !number || name.toLowerCase().startsWith('unit ') ? name : number + ' · ' + name
        const label = management ? 'Mở chủ đề ' + name : name
        const contents = <>
          <UnitCover fields={unit.fields} asset={(assets ?? loadedAssets).get(image_key)} badge={view === 'compact'} />
          <div className="unit-copy">
            <span className="unit-name" title={title}>{title}</span>
            {topic && topic !== name && <span className="unit-topic" title={topic}>{topic}</span>}
            <small>{counts.get(code) ?? 0} bài học</small>
          </div>
          <Icon name={selected === code ? 'check' : 'arrow'} size={16} />
        </>
        return <li className="panel curriculum-card unit-item" key={code}>
          {href ? <a className="unit-open" href={href(unit)} aria-label={label}>{contents}</a>
            : <button type="button" className="unit-open" disabled={disabled} aria-pressed={selected === code}
              aria-label={label} onClick={() => select(unit)}>{contents}</button>}
          {actions?.(unit)}
        </li>
      })}
    </ul> : <div className="unit-empty"><p>Không tìm thấy chủ đề phù hợp</p>
      <button className="button secondary" type="button" onClick={() => changeQuery('')}>Xóa từ khóa</button>
    </div>}
  </section>
}

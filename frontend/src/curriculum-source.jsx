import { UnitCollection } from './unit-collection.jsx'
import { LoadingState } from './loading-state.jsx'
import React, { useEffect, useState } from 'react'
import { assetUrl, availableRows, codeOf, curriculumApi, groupNames, labelOf, lessonRows, rowsOf, selectedRows,
  selectLesson, selectContent, selectionForRoom, teachingContent } from './curriculum-data.js'
import { CardImage } from './card-image.jsx'
import { fetchJson } from './room.js'
import { maxLessonCards } from './lesson.js'
import './curriculum.css'

function LessonSelection({ book, selection, onChange, disabled }) {
  const lessons = lessonRows(book, selection.unit)
  const active = selection.lessons
  const selected = selectedRows(book, selection)
  const all = availableRows(book, { ...selection, lessons: null }, selection.table)
  const allChecked = active == null && lessons.length > 0 && selected.length === all.length
  function byLesson(rows) {
    const counts = new Map()
    for (const row of rows) for (const code of row.lessons) counts.set(code, (counts.get(code) ?? 0) + 1)
    return counts
  }
  const availableCounts = byLesson(all)
  const selectedCounts = byLesson(selected)
  return <fieldset className="curriculum-selection" disabled={disabled}>
    <legend>Chọn bài học</legend>
    <label><input type="checkbox" checked={allChecked}
      ref={input => { if (input) input.indeterminate = !allChecked && (selected.length > 0 || (!all.length && Boolean(active?.length))) }}
      onChange={event => onChange({ ...selection, lessons: event.target.checked ? null : [], items: null })} /> Toàn bộ chủ đề</label>
    {lessons.map(row => {
      const code = codeOf('Lessons', row)
      const inScope = active == null || active.includes(code)
      const eligible = availableCounts.get(code) ?? 0
      const picked = selectedCounts.get(code) ?? 0
      return <label key={code}><input type="checkbox" checked={inScope && eligible === picked}
        ref={input => { if (input) input.indeterminate = inScope && picked > 0 && picked < eligible }} onChange={event =>
        onChange(selectLesson(book, selection, code, event.target.checked))} /> {labelOf(row)}</label>
    })}
    {!lessons.length && <p>Chủ đề này chưa có bài học.</p>}
  </fieldset>
}

export function ContentSelection({ book, selection, tables, onChange, disabled, assets }) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState(false)
  const rows = availableRows(book, selection, selection.table)
  const selected = selectedRows(book, selection).length
  const matching = rows.filter(row => [labelOf(row), row.fields.meaning].filter(Boolean).join(' ')
    .toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const size = 30
  const pageCount = Math.ceil(matching.length / size)
  const current = Math.max(0, Math.min(page, pageCount - 1))
  return <>
    <LessonSelection {...{ book, selection, onChange, disabled }} />
    <details className="study-content-picker" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Chọn riêng nội dung</summary>
      {open && <>
      {tables.length > 1 && <div className="curriculum-tabs" aria-label="Nhóm nội dung để chơi">
        {tables.map(table => <button key={table} type="button" className="button secondary" disabled={disabled}
          aria-pressed={selection.table === table} onClick={() => {
            onChange({ ...selection, table, items: null }); setPage(0); setQuery('')
          }}>{groupNames[table]}</button>)}
      </div>}
      <label>Tìm nội dung<input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0) }} /></label>
      {!!rows.length && <label className="curriculum-pick">
        <input type="checkbox" disabled={disabled} checked={selected === rows.length}
          ref={input => { if (input) input.indeterminate = selected > 0 && selected < rows.length }}
          onChange={event => onChange({ ...selection, items: event.target.checked ? null : [] })} />
        Chọn tất cả {groupNames[selection.table].toLocaleLowerCase()}
      </label>}
      {matching.length ? <ul className="study-materials">
        {matching.slice(current * size, (current + 1) * size).map(row => {
          const code = codeOf(selection.table, row)
          const asset = assets?.get(row.fields.image_key)
          return <li key={code}><label className="curriculum-pick">
            <input type="checkbox" aria-label={labelOf(row)} checked={selection.items == null || selection.items.includes(code)}
              disabled={disabled} onChange={event => onChange(selectContent(book, selection, code, event.target.checked))} />
            {assets && <CardImage className="curriculum-thumb" loading="lazy" src={asset && assetUrl(asset)} />}
            <strong>{labelOf(row)}</strong>
            <span>{row.fields.meaning || row.fields.sound}</span>
          </label></li>
        })}
      </ul> : <p>Không tìm thấy nội dung phù hợp.</p>}
      {pageCount > 1 && <nav className="curriculum-actions" aria-label="Trang nội dung">
        <button className="button quiet" type="button" disabled={!current} onClick={() => setPage(current - 1)}>Trang trước</button>
        <span>{current + 1}/{pageCount}</span>
        <button className="button quiet" type="button" disabled={current + 1 === pageCount} onClick={() => setPage(current + 1)}>Trang sau</button>
      </nav>}
      </>}
    </details>
  </>
}

export default function CurriculumSource({ onChange, mode, disabled, fixedBook, initialUnit }) {
  const [catalog, setCatalog] = useState([])
  const [sources, setSources] = useState({})
  const [bookCode, setBookCode] = useState(fixedBook ?? '')
  const [book, setBook] = useState(null)
  const [selection, setSelection] = useState(() => initialUnit ? { unit: initialUnit, lessons: null, items: null } : null)
  const [error, setError] = useState('')

  useEffect(() => {
    const abort = new AbortController()
    Promise.all([fixedBook ? [] : fetchJson(curriculumApi, undefined, abort.signal), fetchJson(curriculumApi + '/schema', undefined, abort.signal)])
      .then(([books, schema]) => { setCatalog(books); setSources(schema.sources) })
      .catch(failure => { if (!abort.signal.aborted) setError(failure.message) })
    return () => abort.abort()
  }, [fixedBook])

  useEffect(() => {
    if (!bookCode) return
    const abort = new AbortController()
    fetchJson(curriculumApi + '/' + encodeURIComponent(bookCode), undefined, abort.signal)
      .then(data => { if (!abort.signal.aborted) setBook(data) }).catch(failure => { if (!abort.signal.aborted) setError(failure.message) })
    return () => abort.abort()
  }, [bookCode])

  const content = book && selection ? teachingContent(book, selection, sources, mode) : null
  const chosen = content?.selection
  const count = selectedRows(book, chosen).length
  useEffect(() => {
    const items = selectedRows(book, chosen).map((row, index) => ({
      vocabularyId: codeOf(chosen.table, row) ?? String(index),
      word: row.fields.word, meaning: row.fields.meaning, readPrompt: row.fields.read_prompt, imageKey: row.fields.image_key,
    }))
    const isSentence = mode === 'SENTENCE_FRAME' && chosen && (chosen.lessons == null || chosen.lessons.length > 0)
    const unit = chosen && rowsOf(book, 'Units').find(row => codeOf('Units', row) === chosen.unit)
    onChange(isSentence ? { ...selectionForRoom(book, chosen), items: [] } : count ? selectionForRoom(book, chosen) : null,
      count, items, unit && labelOf(unit))
  }, [selection, chosen?.table, count, book, mode, onChange])

  return <div className="curriculum-source">
    {!fixedBook && <label className="teacher-name-field">Giáo trình
      <select value={bookCode} disabled={disabled} onChange={event => {
        setBook(null); setSelection(null); setError(''); setBookCode(event.target.value)
      }}><option value="">Chọn giáo trình</option>
        {catalog.map(item => <option key={item.code} value={item.code}>{item.title}</option>)}
      </select>
    </label>}
    {fixedBook && !book && !error && <LoadingState>Đang tải danh sách Unit…</LoadingState>}
    {book && !initialUnit && <UnitCollection key={bookCode} book={book} disabled={disabled} selected={selection?.unit}
      select={row => {
        const unit = codeOf('Units', row)
        setSelection(unit === selection?.unit ? null : { unit, lessons: null, items: null })
      }} />}
    {content && <>
      {!fixedBook && <ContentSelection key={selection.unit} book={book} selection={chosen} tables={content.tables}
        onChange={setSelection} disabled={disabled} />}
      {mode !== 'SENTENCE_FRAME' && <p role="status">{count ? count + ' mục đã chọn' : fixedBook
        ? 'Unit này chưa có nội dung cho kiểu chơi đang chọn. Cô chọn kiểu chơi khác nhé.' : 'Chọn nội dung phù hợp với kiểu chơi.'}
        {count > maxLessonCards && ' · Chọn tối đa ' + maxLessonCards + ' mục.'}</p>}
    </>}
    {error && <p className="error" role="alert">{error}</p>}
  </div>
}

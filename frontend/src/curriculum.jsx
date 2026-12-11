import React, { useEffect, useRef, useState } from 'react'
import { Icon } from './art.jsx'
import { CardImage } from './card-image.jsx'
import { CatalogCover, CatalogSearch, CatalogStatus } from './catalog-ui.jsx'
import { UnitCollection } from './unit-collection.jsx'
import { CurriculumDialog, CurriculumImport, ImageField, RowEditor } from './curriculum-editor.jsx'
import { CurriculumPdfImport } from './curriculum-pdf.jsx'
import { ValidationDialog } from './validation-dialog.jsx'
import { assetUrl, choiceNames, codeOf, curriculumApi, groupNames, groups, keys,
  labelOf, lessonRows, rowsOf, studyPath } from './curriculum-data.js'
import { actionErrorMessage, fetchJson, generationOf, isCurriculumBook, isRecoverableReadError, isUnconfirmedMutation } from './room.js'
import { go, restoreScroll, useNavigationGuard, useRouteUrl } from './navigation.js'
import { WorkspaceCrumbs, useWorkspaceTitle } from './workspace-navigation.jsx'
import './curriculum.css'
import { ImageQualityPanel } from './image-quality.jsx'

function Cover({ assets, imageKey }) {
  const asset = assets.get(imageKey)
  return <span className="curriculum-cover"><CardImage loading="lazy" src={asset && assetUrl(asset)} /></span>
}

function closeRowMenu(event) {
  const menu = event.currentTarget.closest('details')
  menu.open = false
  menu.querySelector('summary').focus()
}

function RowMenu({ table, row, busy, edit, remove, createLesson, children }) {
  const label = labelOf(row)
  return <details className="lesson-menu curriculum-menu">
    <summary className="button quiet" aria-label={'Thao tác · ' + label}><Icon name="more" /></summary>
    <div className="lesson-menu-actions">
      <button className="button quiet" type="button" disabled={busy} aria-label={'Sửa · ' + label}
        onClick={event => {
          closeRowMenu(event)
          edit(table, row)
        }}>Sửa</button>
      {table === 'Units' && <button className="button quiet" type="button" disabled={busy}
        onClick={event => { closeRowMenu(event); createLesson(row) }}>Tạo bài học</button>}
      {children}
      <button className="button quiet danger-action" type="button" disabled={busy} aria-label={'Xóa · ' + label}
        onClick={event => { event.currentTarget.closest('details').open = false; remove(table, row) }}>Xóa</button>
    </div>
  </details>
}

function CurriculumCards({ catalog, assets, path, actions }) {
  return <ul className="catalog-grid">{catalog?.map(item => <li key={item.code} className="panel catalog-card curriculum-book-card">
    <CatalogCover src={assets.has(item.imageKey) ? assetUrl(assets.get(item.imageKey)) : undefined} />
    <h2 title={item.title}>{item.title}</h2>
    <p className="curriculum-card-meta">{[item.edition, item.level, item.unitCount + ' chủ đề'].filter(Boolean).join(' · ')}</p>
    <div className="curriculum-card-actions">
      <a className="button secondary" href={path({ book: item.code, unit: null, lesson: null, tab: null, unitQuery: null, unitSort: null })}
        aria-label={'Mở giáo trình ' + item.title}>Mở giáo trình <Icon name="arrow" size={16} /></a>
      <RowMenu table="Curriculum" row={{ fields: { title: item.title, curriculum_code: item.code } }}
        {...actions} edit={() => actions.editBook(item.code)} />
    </div>
  </li>)}</ul>
}

function UnitOverview({ unit, lessons, path, actions }) {
  return <>
    {unit.fields.description && <p>{unit.fields.description}</p>}
    <h2>Bài học</h2>
    {lessons.length ? <ul className="curriculum-list">{lessons.map(row => <li key={codeOf('Lessons', row)} className="curriculum-lesson">
      <div>
        <a className="curriculum-text-link" href={path({ lesson: codeOf('Lessons', row),
          tab: ({ PHONICS: 'Phonics', GRAMMAR: 'Grammar', SPEAKING: 'Sentences' })[row.fields.lesson_type] ?? 'Vocabulary',
          words: null, photo: null, page: null })}>{labelOf(row)}</a>
        {row.fields.objectives && <p>{row.fields.objectives}</p>}
      </div>
      <small>{choiceNames[row.fields.lesson_type]}</small>
      <RowMenu table="Lessons" row={row} {...actions} />
    </li>)}</ul> : <p>Chủ đề này chưa có bài học.</p>}
  </>
}

function ContentRows({ book, table, unit, filter, page, path, assets, actions }) {
  const lessons = lessonRows(book, codeOf('Units', unit))
  const linkedToUnit = new Set(lessons.map(row => codeOf('Lessons', row)))
  const names = new Map(rowsOf(book, 'Lessons').map(row => [codeOf('Lessons', row), labelOf(row)]))
  const query = filter.word.trim().toLocaleLowerCase()
  const rows = rowsOf(book, table).filter(row => {
    const linked = filter.lesson === 'unlinked' ? !row.lessons.length
      : filter.lesson ? row.lessons.includes(filter.lesson) : row.lessons.some(code => linkedToUnit.has(code))
    const hasPhoto = assets.has(row.fields.image_key)
    const text = [labelOf(row), row.fields.meaning, row.fields.sound].filter(Boolean).join(' ').toLocaleLowerCase()
    return linked && text.includes(query) && (filter.photo === 'yes' ? hasPhoto : filter.photo !== 'no' || !hasPhoto)
  })
  const pageSize = 40
  const pages = Math.ceil(rows.length / pageSize)
  const current = Math.max(0, Math.min(page, pages - 1))
  if (!rows.length) return <p>{query || filter.photo || filter.lesson ? 'Không tìm thấy nội dung phù hợp.'
    : 'Chưa có ' + groupNames[table].toLocaleLowerCase() + ' trong chủ đề.'}</p>
  return <>
    <ul className="curriculum-list curriculum-content-list" aria-label={groupNames[table]}>{rows.slice(current * pageSize, (current + 1) * pageSize).map(row => {
      const { fields } = row
      const asset = assets.get(fields.image_key)
      const label = labelOf(row)
      const linked = row.lessons.map(code => names.get(code)).filter(Boolean)
      const notes = [fields.example, fields.read_prompt, fields.explanation, fields.accepted_answers, fields.notes].filter(Boolean)
      return <li key={codeOf(table, row)} className="curriculum-content-row">
        {table !== 'Grammar' ? <button className="button quiet curriculum-thumb-button" type="button" title={asset ? 'Đổi ảnh' : 'Chưa có ảnh'}
          disabled={actions.busy} aria-label={'Chỉnh ảnh · ' + label} onClick={() => actions.edit(table, row, true)}>
          <CardImage className="curriculum-thumb" loading="lazy" src={asset && assetUrl(asset)} />
        </button> : <span aria-hidden="true"><Icon name="book" /></span>}
        <div className="curriculum-row-content">
          <strong>{label}</strong>
          {notes.length > 0 && <details><summary>Chi tiết</summary>{notes.map((text, index) => <p key={index}>{text}</p>)}</details>}
        </div>
        <p className="curriculum-row-meaning">{[fields.sound, fields.meaning, fields.pattern, fields.answer].filter(Boolean).join(' · ')}</p>
        <small className="curriculum-row-lessons" title={linked.join(', ')}>
          {linked.length ? linked[0] + (linked.length > 1 ? ' +' + (linked.length - 1) : '') : 'Chưa gắn'}
        </small>
        <RowMenu {...actions} table={table} row={row} />
      </li>
    })}</ul>
    {pages > 1 && <nav className="curriculum-actions" aria-label="Trang kết quả">
      {current > 0 && <a className="button quiet" href={path({ page: current })}>Trang trước</a>}
      <span>{current + 1}/{pages}</span>
      {current + 1 < pages && <a className="button quiet" href={path({ page: current + 2 })}>Trang sau</a>}
    </nav>}
  </>
}

export default function CurriculumLibrary() {
  const url = useRouteUrl()
  const params = new URLSearchParams(url.split('?')[1])
  const bookCode = params.get('book')
  const unitCode = params.get('unit')
  const lessonCode = params.get('lesson')
  const tab = groups.includes(params.get('tab')) ? params.get('tab') : 'overview'
  const query = params.get('q') ?? ''
  const level = params.get('level') ?? ''
  const sort = params.get('sort') ?? 'name'
  const wordParam = tab === 'Vocabulary' ? 'words' : 'search' + tab
  const photoParam = tab === 'Vocabulary' ? 'photo' : 'photo' + tab
  const filter = { word: params.get(wordParam) ?? '', lesson: lessonCode || params.get('filterLesson') || '',
    photo: tab === 'Grammar' ? '' : params.get(photoParam) ?? '' }
  const [catalog, setCatalog] = useState(null)
  const [schema, setSchema] = useState(null)
  const [catalogError, setCatalogError] = useState(null)
  const [catalogAttempt, retryCatalog] = useState(0)
  const [images, setImages] = useState([])
  const [libraryLoaded, setLibraryLoaded] = useState(false)
  const [libraryError, setLibraryError] = useState(null)
  const [coverError, setCoverError] = useState(null)
  const libraryRequest = useRef(null)
  const resolvedKeys = useRef(new Set())
  const assets = new Map(images.map(asset => [asset.key, asset]))
  const [loaded, setBook] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [bookAttempt, retryBook] = useState(0)
  const book = loaded?.info.fields.curriculum_code === bookCode ? loaded : null
  const unit = rowsOf(book, 'Units').find(row => codeOf('Units', row) === unitCode)
  const lessons = unit ? lessonRows(book, unitCode) : []
  const lesson = lessons.find(row => codeOf('Lessons', row) === lessonCode)
  const [editor, setEditor] = useState(null)
  const [pendingImages, setPendingImages] = useState({})
  const [importing, setImporting] = useState(false)
  const [metadataBook, setMetadataBook] = useState(null)
  const [pdfImport, setPdfImport] = useState(null)
  const [error, setError] = useState(null)
  const [unconfirmedDelete, setUnconfirmedDelete] = useState(null)
  const [status, setStatus] = useState('')
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  useNavigationGuard(uploading)
  const levels = [...new Set(catalog?.map(item => item.level).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'))
  const matching = catalog?.filter(item => (!level || item.level === level) && [item.title, ...item.topics].some(value =>
    value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())))
    .sort((a, b) => (sort === 'recent' ? Date.parse(b.updatedAt) - Date.parse(a.updatedAt) : 0) || a.title.localeCompare(b.title, 'vi'))

  function path(changes) {
    const next = new URLSearchParams(params)
    const scopeChanged = ['book', 'unit', 'lesson'].some(key => Object.hasOwn(changes, key) && (changes[key] || null) !== params.get(key))
    if (scopeChanged) {
      for (const key of ['page', 'words', 'photo', 'filterLesson', ...groups.flatMap(group => ['search' + group, 'photo' + group])]) next.delete(key)
    }
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    return '/lessons?' + next
  }

  useEffect(() => {
    const abort = new AbortController()
    Promise.all([
      fetchJson(curriculumApi + '/schema', undefined, abort.signal, undefined, { expected: data => Array.isArray(data?.sheets) }),
      fetchJson(curriculumApi, undefined, abort.signal, undefined, { expected: Array.isArray }),
    ]).then(([data, books]) => {
      if (!abort.signal.aborted) { setSchema(data); setCatalog(books) }
    }).catch(failure => { if (!abort.signal.aborted) setCatalogError(failure) })
    return () => abort.abort()
  }, [catalogAttempt])
  useEffect(() => () => libraryRequest.current?.abort(), [])

  function mergeAssets(items) {
    setImages(current => {
      const byKey = new Map(items.map(asset => [asset.key, asset]))
      for (const asset of current) {
        if (asset.name || !byKey.has(asset.key)) byKey.set(asset.key, asset)
      }
      return [...byKey.values()]
    })
  }

  function loadLibrary(refresh = false) {
    if ((!refresh && libraryLoaded) || libraryRequest.current) return
    const request = new AbortController()
    libraryRequest.current = request
    setLibraryError(null)
    fetchJson(curriculumApi + '/images', undefined, request.signal, undefined, { expected: Array.isArray }).then(items => {
      if (request.signal.aborted) return
      mergeAssets(items)
      setLibraryLoaded(true)
    }).catch(failure => {
      if (!request.signal.aborted) setLibraryError(failure.message)
    }).finally(() => { if (libraryRequest.current === request) libraryRequest.current = null })
  }

  useEffect(() => {
    if (libraryLoaded) return
    const fields = book ? [book.info, ...Object.values(book.tables).flat()].map(row => row.fields.image_key)
      : (catalog ?? []).map(item => item.imageKey)
    const keys = [...new Set(fields.filter(key => key && !resolvedKeys.current.has(key)))]
    if (!keys.length) return
    const request = new AbortController()
    async function load() {
      setCoverError(null)
      for (let index = 0; index < keys.length; index += 50) {
        const batch = keys.slice(index, index + 50)
        const query = new URLSearchParams(batch.map(key => ['keys', key]))
        const items = await fetchJson(curriculumApi + '/images?' + query, undefined, request.signal)
        if (request.signal.aborted) return
        batch.forEach(key => resolvedKeys.current.add(key))
        mergeAssets(items)
      }
    }
    load().catch(failure => { if (!request.signal.aborted) setCoverError(failure.message) })
    return () => request.abort()
  }, [book, catalog, libraryLoaded])

  const imageLibrary = { items: libraryLoaded ? images : null, error: libraryError, load: loadLibrary }

  useEffect(() => {
    if (!bookCode || book) return
    const abort = new AbortController()
    setLoadError(null)
    fetchJson(curriculumApi + '/' + encodeURIComponent(bookCode), undefined, abort.signal, undefined, { expected: isCurriculumBook })
      .then(data => { if (!abort.signal.aborted) setBook(data) })
      .catch(failure => { if (!abort.signal.aborted) setLoadError({ code: bookCode, failure }) })
    return () => abort.abort()
  }, [bookCode, Boolean(book), bookAttempt])

  useEffect(() => {
    setEditor(null)
    setStatus('')
    if (bookCode) setImporting(false)
    setMetadataBook(current => current?.info.fields.curriculum_code === bookCode ? current : null)
    setPdfImport(current => current?.book.info.fields.curriculum_code === bookCode && (current.unit || null) === unitCode ? current : null)
  }, [bookCode, unitCode, lessonCode, tab])

  useEffect(() => {
    if (bookCode ? book : catalog) restoreScroll(url)
  }, [Boolean(book), Boolean(catalog), url])

  useEffect(() => {
    if (book && schema && params.get('manage') === 'edit') {
      go(path({ manage: null }), { replace: true })
      edit('Curriculum', book.info)
    }
  }, [Boolean(book), Boolean(schema), params.get('manage')])

  const updateCatalog = () => fetchJson(curriculumApi, undefined, undefined, undefined, { expected: Array.isArray })
    .then(setCatalog).catch(setCatalogError)
  async function editBook(code) {
    if (busy || editor) return
    setBusy(true)
    try {
      const editing = await fetchJson(curriculumApi + '/' + encodeURIComponent(code), undefined, undefined, undefined, { expected: isCurriculumBook })
      if (location.pathname + location.search === url) setEditor({ table: 'Curriculum', row: editing.info, book: editing })
    } catch (failure) { setError(failure) } finally { setBusy(false) }
  }
  function viewBook(saved) {
    setBook(saved)
    go(path({ book: saved?.info.fields.curriculum_code, unit: null, lesson: null, tab: null, page: null }), { saved: true })
  }

  async function persist(candidate, source = book ?? catalog ?? schema) {
    const saved = await fetchJson(curriculumApi, candidate, undefined, generationOf(source), { expected: isCurriculumBook })
    setBook(saved)
    setStatus('Đã lưu')
    void updateCatalog()
    return saved
  }

  function edit(table, row, image = false, parentUnit = unitCode) {
    if (editor) return
    setStatus('')
    const rows = rowsOf(book, table)
    const orders = new Set(rows.map(item => Number(item.fields.sort_order ?? 0)))
    let nextOrder = 1 + Math.max(0, ...orders)
    if (table === 'Units' && nextOrder > 999999) {
      nextOrder = 1
      while (orders.has(nextOrder)) nextOrder++
    }
    const order = String(nextOrder)
    const number = table === 'Units' && !row ? rows.reduce((max, item) => {
      const value = item.fields.unit_number ?? ''
      return /^\d+$/.test(value) && BigInt(value) > max ? BigInt(value) : max
    }, 0n) + 1n : null
    const fields = table === 'Units' ? (row ? {} : { unit_type: 'STANDARD', unit_number: String(number), sort_order: order })
      : table === 'Lessons' ? { unit_code: parentUnit, lesson_type: 'WORDS', sort_order: order } : {}
    if (!row) {
      const suffix = [...crypto.getRandomValues(new Uint32Array(2))].map(value => value.toString(36)).join('-')
      fields[keys[table]] = table.toLowerCase() + '-' + suffix
    }
    const initialLesson = lessonCode || (lessons.length ? codeOf('Lessons', lessons[0]) : null)
    setEditor({ table, row, image, defaults: { fields, lessons: groups.includes(table) && initialLesson ? [initialLesson] : [] } })
  }

  async function saveRow(row) {
    const { table, row: previous } = editor
    if (table === 'Curriculum') {
      const source = editor.book ?? book
      const saved = await persist({ revision: 0, tables: {}, ...source, info: row }, source ?? catalog ?? schema)
      if (!previous) viewBook(saved)
      return
    }
    const rows = rowsOf(book, table)
    await persist({ ...book, tables: { ...book.tables, [table]: previous
      ? rows.map(item => codeOf(table, item) === codeOf(table, previous) ? row : item) : [...rows, row] } })
  }

  async function remove(table, row) {
    if (busy) return
    const id = codeOf(table, row)
    if (unconfirmedDelete === table + '/' + id) return
    const blocked = table === 'Units' ? lessonRows(book, id).length
      : table === 'Lessons' ? groups.some(group => rowsOf(book, group).some(item => item.lessons.includes(id)))
        : table === 'Grammar' && rowsOf(book, 'Sentences').some(item => item.fields.grammar_code === id)
    if (blocked) {
      setError(new Error(table === 'Units' ? 'Chủ đề còn bài học. Cô chuyển hoặc xóa từng bài trước.'
        : table === 'Lessons' ? 'Bài còn nội dung dùng chung. Cô gỡ các liên kết trước.'
          : 'Mẫu câu đang dùng mục ngữ pháp này. Cô bỏ liên kết trong mẫu câu trước.'))
      return
    }
    const detail = table === 'Curriculum' ? ' Các chủ đề, bài học và nội dung trong giáo trình cũng sẽ được xóa.' : ''
    if (!window.confirm('Xóa “' + labelOf(row) + '”?' + detail)) return
    setBusy(true)
    try {
      if (table === 'Curriculum') {
        const current = book ?? catalog.find(item => item.code === id)
        await fetchJson(curriculumApi + '/' + id + '/delete', { revision: current.revision }, undefined, generationOf(book ?? catalog),
          { expected: data => data?.deleted === true })
        viewBook(null)
        await updateCatalog()
      } else {
        await persist({ ...book, tables: { ...book.tables, [table]: rowsOf(book, table).filter(item => item !== row) } })
        if (table === 'Units' && unitCode === id) go(path({ unit: null, lesson: null, tab: null }))
        if (table === 'Lessons' && lessonCode === id) go(path({ lesson: null, tab: null }))
      }
    } catch (failure) {
      if (isUnconfirmedMutation(failure)) setUnconfirmedDelete(table + '/' + id)
      setError(failure)
    } finally { setBusy(false) }
  }

  const actions = { busy: busy || Boolean(editor) || uploading || !schema, edit, editBook, remove,
    createLesson: row => edit('Lessons', null, false, codeOf('Units', row)) }
  const editorSheet = editor && schema?.sheets.find(sheet => sheet.name === editor.table)
  const editorRow = editor?.row && rowsOf(book, editor.table).find(row => codeOf(editor.table, row) === codeOf(editor.table, editor.row))
  const editorImageKey = editor?.image && editorRow && [bookCode, editor.table, codeOf(editor.table, editorRow)].join('/')
  const addAsset = asset => setImages(items => [...items, asset])
  const title = lesson ? labelOf(lesson) : unit ? labelOf(unit) : book ? labelOf(book.info) : 'Giáo trình'
  useWorkspaceTitle(title)
  const tabLabel = tab === 'overview' ? 'Tổng quan' : groupNames[tab]
  const chooseTab = key => go(path({ tab: key === 'overview' ? null : key, page: null }), { replace: true })
  const contentCount = unit && rowsOf(book, 'Vocabulary').filter(row => row.lessons.some(code => lessons.some(item => code === item.fields.lesson_code)))
  const pictureCount = contentCount && contentCount.filter(row => assets.has(row.fields.image_key)).length
  const pdfAction = book && <button type="button" className="button quiet" disabled={busy}
    onClick={event => { closeRowMenu(event); setPdfImport({ book, unit: unit?.fields.unit_code }) }}>Import ảnh từ PDF</button>

  return <div className="curriculum-library catalog-page">
    <header className="page-heading curriculum-heading">
      <div className={book && !unit ? 'curriculum-detail-title' : undefined}>
        <WorkspaceCrumbs label="Đường dẫn giáo trình" current={title} parents={[
          ...(bookCode ? [{ href: path({ book: null, unit: null, lesson: null, tab: null, unitQuery: null, unitSort: null, page: null, filterLesson: null }), label: 'Giáo trình' }] : []),
          ...(unit ? [{ href: path({ unit: null, lesson: null, tab: null, page: null, filterLesson: null }), label: labelOf(book.info) }] : []),
          ...(lesson ? [{ href: path({ lesson: null, tab: null, page: null, filterLesson: null }), label: labelOf(unit) }] : []),
        ]} />
        {book && !unit && <Cover assets={assets} imageKey={book.info.fields.image_key} />}
        <h1>{title}</h1>
        {lesson?.fields.objectives ? <p>{lesson.fields.objectives}</p>
          : unit?.fields.topic ? <p>{unit.fields.topic}</p> : book && !unit && <p>{book.info.fields.description}</p>}
      </div>
      <div className="create-actions">
        {!bookCode && <>
          <button className="button secondary" disabled={!schema || busy} onClick={() => setImporting(true)}>Nhập Excel</button>
          <button className="button primary" disabled={!schema || busy} onClick={() => edit('Curriculum')}><Icon name="plus" /> Tạo giáo trình</button>
        </>}
        {book && !unit && <>
          <button className="button primary" disabled={actions.busy} onClick={() => edit('Units')}>Thêm chủ đề</button>
          <RowMenu table="Curriculum" row={book.info} {...actions}>
            {pdfAction}
            <button type="button" className="button quiet" disabled={busy} onClick={event => {
              closeRowMenu(event)
              setMetadataBook(book)
            }}>Cập nhật thông tin nguồn ảnh từ Excel</button>
          </RowMenu>
        </>}
        {unit && <>
          <a className="button secondary" href={studyPath({ source: 'curriculum', book: bookCode, unit: unitCode, lesson: lessonCode })}>Dạy {lesson ? 'bài' : 'chủ đề'} này</a>
          <button className="button primary" disabled={actions.busy} onClick={() => edit(tab === 'overview' ? 'Lessons' : tab)}>
            {tab === 'overview' ? 'Thêm bài học' : 'Thêm ' + tabLabel.toLocaleLowerCase()}</button>
          <RowMenu table={lesson ? 'Lessons' : 'Units'} row={lesson || unit} {...actions}>{pdfAction}</RowMenu>
        </>}
      </div>
    </header>
    <p className="curriculum-save-status ui-feedback" data-tone="success" role="status" data-micro-success={Boolean(status) || undefined}>{status}</p>
    {error && (isRecoverableReadError(error) || isUnconfirmedMutation(error)
      ? <p className="ui-feedback" data-tone="warning" role="alert">{actionErrorMessage(error)}
          {isUnconfirmedMutation(error) && <> <a href={url} target="_blank" rel="noopener">Kiểm tra dữ liệu trong tab khác</a></>}
        </p>
      : <ValidationDialog error={error} onDismiss={() => setError(null)} />)}
    {catalogError && <CatalogStatus page={!book && !catalog} error={catalogError} onRetry={() => { setCatalogError(null); retryCatalog(value => value + 1) }} />}
    {!book && bookCode && (loadError?.code === bookCode
      ? <CatalogStatus page error={loadError.failure} onRetry={() => { setLoadError(null); retryBook(value => value + 1) }} />
      : <CatalogStatus loading variant="catalog">Đang tải giáo trình…</CatalogStatus>)}
    {!bookCode && <>
      <div className="catalog-toolbar">
        <CatalogSearch label="Tìm giáo trình, chủ đề" value={query} onChange={q => go(path({ q }), { replace: true })} />
        {levels.length > 0 && <label>Cấp độ<select value={level} onChange={event => go(path({ level: event.target.value }), { replace: true })}>
          <option value="">Mọi cấp độ</option>{levels.map(value => <option key={value}>{value}</option>)}
        </select></label>}
        {catalog?.length > 1 && <label>Sắp xếp<select value={sort} onChange={event => go(path({ sort: event.target.value }), { replace: true })}>
          <option value="name">Theo tên</option><option value="recent">Mới cập nhật</option>
        </select></label>}
      </div>
      {!catalog && !catalogError && <CatalogStatus loading variant="catalog">Đang tải giáo trình…</CatalogStatus>}
      {catalog && !matching.length && <CatalogStatus>{catalog.length ? 'Không tìm thấy giáo trình phù hợp.' : 'Chưa có giáo trình. Cô có thể tạo hoặc nhập từ Excel.'}</CatalogStatus>}
      {Boolean(matching?.length) && <CurriculumCards catalog={matching} assets={assets} path={path} actions={actions} />}
    </>}
    {book && (!unit || tab === 'overview' || tab === 'Vocabulary') && <ImageQualityPanel key={[bookCode, unitCode, lessonCode].join('/')} book={book} unit={unitCode} lesson={lessonCode}
      disabled={actions.busy} onRecover={items => setPdfImport({ book, unit: unitCode || undefined, recovery: items })} onEdit={(row, asset) => {
        if (asset) setImages(current => current.some(item => item.key === asset.key && item.id === asset.id)
          ? current : [...current.filter(item => item.key !== asset.key), asset])
        edit('Vocabulary', row, true)
      }} />}
    {book && !unit && <UnitCollection key={bookCode} book={book} assets={assets}
      query={params.get('unitQuery') ?? ''} onQuery={unitQuery => go(path({ unitQuery }), { replace: true })}
      sort={params.get('unitSort') ?? 'number-asc'} onSort={unitSort => go(path({ unitSort: unitSort === 'number-asc' ? null : unitSort }), { replace: true })}
      href={row => path({ unit: codeOf('Units', row), lesson: null, tab: null, words: null, photo: null, page: null, filterLesson: null })}
      actions={row => <RowMenu table="Units" row={row} {...actions} />} />}
    {unit && <>
      <div className="curriculum-tabs" aria-label="Nhóm nội dung">
        {['overview', ...groups].map(key => <button type="button" key={key} aria-pressed={tab === key}
          className="button quiet" onClick={() => chooseTab(key)}>{key === 'overview' ? 'Tổng quan' : groupNames[key]}</button>)}
      </div>
      {tab === 'overview' ? lesson
        ? <section><h2>Mục tiêu học tập</h2><p>{lesson.fields.objectives || 'Chưa ghi mục tiêu.'}</p>
          {lesson.fields.notes && <p>{lesson.fields.notes}</p>}</section>
        : <UnitOverview {...{ unit, lessons, path, actions }} />
        : <>
          <div className="curriculum-toolbar">
            <label>{tab === 'Vocabulary' ? 'Tìm từ vựng' : 'Tìm nội dung'}<input type="search" value={filter.word}
              onChange={event => go(path({ [wordParam]: event.target.value, page: null }), { replace: true })} /></label>
            {!lesson && <label>Lọc theo bài học<select value={filter.lesson}
              onChange={event => go(path({ filterLesson: event.target.value, page: null }), { replace: true })}>
              <option value="">Mọi bài học</option><option value="unlinked">Mục chưa gắn</option>
              {lessons.map(row => <option key={codeOf('Lessons', row)} value={codeOf('Lessons', row)}>{labelOf(row)}</option>)}
            </select></label>}
            {tab !== 'Grammar' && <label>Hình minh họa<select value={filter.photo}
              onChange={event => go(path({ [photoParam]: event.target.value, page: null }), { replace: true })}>
              <option value="">Tất cả</option><option value="yes">Đã có ảnh</option><option value="no">Chưa có ảnh</option>
            </select></label>}
            {tab === 'Vocabulary' && <p>{pictureCount}/{contentCount.length} từ đã có ảnh</p>}
          </div>
          <ContentRows {...{ book, unit, filter, path, assets, actions }} table={tab} page={Number(params.get('page')) - 1 || 0} />
        </>}
    </>}
    {coverError && !libraryLoaded && <p className="error" role="status">{coverError}</p>}
    {editorSheet && !editor.image && <RowEditor book={editor.book ?? book} imageLibrary={imageLibrary} unit={unitCode} sheet={editorSheet} row={editor.row}
      defaults={editor.defaults} assets={images} onUpload={addAsset} onClose={() => setEditor(null)} onSave={saveRow} />}
    {editor?.image && editorRow && <CurriculumDialog title={'Chỉnh ảnh · ' + labelOf(editorRow)} drawer
      onClose={() => { if (!uploading) setEditor(null) }}>
      <ImageField assets={images} imageLibrary={imageLibrary} value={editorRow.fields.image_key ?? ''} title={labelOf(editorRow)}
        pendingUpload={pendingImages[editorImageKey]} onPendingUpload={next => setPendingImages(current => ({ ...current, [editorImageKey]: next }))}
        onUpload={addAsset} uploading={uploading} setUploading={setUploading} onChange={imageKey =>
          saveRow({ ...editorRow, fields: { ...editorRow.fields, image_key: imageKey } })} />
      <div className="create-actions"><button className="button primary" type="button" disabled={uploading}
        onClick={() => setEditor(null)}>Xong</button></div>
    </CurriculumDialog>}
    {importing && <CurriculumImport generation={generationOf(catalog ?? schema)} onClose={() => setImporting(false)} onImported={(next, openPdf) => {
      viewBook(next)
      void updateCatalog()
      if (openPdf) setPdfImport({ book: next })
    }} />}
    {metadataBook && <CurriculumImport metadataBook={metadataBook} onClose={() => setMetadataBook(null)} onImported={saved => {
      setBook(saved)
      setStatus('Đã cập nhật thông tin nguồn ảnh')
      void updateCatalog()
    }} />}
    {pdfImport && <CurriculumPdfImport book={pdfImport.book} initialUnit={pdfImport.unit} assets={assets} recovery={pdfImport.recovery}
      onClose={() => setPdfImport(null)} onSaved={saved => {
        setBook(saved)
        setLibraryLoaded(false)
        void updateCatalog()
      }} />}
  </div>
}

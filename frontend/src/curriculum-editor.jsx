import React, { useEffect, useId, useRef, useState } from 'react'
import { LoadingState, PendingLabel } from './loading-state.jsx'
import { assetUrl, choiceNames, codeOf, curriculumApi, fieldNames, groupNames, keys, labelOf, lessonRows, ordered, pdfCropFields, pdfSourceFields, pdfUploadLimit, rowsOf } from './curriculum-data.js'
import { actionErrorMessage, fetchJson, generationOf, isCurriculumBook, isRecoverableReadError, isUnconfirmedMutation } from './room.js'
import { CardImage } from './card-image.jsx'
import { ImageQualityHint, useImageQualityPreview } from './image-quality.jsx'
import { enhanceImage } from './image-enhance.js'
import { UnitCover } from './unit-cover.jsx'
import { Icon } from './art.jsx'
import { ImagePicker } from './image-picker.jsx'
import { ValidationDialog } from './validation-dialog.jsx'
import { useNavigationGuard } from './navigation.js'

const longFields = ['description', 'notes', 'example', 'objectives', 'explanation', 'read_prompt', 'prompt']
const detailFields = new Set(['example', 'read_prompt', 'notes', 'accepted_answers', 'description'])

export function CurriculumDialog({ title, onClose, children, drawer = false, unitEditor = false, wide = false,
  closeButton = unitEditor, preserveScroll = drawer, busy = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    const scroll = window.scrollY
    const address = location.href
    dialog.showModal()
    return () => {
      dialog.close()
      if (location.href !== address) return
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
      if (preserveScroll) window.scrollTo(0, scroll)
    }
  }, [])
  return <dialog ref={ref} className={'close-room-dialog curriculum-dialog' + (drawer ? ' curriculum-drawer' : '') +
    (unitEditor ? ' curriculum-unit-dialog' : '') + (wide ? ' curriculum-wide-dialog' : '')} aria-label={title}
    onCancel={event => { event.preventDefault(); onClose() }}>
    {closeButton ? <header className="curriculum-editor-heading">
      <h2>{title}</h2>
      <button type="button" className="button quiet compact icon-only" aria-label="Đóng" disabled={busy} onClick={onClose}><Icon name="close" /></button>
    </header> : <h2>{title}</h2>}
    {children}
  </dialog>
}

export function ImageField({ assets, value, title, onChange, onUpload, uploading, setUploading, readOnly,
  unitEditor = false, unitFields, illustration = false, imageLibrary, pendingUpload, onPendingUpload }) {
  const [imageError, setImageError] = useState(null)
  const [retry, setRetry] = useState(null)
  const [localUpload, setLocalUpload] = useState(null)
  const unconfirmed = onPendingUpload ? pendingUpload : localUpload
  const setUnconfirmed = onPendingUpload ?? setLocalUpload
  const [open, setOpen] = useState(false)
  const [improving, setImproving] = useState(false)
  const improvement = useRef(null)
  const latestChange = useRef(onChange)
  latestChange.current = onChange
  useEffect(() => () => improvement.current?.abort(), [])
  const fileInput = useRef(null)
  const pickerButton = useRef(null)
  const asset = assets.find(item => item.key === value)
  const previewQuality = useImageQualityPreview(asset && assetUrl(asset))
  const match = text => String(text ?? '').trim().toLocaleLowerCase()
  const suggestions = assets.filter(item => item.key !== value && match(item.name) === match(title))

  function closePicker() {
    setOpen(false)
    requestAnimationFrame(() => pickerButton.current?.focus())
  }

  async function saveImage(key) {
    if (uploading || readOnly || unconfirmed?.association) return
    setImageError(null)
    setUploading(true)
    try {
      await onChange(key)
      setUnconfirmed(null)
      setRetry(null)
      if (open) closePicker()
    } catch (failure) {
      if (isUnconfirmedMutation(failure)) setUnconfirmed({ association: true, key })
      setImageError(failure)
    } finally { setUploading(false) }
  }

  async function sendImage(file) {
    const data = new FormData()
    data.set('image', file)
    data.set('name', title?.trim().slice(0, 100) || 'Ảnh minh họa')
    if (title) data.set('tags', title.trim().slice(0, 240))
    const uploaded = await fetchJson(curriculumApi + '/images', data, undefined, undefined,
      { expected: asset => typeof asset?.key === 'string' && typeof asset.id === 'string' })
    onUpload(uploaded)
    return uploaded
  }

  // Optional step: the original is already attached, so skipping or failing simply keeps it.
  async function sharpen(original) {
    const controller = improvement.current = new AbortController()
    setImproving(true)
    try {
      const file = await enhanceImage(assetUrl(original), controller.signal)
      return file && !controller.signal.aborted ? await sendImage(file) : null
    } catch { return null }
    finally { setImproving(false) }
  }

  async function upload(file, uploaded = null) {
    if (!file || uploading || readOnly || unconfirmed) return
    setUploading(true)
    setImageError(null)
    setRetry(null)
    try {
      if (!uploaded) {
        uploaded = await sendImage(file)
      }
      await onChange(uploaded.key)
      const sharper = await sharpen(uploaded)
      if (sharper) {
        uploaded = sharper
        await latestChange.current(sharper.key)
      }
    } catch (failure) {
      if (isUnconfirmedMutation(failure)) setUnconfirmed({ file, uploaded, association: Boolean(uploaded) })
      else setRetry({ file, uploaded })
      setImageError(failure)
    } finally {
      setUploading(false)
    }
  }

  return <>
  {improving && <p className="ui-feedback" role="status">Ảnh gốc đã được gắn. Đang làm nét ảnh…
    <button type="button" className="button quiet" onClick={() => improvement.current?.abort()}>Dùng ảnh gốc</button></p>}
  <fieldset className={'curriculum-images' + (unitEditor ? ' curriculum-unit-images' : '')} disabled={uploading || readOnly}>
    <legend>{unitEditor ? 'Ảnh minh họa (không bắt buộc)' : illustration ? 'Ảnh minh họa' : 'Ảnh dùng chung'}</legend>
    <div className="curriculum-image-controls">
    <button type="button" className="button secondary curriculum-image-drop" disabled={Boolean(unconfirmed)} onClick={() => fileInput.current.click()}
      onDragOver={event => event.preventDefault()}
      onDrop={event => { event.preventDefault(); upload(event.dataTransfer.files[0]) }}
      onPaste={event => {
        const file = [...event.clipboardData.files].find(item => item.type.startsWith('image/'))
        if (file) { event.preventDefault(); upload(file) }
      }}>
      {unitFields ? <UnitCover fields={unitFields} asset={asset} />
        : <CardImage className="curriculum-image-preview" src={asset && assetUrl(asset)} alt="" onSourceStatus={unitFields ? undefined : previewQuality.onSourceStatus} />}
      <span>{unitEditor ? (value ? 'Thay đổi ảnh' : 'Thêm ảnh') : 'Chọn, kéo thả hoặc dán ảnh'}</span>
    </button>
    <input ref={fileInput} hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label="Chọn tệp ảnh" onChange={event => {
      const file = event.target.files[0]
      event.target.value = ''
      upload(file)
    }} />
    {value && <button type="button" className="button quiet" disabled={unconfirmed?.association} onClick={() => saveImage('')}>Gỡ ảnh</button>}
    </div>
    {!unitFields && <ImageQualityHint result={previewQuality.result} missing={!value} unresolved={Boolean(value && !asset)} />}
    {unitFields && <small>Tự động tạo ảnh đại diện từ tên và số chủ đề nếu không tải ảnh lên.</small>}
    {!unitEditor && suggestions.slice(0, 3).map(item => <button key={item.key} type="button" className="button quiet" disabled={unconfirmed?.association} onClick={() => saveImage(item.key)}>
      Dùng ảnh {item.name}
    </button>)}
    <div><button ref={pickerButton} type="button" className="button secondary" aria-expanded={open}
      disabled={unconfirmed?.association}
      onClick={() => { if (!open) imageLibrary?.load(Boolean(unconfirmed)); setOpen(!open) }}><Icon name="image" />Chọn từ kho ảnh</button></div>
    {open && <ImagePicker assets={imageLibrary ? imageLibrary.items : assets} error={imageLibrary?.error}
      onRetry={imageLibrary && (() => imageLibrary.load(true))} value={value} busy={uploading || readOnly}
      onUse={image => saveImage(image.key)} onCancel={closePicker} />}
    {retry && <button type="button" className="button secondary" onClick={() => upload(retry.file, retry.uploaded)}>
      {retry.uploaded ? 'Thử gắn lại ảnh đã tải' : 'Thử tải ảnh lại'}</button>}
    {uploading && !improving && <LoadingState>Đang tải ảnh…</LoadingState>}
    {(imageError || unconfirmed) && <p className="ui-feedback" data-tone="warning" role="alert">
      {imageError ? actionErrorMessage(imageError) : 'Chưa xác nhận được kết quả của lần trước.'}
      {unconfirmed?.association ? <> <a href={location.href} target="_blank" rel="noopener">Kiểm tra ảnh đã gắn trong tab khác</a></>
        : unconfirmed?.file ? <> Cô kiểm tra “{unconfirmed.file.name}” trong kho ảnh và chọn ảnh đã có.</> : null}
    </p>}
  </fieldset>
  </>
}

function LessonLinks({ book, unit, links, onChange, disabled }) {
  const units = ordered(rowsOf(book, 'Units'))
  const lessons = rowsOf(book, 'Lessons')
  const byCode = new Map(lessons.map(row => [codeOf('Lessons', row), row]))
  const [adding, setAdding] = useState(false)
  const [unitCode, setUnitCode] = useState(unit ?? units[0]?.fields.unit_code ?? '')
  const [lesson, setLesson] = useState('')
  const options = adding ? lessonRows(book, unitCode).filter(row => !links.includes(codeOf('Lessons', row))) : []
  function chip(code) {
    const row = byCode.get(code)
    const parent = units.find(item => item.fields.unit_code === row?.fields.unit_code)
    const label = row ? labelOf(row) : 'Bài học đã gắn'
    return <li key={code}>{parent && <small>{labelOf(parent)}</small>}
      <span>{label}</span>
      <button type="button" className="button quiet" aria-label={'Gỡ liên kết · ' + label}
        onClick={() => onChange(links.filter(item => item !== code))}>×</button>
    </li>
  }
  return <fieldset className="curriculum-selection curriculum-links" disabled={disabled}>
    <legend>Gắn vào bài học</legend>
    {links.length ? <ul className="linked-lessons">{links.slice(0, 5).map(chip)}</ul> : <p>Chưa gắn vào bài học.</p>}
    {links.length > 5 && <details>
      <summary>{links.length - 5} bài học khác</summary>
      <ul className="linked-lessons">{links.slice(5).map(chip)}</ul>
    </details>}
    {!adding ? <button type="button" className="button secondary" disabled={!units.length} onClick={() => setAdding(true)}>
      Thêm vào bài học khác
    </button> : <div className="curriculum-fields">
      <label>Chủ đề để gắn<select value={unitCode} onChange={event => { setUnitCode(event.target.value); setLesson('') }}>
        {units.map(item => <option key={item.fields.unit_code} value={item.fields.unit_code}>{labelOf(item)}</option>)}
      </select></label>
      <label>Bài học để gắn<select value={lesson} onChange={event => setLesson(event.target.value)}>
        <option value="">{options.length ? 'Chọn bài học' : 'Không có bài học để gắn'}</option>
        {options.map(item => <option key={item.fields.lesson_code} value={item.fields.lesson_code}>{labelOf(item)}</option>)}
      </select></label>
      <div className="create-actions">
        <button type="button" className="button quiet" onClick={() => { setAdding(false); setLesson('') }}>Đóng chọn bài</button>
        <button type="button" className="button secondary" disabled={!lesson} onClick={() => {
          onChange([...links, lesson]); setLesson(''); setAdding(false)
        }}>Thêm liên kết</button>
      </div>
    </div>}
  </fieldset>
}

export function RowEditor({ book, unit, sheet, row, defaults, assets, imageLibrary, onUpload, onSave, onClose }) {
  const [fields, setFields] = useState(() => ({ ...defaults?.fields, ...row?.fields }))
  const [links, setLinks] = useState(() => row?.lessons ?? defaults?.lessons ?? [])
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const fieldId = useId()
  const submitting = useRef(false)
  const [uploading, setUploading] = useState(false)
  const { name, columns, extras, required, choices } = sheet
  const unitEditor = name === 'Units'
  const vocabularyEditor = name === 'Vocabulary'
  const content = required.includes('lesson_code') && name !== 'Lessons'
  const title = (row ? 'Chỉnh sửa ' : 'Thêm ') + groupNames[name].toLocaleLowerCase()
  const rowNumber = name === 'Curriculum' ? 2 : 2 + (row
    ? rowsOf(book, name).findIndex(item => codeOf(name, item) === codeOf(name, row)) : rowsOf(book, name).length)
  const fieldIssue = field => error?.issues?.find(issue => issue.sheet === name && issue.row === rowNumber && issue.column === field)
  const blocked = isUnconfirmedMutation(error) || ['CURRICULUM_CHANGED', 'STORAGE_GENERATION_CONFLICT'].includes(error?.code)
  const fieldsToEdit = unitEditor ? ['title', 'unit_number', 'topic', 'image_key', 'description'] : [...columns, ...extras].filter(field => field !== keys[name] && field !== 'sort_order'
    && (!content || field !== 'lesson_code') && !pdfSourceFields.includes(field))
  const units = ordered(rowsOf(book, 'Units'))
  const grammar = rowsOf(book, 'Grammar')
  const set = (field, value) => setFields(current => ({ ...current, [field]: value }))
  const dirty = JSON.stringify(fields) !== JSON.stringify({ ...defaults?.fields, ...row?.fields }) ||
    JSON.stringify(links) !== JSON.stringify(row?.lessons ?? defaults?.lessons ?? [])
  useNavigationGuard(dirty || uploading || busy || isUnconfirmedMutation(error))
  function dismiss() {
    if (!busy && !uploading && (!dirty || window.confirm('Bỏ các thay đổi chưa lưu?'))) onClose()
  }

  async function submit(event) {
    event.preventDefault()
    if (submitting.current || uploading || blocked) return
    submitting.current = true
    setBusy(true)
    setError(null)
    try {
      await onSave({ fields, lessons: links })
      onClose()
    } catch (failure) {
      setError(failure)
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  function renderField(field) {
        const value = fields[field] ?? ''
        const optionRows = field === 'unit_code' ? units : field === 'grammar_code' ? grammar : null
        const issue = fieldIssue(field)
        const errorId = fieldId + '-' + field
        const common = { value, required: required.includes(field), disabled: busy,
          'aria-invalid': issue ? true : undefined, 'aria-describedby': issue ? errorId : undefined,
          onChange: event => set(field, event.target.value) }
        const label = unitEditor && field === 'title' ? 'Tên chủ đề'
          : unitEditor && field === 'description' ? 'Mô tả (không bắt buộc)' : fieldNames[field]
        return <label key={field}>{label}
          {choices[field] ? <select {...common}>
            <option value="">Chọn loại</option>
            {choices[field].map(key => <option key={key} value={key}>{choiceNames[key]}</option>)}
          </select> : optionRows ? <select {...common}>
            <option value="">{required.includes(field) ? 'Chọn chủ đề' : 'Không gắn ngữ pháp'}</option>
            {optionRows.map(item => {
              const code = codeOf(field === 'unit_code' ? 'Units' : 'Grammar', item)
              return <option key={code} value={code}>{labelOf(item)}</option>
            })}
          </select> : longFields.includes(field) ? <textarea {...common} rows={2} maxLength={field === 'prompt' || field === 'read_prompt' ? 240 : 2000} />
            : <input {...common} autoFocus={unitEditor && field === 'title' || vocabularyEditor && field === 'word'} inputMode={field === 'unit_number' ? 'numeric' : undefined}
              maxLength={({ title: 100, word: 100, answer: 100, meaning: 160 })[field] ?? 2000} />}
          {issue && <small className="field-error" id={errorId}>{issue.message}</small>}
        </label>
  }

  const primaryFields = fieldsToEdit.filter(field => field !== 'image_key' && !detailFields.has(field))
  const details = fieldsToEdit.filter(field => detailFields.has(field))
  const form = <form className={'curriculum-form' + (vocabularyEditor ? ' curriculum-vocabulary-editor' : '')} onSubmit={submit}>
      <div className="curriculum-fields">{primaryFields.map(renderField)}</div>
      {fieldsToEdit.includes('image_key') && <ImageField assets={assets} title={fields.word || fields.title || fields.prompt} value={fields.image_key ?? ''}
        onChange={key => set('image_key', key)} {...{ imageLibrary, onUpload, uploading, setUploading, unitEditor }}
        unitFields={unitEditor ? fields : undefined} illustration={vocabularyEditor} readOnly={busy} />}
      {content && <LessonLinks book={book} unit={unit} links={links} onChange={setLinks} disabled={busy} />}
      {unitEditor ? renderField('description') : !!details.length &&
        <details className={vocabularyEditor ? 'curriculum-vocabulary-details' : undefined} open={details.some(fieldIssue) || undefined}>
          <summary>{vocabularyEditor && <Icon name="down" size={18} />}Thông tin thêm</summary>
          <div className="curriculum-fields">{details.map(renderField)}</div>
        </details>}
      {error && <p className="error" role="alert">
        {error.issues?.find(issue => !fieldsToEdit.includes(issue.column) || fieldIssue(issue.column) !== issue)?.message
          ?? (error.issues?.length ? 'Cô kiểm tra các mục được đánh dấu trong biểu mẫu.' : actionErrorMessage(error))}
        {blocked && <> <a href={location.href} target="_blank" rel="noopener">Kiểm tra dữ liệu trong tab khác</a></>}
      </p>}
      <div className="create-actions">
        <button type="button" className="button secondary" disabled={busy || uploading} onClick={dismiss}>Hủy</button>
        <button type="submit" className="button primary" disabled={busy || uploading || blocked}>
          <PendingLabel pending={busy} label="Đang lưu…">{unitEditor ? (row ? 'Lưu thay đổi' : 'Tạo chủ đề') : 'Lưu'}</PendingLabel>
        </button>
      </div>
    </form>
  return <CurriculumDialog title={title} onClose={dismiss} drawer={content && !vocabularyEditor} unitEditor={unitEditor}
    closeButton={unitEditor || vocabularyEditor} preserveScroll={content} busy={busy || uploading}>
    {form}
  </CurriculumDialog>
}

export function CurriculumImport({ onImported, onClose, metadataBook, generation = generationOf(metadataBook) }) {
  const [file, setFile] = useState(null)
  const [sourcePdf, setSourcePdf] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [unconfirmed, setUnconfirmed] = useState(false)
  useNavigationGuard(Boolean(file || sourcePdf || preview || busy || unconfirmed))

  async function submit(event) {
    event.preventDefault()
    if (!file || busy || unconfirmed) return
    setBusy(true)
    setError(null)
    try {
      if (preview) {
        const book = await fetchJson(curriculumApi + '/import/commit', { token: preview.token }, undefined, generationOf(preview), { expected: isCurriculumBook })
        onImported(book, event.nativeEvent.submitter?.value === 'pdf')
        onClose()
      } else {
        const form = new FormData()
        form.set('workbook', file)
        if (metadataBook && sourcePdf) {
          if (sourcePdf.size > pdfUploadLimit || !crypto.subtle) {
            throw new Error('Cần PDF tối đa 100 MB và mở website qua HTTPS hoặc localhost để kiểm tra phiên bản.')
          }
          const signature = new Uint8Array(await sourcePdf.slice(0, 5).arrayBuffer())
          if (new TextDecoder().decode(signature) !== '%PDF-') throw new Error('Cô chọn đúng tệp PDF nguồn nhé.')
          const digest = await crypto.subtle.digest('SHA-256', await sourcePdf.arrayBuffer())
          form.set('fingerprint', Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join(''))
        }
        const endpoint = metadataBook
          ? '/' + encodeURIComponent(metadataBook.info.fields.curriculum_code) + '/pdf-metadata/preview' : '/import/preview'
        setPreview(await fetchJson(curriculumApi + endpoint, form, undefined, generation, {
          readOnly: true, expected: data => typeof data?.token === 'string' && Array.isArray(data.changes)
            && (metadataBook ? Array.isArray(data.skipped) : Boolean(data.counts) && Array.isArray(data.additions)),
        }))
      }
    } catch (failure) {
      if (isUnconfirmedMutation(failure)) setUnconfirmed(true)
      setError(failure)
      if (['CURRICULUM_CHANGED', 'CURRICULUM_PREVIEW_REQUIRED', 'STORAGE_GENERATION_CONFLICT'].includes(failure.code)) setPreview(null)
    } finally {
      setBusy(false)
    }
  }

  return <CurriculumDialog title={metadataBook ? 'Cập nhật thông tin nguồn ảnh từ Excel' : 'Nhập giáo trình từ Excel'} onClose={() => { if (!busy) onClose() }}>
    <a className="button secondary" href={curriculumApi + '/template'} download>Tải tệp Excel mẫu</a>
    <form className="curriculum-form" onSubmit={submit}>
      <label>Tệp giáo trình (.xlsx)<input type="file" required disabled={busy || unconfirmed} accept=".xlsx" onChange={event => {
        setFile(event.target.files[0]); setPreview(null); setError(null)
      }} /></label>
      {metadataBook && <label>PDF nguồn (không bắt buộc)
        <input type="file" accept=".pdf,application/pdf" disabled={busy || unconfirmed} onChange={event => {
          setSourcePdf(event.target.files[0]); setPreview(null); setError(null)
        }} />
        <small>Chọn PDF nguồn để cảnh báo khi dùng nhầm phiên bản.</small>
      </label>}
      {metadataBook && preview && <section className="curriculum-preview">
        <h3>{new Set(preview.changes.map(change => change.code)).size} từ sẽ cập nhật thông tin ảnh</h3>
        <ul aria-label="Các thay đổi khi nhập">{preview.changes.filter(change => !pdfCropFields.includes(change.column)).map(change => <li key={change.code + ':' + change.column}>
          <strong>{change.code} · {fieldNames[change.column]}</strong>
          <span>{change.column === 'pdf_source_sha256' ? 'Đã cập nhật thông tin nhận diện PDF' : (change.before || 'Trống') + ' → ' + (change.after || 'Trống')}</span>
        </li>)}{[...new Set(preview.changes.filter(change => pdfCropFields.includes(change.column)).map(change => change.code))].map(code =>
          <li key={code + ":crop"}><strong>{code}</strong><span>{preview.changes.some(change => change.code === code &&
            pdfCropFields.includes(change.column) && change.before) ? "Thay vùng cắt đã lưu" : "Thêm vùng cắt từ Excel"}</span></li>)}
        </ul>
        {preview.skipped.length > 0 && <details open><summary>Bỏ qua {preview.skipped.length} dòng</summary><ul>
          {preview.skipped.map((item, index) => <li key={index}>Dòng {item.row} · {item.message}</li>)}
        </ul></details>}
      </section>}
      {!metadataBook && preview && <section className="curriculum-preview">
        <h3>Xem trước · {preview.title}</h3>
        <ul>{Object.entries(groupNames).map(([key, name]) => <li key={key}>
          {name} · Thêm {preview.counts[key].added}, cập nhật {preview.counts[key].updated}
        </li>)}</ul>
        {!!preview.additions.length && <details><summary>Xem các mục mới</summary>
          <ul>{preview.additions.map(item => <li key={item.sheet + '/' + item.code}>
            {groupNames[item.sheet]} · {item.name}
          </li>)}</ul>
        </details>}
        {!!preview.changes.length && <ul aria-label="Các thay đổi khi nhập">{preview.changes.map((change, index) => <li key={index}>
          <strong>{groupNames[change.sheet]} · {fieldNames[change.column]}</strong>
          {change.column === 'image_key' ? <span>{change.before === change.after ? 'Giữ ảnh hiện tại' : 'Cập nhật ảnh'}</span>
            : change.column.endsWith('_code') ? <span>Cập nhật liên kết</span>
              : pdfCropFields.includes(change.column) || ['pdf_sha256', 'pdf_source_sha256'].includes(change.column) ? <span>Cập nhật thông tin nguồn ảnh</span>
                : <span>{change.before || 'Trống'} → {change.after}</span>}
        </li>)}</ul>}
      </section>}
      {error && (isRecoverableReadError(error) || unconfirmed
        ? <p className="ui-feedback" data-tone="warning" role="alert">{actionErrorMessage(error)}
            {unconfirmed && <> <a href={location.href} target="_blank" rel="noopener">Kiểm tra giáo trình trong tab khác</a></>}
          </p>
        : <ValidationDialog error={error} onDismiss={() => setError(null)} />)}
      <div className="create-actions">
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>Hủy</button>
        <button className="button primary" disabled={!file || busy || unconfirmed || metadataBook && preview && !preview.changes.length}>
          {busy ? 'Đang xử lý…' : preview ? metadataBook ? 'Xác nhận cập nhật' : 'Xác nhận nhập' : 'Xem trước'}
        </button>
        {!metadataBook && preview && <button className="button secondary" value="pdf" disabled={busy || unconfirmed}>Xác nhận nhập và tìm ảnh PDF</button>}
      </div>
    </form>
  </CurriculumDialog>
}

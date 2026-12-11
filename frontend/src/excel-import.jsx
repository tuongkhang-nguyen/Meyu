import React, { useEffect, useId, useRef, useState } from 'react'
import { Icon } from './art.jsx'
import { useNavigationGuard, useRouteUrl } from './navigation.js'
import { maxLessonCards, wordKey } from './lesson.js'
import { Picture } from './play.jsx'
import { fetchJson, isJsonObject, messageFor } from './room.js'

const endpoint = '/api/lessons'
const template = '/Mau_nhap_tu_vung_Meyu.xlsx'
const fields = [
  ['word', 'Từ tiếng Anh', 100],
  ['meaning', 'Nghĩa tiếng Việt', 160],
  ['readPrompt', 'Câu cô đọc qua Meet', 240],
]

function validateRows(rows, cards, skipped) {
  const used = new Set(cards.map(card => wordKey(card.word)))
  let capacity = maxLessonCards - cards.length
  return rows.map(row => {
    const values = Object.fromEntries(fields.map(([field]) => [field, row[field].trim().normalize('NFC')]))
    const key = wordKey(values.word)
    if (skipped[row.number]) return { ...row, skipped: true, errors: [] }
    const errors = []
    if (!key) errors.push('Thiếu từ tiếng Anh')
    else if (used.has(key)) errors.push('Từ bị trùng')
    for (const [field, label, max] of fields) {
      if (values[field].length > max) errors.push(label + ' dài quá ' + max + ' ký tự')
      if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(values[field])) {
        errors.push(label + ' có ký tự xuống dòng hoặc ký tự điều khiển')
      }
    }
    if (capacity <= 0) errors.push(`Vượt giới hạn ${maxLessonCards} thẻ của bài`)
    if (errors.length === 0) {
      capacity--
      used.add(key)
    }
    return { ...row, values, key, errors }
  })
}

export function ExcelImport({ cards, disabled, onImport }) {
  const titleId = useId()
  const dialog = useRef(null)
  const request = useRef(null)
  const [filename, setFilename] = useState('')
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [skipped, setSkipped] = useState({})
  const [suggestions, setSuggestions] = useState({})
  const [confirmed, setConfirmed] = useState({})
  const routeUrl = useRouteUrl()
  useNavigationGuard(Boolean(filename || pending || rows.length))
  useEffect(() => { if (dialog.current?.open) dialog.current.close() }, [routeUrl])
  const preview = validateRows(rows, cards, skipped)
  const valid = preview.filter(row => !row.skipped && row.errors.length === 0)
  const suggestionWords = JSON.stringify(valid.map(row => row.key))

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (suggestionWords === '[]') return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const pictures = await fetchJson(endpoint + '/picture-suggestions', { words: JSON.parse(suggestionWords) }, controller.signal,
          undefined, { readOnly: true, expected: isJsonObject })
        if (!controller.signal.aborted) setSuggestions(pictures)
      } catch {
        if (!controller.signal.aborted) setSuggestions({})
      }
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [suggestionWords])

  function reset() {
    request.current?.abort()
    request.current = null
    setPending(false)
    setFilename('')
    setRows([])
    setError('')
    setSkipped({})
    setSuggestions({})
    setConfirmed({})
  }

  async function chooseFile(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    reset()
    setFilename(file.name)
    if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
      setError(messageFor(/\.xlsx$/i.test(file.name) ? 'EXCEL_TOO_LARGE' : 'EXCEL_FORMAT'))
      return
    }
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    try {
      const body = new FormData()
      body.append('workbook', file)
      const data = await fetchJson(endpoint + '/excel', body, controller.signal, undefined, { readOnly: true, expected: Array.isArray })
      if (!controller.signal.aborted) setRows(data)
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message)
    } finally {
      if (request.current === controller) {
        request.current = null
        setPending(false)
      }
    }
  }

  function add() {
    if (!valid.length) return
    const imported = valid.map(row => ({
      ...row.values,
      picture: confirmed[row.number] === row.key && Object.hasOwn(suggestions, row.key) ? suggestions[row.key] : null,
    }))
    const name = filename.replace(/\.xlsx$/i, '').replace(/_/g, ' ').trim().slice(0, 100)
    dialog.current.close()
    onImport(imported, name)
  }

  return <>
    <button type="button" className="button secondary" disabled={disabled} onClick={() => dialog.current.showModal()}>
      <Icon name="plus" /> Nhập từ Excel
    </button>
    <dialog ref={dialog} className="close-room-dialog excel-import" aria-labelledby={titleId} onClose={reset}>
      <h2 id={titleId}>Nhập từ Excel</h2>
      <p>Chọn file .xlsx rồi kiểm tra các dòng trong tab Tu_vung.</p>
      <div className="excel-file">
        <label className="teacher-name-field">Chọn file Excel
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={chooseFile} />
        </label>
        <a className="button quiet" href={template} download>Tải mẫu Excel</a>
      </div>
      {pending && <p role="status">Đang đọc file…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {preview.length > 0 && <>
        <h3>Xem trước</h3>
        <p className="excel-filename">{filename}</p>
        <p role="status">{valid.length} thẻ hợp lệ · {preview.length - valid.length} dòng sẽ bỏ qua</p>
        <div className="excel-table" role="region" aria-label="Xem trước từ vựng Excel" tabIndex={0}>
          <table>
            <thead><tr><th scope="col">Dòng</th>{fields.map(([field, label]) => <th key={field} scope="col">{label}</th>)}
              <th scope="col">Xử lý</th></tr></thead>
            <tbody>{preview.map(row => <tr key={row.number} data-valid={!row.skipped && row.errors.length === 0}>
              <th scope="row">{row.number}</th>
              {fields.map(([field, label]) => <td key={field}><input aria-label={label + ' · Dòng ' + row.number}
                value={row[field]} disabled={row.skipped} onChange={event => setRows(current => current.map(item =>
                  item.number === row.number ? { ...item, [field]: event.target.value } : item))} /></td>)}
              <td>
                {row.errors.length > 0 && <p className="excel-row-error">Dòng {row.number} · {row.errors.join(' · ')}</p>}
                <label className="excel-checkbox">
                  <input type="checkbox" aria-label={'Bỏ qua dòng ' + row.number} checked={row.skipped ?? false}
                    onChange={event => setSkipped(current => ({ ...current, [row.number]: event.target.checked }))} /> Bỏ qua
                </label>
                {!row.skipped && !row.errors.length && Object.hasOwn(suggestions, row.key) &&
                  <label className="excel-checkbox excel-image">
                    <input type="checkbox" aria-label={'Dùng lại hình · Dòng ' + row.number} checked={confirmed[row.number] === row.key}
                      onChange={event => setConfirmed(current => ({ ...current, [row.number]: event.target.checked ? row.key : null }))} />
                    <span><Picture picture={suggestions[row.key]} imageRoot={endpoint + '/images/'} label={'Hình của ' + row.values.word} /></span>
                    Dùng lại hình
                  </label>}
              </td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
      <div className="create-actions">
        <button type="button" className="button quiet" onClick={() => dialog.current.close()}>Hủy</button>
        <button type="button" className="button primary" disabled={pending || !valid.length} onClick={add}>Thêm vào bản nháp</button>
      </div>
    </dialog>
  </>
}

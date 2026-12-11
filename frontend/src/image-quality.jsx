import React, { useEffect, useMemo, useState } from 'react'
import { assetUrl, codeOf, curriculumApi, labelOf } from './curriculum-data.js'
import { actionErrorMessage, fetchJson } from './room.js'
import { LoadingState } from './loading-state.jsx'
import { batches, imageQuality, qualityCounts, qualityForRow, qualityLabels, qualityMatches, qualityRows } from './image-quality.js'
import { hasRecoveryCrop, recoveryBatches } from './image-recovery.js'
import './image-quality.css'

// Teacher-only preview: reuse the already loaded image rather than fetching it again.
export function useImageQualityPreview(src) {
  const [result, setResult] = useState(null)
  return {
    result: result?.src === src ? result : null,
    onSourceStatus: info => setResult({ ...info, src }),
  }
}

export function ImageQualityHint({ result, missing = false, unresolved = false }) {
  if (missing) return <small className="image-quality-hint" data-quality="missing">Chưa có ảnh riêng</small>
  if (unresolved) return <small className="image-quality-hint">Chưa xác định được ảnh đã gắn</small>
  if (!result) return null
  if (result.status === 'UNREADABLE') return <small className="image-quality-hint" data-quality="broken">Không tải được ảnh gốc</small>
  if (imageQuality(result.width, result.height) !== 'low') return null
  return <small className="image-quality-hint" data-quality="low">{result.width} × {result.height}px · Độ phân giải thấp</small>
}

async function scanImages(rows, signal) {
  const assets = new Map(), metadata = new Map()
  for (const keys of batches(rows.map(row => row.fields.image_key), 50)) {
    const query = new URLSearchParams(keys.map(key => ['keys', key]))
    const items = await fetchJson(curriculumApi + '/images?' + query, undefined, signal, undefined, { expected: Array.isArray })
    for (const item of items) assets.set(item.key, item)
  }
  for (const ids of batches([...assets.values()].map(asset => asset.id), 40)) {
    const query = new URLSearchParams(ids.map(id => ['ids', id]))
    const items = await fetchJson('/api/lessons/images/metadata?' + query, undefined, signal, undefined,
      { expected: data => data && typeof data === 'object' && !Array.isArray(data) })
    for (const [id, info] of Object.entries(items)) metadata.set(id, info)
  }
  return rows.map(row => ({ row, ...qualityForRow(row, assets, metadata) }))
}

export function ImageQualityPanel({ book, unit, lesson, disabled, onEdit, onRecover }) {
  const [open, setOpen] = useState(false)
  return <section className="panel image-quality-panel">
    <div className="image-quality-heading">
      <div><h2>Chất lượng hình ảnh</h2><p>Kiểm tra độ phân giải ảnh từ vựng trong {lesson ? 'bài học' : unit ? 'Unit' : 'giáo trình'} này.</p></div>
      <button type="button" className="button secondary" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? 'Thu gọn' : 'Kiểm tra ảnh'}</button>
    </div>
    {open && <QualityResults {...{ book, unit, lesson, disabled, onEdit, onRecover }} />}
  </section>
}

function QualityResults({ book, unit, lesson, disabled, onEdit, onRecover }) {
  const rows = useMemo(() => qualityRows(book, unit, lesson), [book, unit, lesson])
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const [filter, setFilter] = useState('attention')
  const [page, setPage] = useState(0)
  const [recoverLow, setRecoverLow] = useState(true)
  const [recoverMissing, setRecoverMissing] = useState(true)
  const [batchIndex, setBatchIndex] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    scanImages(rows, controller.signal).then(items => {
      if (!controller.signal.aborted) setResult({ rows, attempt, items })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ rows, attempt, error })
    })
    return () => controller.abort()
  }, [rows, attempt])
  const current = result?.rows === rows && result.attempt === attempt ? result : null
  if (!current) return <LoadingState>Đang kiểm tra chất lượng ảnh…</LoadingState>
  if (current.error) return <div><p role="alert" className="ui-feedback" data-tone="warning">Chưa kiểm tra được ảnh. {actionErrorMessage(current.error)}</p>
    <button type="button" className="button secondary" onClick={() => setAttempt(value => value + 1)}>Thử lại</button></div>
  const items = current.items, counts = qualityCounts(items)
  const recovery = recoveryBatches(items, recoverLow, recoverMissing)
  const batch = recovery[Math.min(batchIndex, Math.max(0, recovery.length - 1))] ?? []
  const matching = items.filter(item => qualityMatches(item.quality, filter))
  const pageSize = 20, pages = Math.ceil(matching.length / pageSize), visiblePage = Math.max(0, Math.min(page, pages - 1))
  return <>
    <p className="image-quality-note">Đánh giá theo số pixel, không đo độ sắc nét thực tế. Ảnh lỗi phát hiện qua metadata hoặc khi tải ảnh gốc.</p>
    <div className="image-quality-stats" aria-label="Thống kê chất lượng ảnh">
      {[[items.length, 'Từ vựng'], [counts.low, 'Độ phân giải thấp'], [counts.missing + counts.broken, 'Thiếu / lỗi ảnh']].map(([count, label]) =>
        <div key={label}><strong>{count}</strong><small>{label}</small></div>)}
    </div>
    <div className="image-quality-toolbar">
      <label>Chất lượng ảnh<select value={filter} onChange={event => { setFilter(event.target.value); setPage(0) }}>
        <option value="attention">Cần cải thiện ({counts.low + counts.missing + counts.broken})</option>
        <option value="">Tất cả ({items.length})</option>
        {Object.entries(qualityLabels).map(([key, label]) => <option key={key} value={key}>{label} ({counts[key]})</option>)}
      </select></label>
      <button type="button" className="button quiet" onClick={() => setAttempt(value => value + 1)}>Kiểm tra lại</button>
    </div>
    {onRecover && <details className="image-recovery-options">
      <summary>Nâng cấp ảnh từ PDF</summary>
      <p className="image-quality-note">Chọn ảnh cần xử lý trong phạm vi đang xem. Mỗi đợt tối đa 20 từ; ảnh cũ chỉ thay khi cô xác nhận.</p>
      <label><input type="checkbox" checked={recoverLow} onChange={event => { setRecoverLow(event.target.checked); setBatchIndex(0) }} /> Ảnh độ phân giải thấp</label>
      <label><input type="checkbox" checked={recoverMissing} onChange={event => { setRecoverMissing(event.target.checked); setBatchIndex(0) }} /> Thiếu hoặc lỗi ảnh</label>
      {recovery.length > 1 && <label>Đợt xử lý<select value={Math.min(batchIndex, recovery.length - 1)} onChange={event => setBatchIndex(Number(event.target.value))}>
        {recovery.map((group, index) => <option key={index} value={index}>Đợt {index + 1} · {group.length} từ</option>)}
      </select></label>}
      <small>{recovery.reduce((sum, group) => sum + group.length, 0)} từ cần cải thiện · Đợt này: {batch.length} từ, {batch.filter(item => hasRecoveryCrop(item.row)).length} có tọa độ crop.</small>
      <button type="button" className="button primary" disabled={disabled || !batch.length} onClick={() => onRecover(batch)}>Nâng cấp {batch.length} ảnh từ PDF</button>
    </details>}
    {!matching.length ? <p>Không có từ vựng thuộc nhóm này.</p> : <ul className="image-quality-list" aria-label="Kết quả kiểm tra ảnh">
      {matching.slice(visiblePage * pageSize, (visiblePage + 1) * pageSize).map(item => <QualityRow key={codeOf('Vocabulary', item.row)} item={item} disabled={disabled} onEdit={onEdit} />)}
    </ul>}
    {pages > 1 && <nav className="image-quality-toolbar" aria-label="Trang kiểm tra ảnh">
      <button type="button" className="button quiet" disabled={!visiblePage} onClick={() => setPage(visiblePage - 1)}>Trang trước</button>
      <span>{visiblePage + 1}/{pages}</span>
      <button type="button" className="button quiet" disabled={visiblePage + 1 >= pages} onClick={() => setPage(visiblePage + 1)}>Trang sau</button>
    </nav>}
  </>
}

function QualityRow({ item, disabled, onEdit }) {
  const { row, quality, asset, width, height, bytes } = item
  const label = labelOf(row)
  return <li><div><strong>{label}</strong><small className="image-quality-hint" data-quality={quality}>
    {width && height ? `${width} × ${height}px · ` : ''}{qualityLabels[quality]}
    {Number.isFinite(bytes) ? ` · ${Math.ceil(bytes / 1024)} KB` : ''}
  </small></div><div className="image-quality-row-actions">
    {asset && quality !== 'missing' && <a className="button quiet" href={assetUrl(asset)} target="_blank" rel="noopener noreferrer" aria-label={'Xem ảnh gốc · ' + label}>Xem ảnh</a>}
    <button type="button" className="button secondary" disabled={disabled} aria-label={(quality === 'missing' ? 'Thêm ảnh · ' : 'Thay ảnh · ') + label}
      onClick={() => onEdit(row, asset)}>{quality === 'missing' ? 'Thêm ảnh' : 'Thay ảnh'}</button>
  </div></li>
}

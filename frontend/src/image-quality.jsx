import { base } from './base.js'
import React, { useEffect, useMemo, useState } from 'react'
import { assetUrl, codeOf, curriculumApi, labelOf } from './curriculum-data.js'
import { actionErrorMessage, fetchJson } from './room.js'
import { batches, imageQuality, qualityCounts, qualityForRow, qualityLabels, qualityRows } from './image-quality.js'
import { recoveryTargets } from './image-recovery.js'
import './image-quality.css'

const pageSize = 20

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
    const items = await fetchJson(base + '/api/lessons/images/metadata?' + query, undefined, signal, undefined,
      { expected: data => data && typeof data === 'object' && !Array.isArray(data) })
    for (const [id, info] of Object.entries(items)) metadata.set(id, info)
  }
  return rows.map(row => ({ row, ...qualityForRow(row, assets, metadata) }))
}

/** Checks the pictures of an open Unit by itself and only speaks up when some are missing or blurry. */
export function ImageQualityPanel({ book, unit, lesson, disabled, onEdit, onRecover }) {
  const rows = useMemo(() => qualityRows(book, unit, lesson), [book, unit, lesson])
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const [page, setPage] = useState(0)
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
  if (!current) return null
  if (current.error) return <section className="panel image-quality-panel"><div className="image-quality-heading">
    <p role="status">Chưa kiểm tra được ảnh. {actionErrorMessage(current.error)}</p>
    <button type="button" className="button secondary" onClick={() => setAttempt(value => value + 1)}>Thử lại</button></div></section>
  const problems = recoveryTargets(current.items)
  if (!problems.length) return null
  const counts = qualityCounts(problems)
  const pages = Math.ceil(problems.length / pageSize), visiblePage = Math.min(page, pages - 1)
  return <section className="panel image-quality-panel">
    <div className="image-quality-heading">
      <div><h2>{problems.length} từ cần sửa ảnh</h2>
        <p role="status">{[[counts.missing, 'chưa có ảnh'], [counts.low, 'ảnh mờ'], [counts.broken, 'ảnh lỗi']].filter(([count]) => count)
          .map(([count, label]) => count + ' ' + label).join(' · ')}</p></div>
      <button type="button" className="button primary" disabled={disabled} onClick={() => onRecover(problems)}>Sửa các ảnh này</button>
    </div>
    <details><summary>Xem từng từ</summary>
      <ul className="image-quality-list" aria-label="Các từ cần sửa ảnh">
        {problems.slice(visiblePage * pageSize, (visiblePage + 1) * pageSize).map(item => <QualityRow key={codeOf('Vocabulary', item.row)} item={item} disabled={disabled} onEdit={onEdit} />)}
      </ul>
      {pages > 1 && <nav className="image-quality-toolbar" aria-label="Trang kiểm tra ảnh">
        <button type="button" className="button quiet" disabled={!visiblePage} onClick={() => setPage(visiblePage - 1)}>Trang trước</button>
        <span>{visiblePage + 1}/{pages}</span>
        <button type="button" className="button quiet" disabled={visiblePage + 1 >= pages} onClick={() => setPage(visiblePage + 1)}>Trang sau</button>
      </nav>}
    </details>
  </section>
}

function QualityRow({ item, disabled, onEdit }) {
  const { row, quality, asset, width, height } = item
  const label = labelOf(row)
  return <li><div><strong>{label}</strong><small className="image-quality-hint" data-quality={quality}>
    {width && height ? `${width} × ${height}px · ` : ''}{qualityLabels[quality]}
  </small></div><div className="image-quality-row-actions">
    {asset && quality !== 'missing' && <a className="button quiet" href={assetUrl(asset)} target="_blank" rel="noopener noreferrer" aria-label={'Xem ảnh gốc · ' + label}>Xem ảnh</a>}
    <button type="button" className="button secondary" disabled={disabled} aria-label={(quality === 'missing' ? 'Thêm ảnh · ' : 'Thay ảnh · ') + label}
      onClick={() => onEdit(row, asset)}>{quality === 'missing' ? 'Thêm ảnh' : 'Thay ảnh'}</button>
  </div></li>
}

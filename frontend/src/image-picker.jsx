import React, { useState } from 'react'
import { LoadingState } from './loading-state.jsx'
import { CardImage } from './card-image.jsx'
import { assetUrl } from './curriculum-data.js'
import './image-picker.css'

export function ImagePicker({ assets, value, busy, error, onRetry, onUse, onCancel }) {
  const [query, setQuery] = useState('')
  const [choice, setChoice] = useState(null)
  const selectedKey = choice ?? value
  const term = query.trim().toLocaleLowerCase('vi')
  const matching = assets?.filter(asset => [asset.name, asset.tags].join(' ').toLocaleLowerCase('vi').includes(term))
  const selected = assets?.find(asset => asset.key === selectedKey)

  return <div className="shared-image-picker" role="group" aria-label="Kho ảnh">
    <label>Tìm ảnh<input type="search" value={query} disabled={busy} onChange={event => setQuery(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }} /></label>
    <div className="study-image-summary">
      {matching && <span>{matching.length} / {assets.length} ảnh</span>}
      {query && <button type="button" className="button quiet" disabled={busy} onClick={() => setQuery('')}>Xóa tìm kiếm</button>}
      {selected && <span className="study-image-selected">Đã chọn: {selected.name || 'Ảnh trong kho'}</span>}
    </div>
    <div className="shared-image-results">
      {error ? <><p role="alert">{error}</p>{onRetry && <button type="button" className="button secondary"
        onClick={onRetry}>Thử tải lại kho ảnh</button>}</> : !matching ? <LoadingState variant="images">Đang tải kho ảnh…</LoadingState> : !matching.length
        ? <p role="status">{assets.length ? 'Không tìm thấy ảnh.' : 'Kho ảnh chưa có ảnh.'}</p>
        : <div className="shared-image-grid">
          {matching.map((asset, index) => {
            const label = asset.name?.trim() ?? ''
            const name = /\.(png|jpe?g|webp|gif|svg|bmp|avif|heic)$/i.test(label) ? '' : label
            return <button key={asset.key} type="button" className="button quiet shared-image-option" disabled={busy}
              aria-pressed={asset.key === selectedKey} aria-label={name || 'Ảnh ' + (index + 1)}
              onClick={() => setChoice(asset.key)}>
              <span className="shared-image-thumb"><CardImage src={assetUrl(asset)} loading="lazy" /></span>
              <span className="shared-image-name" title={name || undefined}>{name}</span>
            </button>
          })}
        </div>}
    </div>
    <div className="create-actions">
      <button type="button" className="button quiet" disabled={busy} onClick={onCancel}>Hủy</button>
      <button type="button" className="button primary" disabled={!selected || busy} onClick={() => onUse(selected)}>Sử dụng ảnh</button>
    </div>
  </div>
}

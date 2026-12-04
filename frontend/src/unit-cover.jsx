import React, { useState } from 'react'
import { assetUrl } from './curriculum-data.js'
import { unitNumber } from './unit-collection.js'

const palettes = ['leaf', 'sky', 'orange', 'gold', 'violet', 'rose', 'mint']

export function UnitCover({ fields, asset, badge = false }) {
  const src = asset?.id ? assetUrl(asset) : ''
  const [failedSrc, setFailedSrc] = useState(null)
  const number = unitNumber(fields.unit_number)
  const valid = number != null
  const starter = fields.unit_type === 'STARTER'
  const palette = starter || !valid || number === 0 ? 'mint' : palettes[Math.floor((number - 1) / 3) % palettes.length]
  const title = fields.title?.trim() || 'Chủ đề mới'
  const topic = fields.topic?.trim()
  const manual = src && src !== failedSrc

  if (badge) return <span className="unit-cover unit-cover-badge" aria-hidden="true" data-tone={palette}>
    {starter ? 'Starter' : valid ? number : '–'}
  </span>
  return <span className="unit-cover" aria-hidden="true" data-tone={palette} data-cover={manual ? 'manual' : 'automatic'}>
    {manual ? <img src={src} alt="" loading="lazy" draggable="false" onError={() => setFailedSrc(src)} />
      : <span className="unit-cover-art">
        <span className="unit-cover-number" data-word={starter || !valid || number > 999 || undefined}>
          {starter ? 'Starter' : valid ? <><small>UNIT</small>{number}</> : 'Chủ đề'}
        </span>
        <span className="unit-cover-copy">
          <strong>{title}</strong>
          {topic && topic !== title && <small>{topic}</small>}
        </span>
      </span>}
  </span>
}

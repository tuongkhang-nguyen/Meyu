import React, { useState } from 'react'
import { imageRenderLimits } from './image-rendering.js'

const defaultImage = '/art/default-card.svg'

export function CardImage(props) {
  return <CardImageSource key={props.src || ''} {...props} />
}

function CardImageSource({ src, alt = '', className, loading, showStatus = false, missingLabel, limitUpscale = false, renderPolicy, onSourceStatus }) {
  const [failed, setFailed] = useState(false)
  const [exhausted, setExhausted] = useState(false)
  const [loaded, setLoaded] = useState('')
  const [size, setSize] = useState(null)
  const fallback = !src || failed
  const actual = fallback ? defaultImage : src
  const policy = limitUpscale ? 'strict' : renderPolicy
  const limits = !fallback && size && imageRenderLimits(size.width, size.height, policy)
  const sourceSize = policy === 'strict' && limits
  const balancedSize = policy === 'balanced' && limits
  return <>
    <img key={actual} className={className} src={actual} alt={alt}
      width="96" height="96" loading={loading} draggable="false" data-default-image={fallback || undefined}
      data-meyu-image-pending={loading === 'lazy' && loaded !== actual && !exhausted || undefined}
      data-meyu-image-exhausted={exhausted || undefined}
      data-learning-image={policy || undefined}
      data-source-sized={Boolean(sourceSize) || undefined}
      style={sourceSize ? { '--source-width': sourceSize.width + 'px', '--source-height': sourceSize.height + 'px' }
        : balancedSize ? { '--learning-image-width': balancedSize.width + 'px' } : undefined}
      onLoad={event => {
        setLoaded(actual)
        if (!fallback && (policy || onSourceStatus)) {
          const { naturalWidth, naturalHeight } = event.currentTarget
          if (policy) setSize({ width: naturalWidth, height: naturalHeight })
          onSourceStatus?.({ status: 'AVAILABLE', width: naturalWidth, height: naturalHeight })
        }
      }}
      onError={() => { if (actual === defaultImage) setExhausted(true); else { setFailed(true); onSourceStatus?.({ status: 'UNREADABLE' }) } }} />
    {showStatus && <small>{exhausted ? 'Chưa tải được ảnh' : fallback ? missingLabel ?? 'Ảnh mặc định' : 'Ảnh thật'}</small>}
  </>
}

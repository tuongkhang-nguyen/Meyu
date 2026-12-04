import React, { useState } from 'react'

const defaultImage = '/art/default-card.svg'

export function CardImage({ src, alt = '', className, loading, showStatus = false, missingLabel, limitUpscale = false }) {
  const [failedSrc, setFailedSrc] = useState('')
  const [size, setSize] = useState(null)
  const fallback = !src || failedSrc === src
  const sourceSize = !fallback && limitUpscale && size?.src === src ? size : null
  return <>
    <img className={className} src={fallback ? defaultImage : src} alt={alt}
      width="96" height="96" loading={loading} draggable="false" data-default-image={fallback || undefined}
      data-source-sized={Boolean(sourceSize) || undefined}
      style={sourceSize ? { '--source-width': sourceSize.width + 'px', '--source-height': sourceSize.height + 'px' } : undefined}
      onLoad={limitUpscale && !fallback ? event => {
        const { naturalWidth, naturalHeight } = event.currentTarget
        setSize({ src, width: naturalWidth * 1.5, height: naturalHeight * 1.5 })
      } : undefined}
      onError={fallback || src === defaultImage ? undefined : () => setFailedSrc(src)} />
    {showStatus && <small>{fallback ? missingLabel ?? 'Ảnh mặc định' : 'Ảnh thật'}</small>}
  </>
}

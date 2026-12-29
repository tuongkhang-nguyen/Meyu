import { base } from './base.js'
import React, { useState } from 'react'
import { Icon } from './art.jsx'
import { imageRenderLimits } from './image-rendering.js'
import { nearestObject } from './playground-scene.js'

export function boundsStyle({ x, y, width, height }) {
  return { left: x * 100 + '%', top: y * 100 + '%', width: width * 100 + '%', height: height * 100 + '%' }
}

function within(inner, outer) {
  return boundsStyle({ x: (inner.x - outer.x) / outer.width, y: (inner.y - outer.y) / outer.height,
    width: inner.width / outer.width, height: inner.height / outer.height })
}

export function SceneObjects({ scene, className, objectClass, exhibitClass, style, selectedId, correctId, wrongId,
  checkingId, feedbackMotion, neutralLabels = false, disabled = false, readOnly = false, onSelect, onImageFailure,
  unavailableImages, onAssetFailure, imageRoot = base + '/api/lessons/images/' }) {
  const [failedAssets, setFailedAssets] = useState(() => new Set())
  function selectNearby(event) {
    if (event.target.closest('button')) return
    const boxes = Array.from(event.currentTarget.querySelectorAll('button:not(:disabled)'), button => {
      const { left, right, top, bottom } = button.getBoundingClientRect()
      return { id: button.dataset.object, left, right, top, bottom }
    })
    const id = nearestObject(event.clientX, event.clientY, boxes)
    if (id) onSelect?.(id)
  }
  return <div key={scene.id ?? (scene.seed + ':' + scene.requestedCount)} className={className}
    onClick={readOnly || disabled ? undefined : selectNearby}
    style={style} data-checking={Boolean(checkingId) || undefined} data-correction={Boolean(correctId && wrongId && !readOnly) || undefined}>
    {scene.objects.map((object, index) => {
      const selected = object.id === selectedId
      const label = neutralLabels ? `Đồ vật ${index + 1}` : object.word
      const feedback = object.id === correctId ? 'correct' : object.id === wrongId ? 'wrong' : undefined
      const checking = object.id === checkingId
      const missing = unavailableImages?.includes(object.imageId)
      const asset = object.asset && !failedAssets.has(object.asset) ? object.asset : null
      const cutout = Boolean(asset || object.transparent)
      const mode = object.renderMode && (cutout ? object.renderMode : 'FRAMED_OBJECT')
      const picture = <span className={exhibitClass} data-cutout={cutout || undefined}
        style={object.visualBounds && { ...within(object.visualBounds, object.bounds),
          '--frame-inset': object.frameInset == null ? undefined : object.frameInset * 100 + '%' }}
        data-motion={feedbackMotion && selected ? feedback : feedbackMotion === 'wrong' && feedback === 'correct' ? 'correction' : undefined}>
        {!missing && <img key={asset ?? object.imageId ?? object.src}
          src={object.src ?? (imageRoot + (asset ? 'objects/' + encodeURIComponent(asset) : encodeURIComponent(object.imageId)))}
          alt="" draggable="false" decoding="async" data-learning-image="geometry" data-small-image={object.lowResolution || undefined}
          style={object.imageBounds && cutout ? within(object.imageBounds, object.visualBounds) : undefined}
          onLoad={asset ? event => {
            const image = event.currentTarget
            const limits = imageRenderLimits(image.naturalWidth, image.naturalHeight, 'strict')
            if (limits) {
              image.style.setProperty('--cutout-width', limits.width + 'px')
              image.style.setProperty('--cutout-height', limits.height + 'px')
            }
          } : undefined}
          onError={() => {
            if (asset) {
              setFailedAssets(previous => new Set([...previous, asset]))
              onAssetFailure?.(asset)
            } else onImageFailure?.(object.imageId)
          }} />}
        {feedback && <span className="find-result-icon" aria-hidden="true">
          <Icon name={feedback === 'correct' ? 'check' : 'close'} size={23} />
        </span>}
        {selected && feedbackMotion === 'correct' && <span className="find-celebration" aria-hidden="true">
          {Array.from({ length: 8 }, (_, index) => <i key={index} style={{ '--ray': index * 45 + 'deg' }} />)}
        </span>}
      </span>
      const attributes = {
        'data-pointer-target': 'object:' + object.id, 'data-pointer-art': '',
        className: objectClass, style: boundsStyle(object.bounds), 'data-object': object.id,
        'data-selected': selected || undefined, 'data-checking': checking || undefined, 'data-feedback': feedback,
        'data-render-mode': mode, 'data-anchor': object.alignment, 'aria-label': label, lang: neutralLabels ? 'vi' : 'en',
        'data-zone-id': object.zoneId, 'data-slot-id': object.slotId,
        'aria-description': feedback === 'correct' ? 'Đáp án đúng' : feedback === 'wrong' ? 'Chưa đúng' : checking ? 'Đang kiểm tra' : undefined,
      }
      return readOnly
        ? <div key={object.id} {...attributes} role="img">{picture}</div>
        : <button key={object.id} type="button" {...attributes} disabled={disabled || missing} aria-pressed={selected}
          onClick={() => onSelect?.(object.id)}>{picture}</button>
    })}
  </div>
}

import { base } from './base.js'
import React, { useEffect, useRef, useState } from 'react'
import { Icon } from './art.jsx'
import { CardImage } from './card-image.jsx'
import { Picture } from './play.jsx'
import { fetchJson } from './room.js'
import { LoadingState } from './loading-state.jsx'
import { ErrorState } from './error-state.jsx'

export function CatalogSearch({ label, value, onChange }) {
  return <label className="catalog-search ui-field">{label}
    <input type="search" value={value} onChange={event => onChange(event.target.value)} />
  </label>
}

export function CatalogStatus({ children, loading, error, onRetry, page, variant = 'inline' }) {
  if (page && error) return <ErrorState error={error} onRetry={onRetry} />
  if (loading && !error) return <LoadingState variant={variant}>{children}</LoadingState>
  return <div className="catalog-status ui-feedback" data-tone={error ? 'warning' : loading ? 'info' : undefined}
    role={loading ? 'status' : undefined} aria-busy={loading || undefined}>
    <span className="step-icon mint"><Icon name={error ? 'retry' : 'book'} size={22} /></span>
    <div>
      <p role={error ? 'alert' : undefined}>{error ? error.message || error : children}</p>
      {error && onRetry && <button type="button" className="button quiet compact" onClick={onRetry}>Thử tải lại</button>}
    </div>
  </div>
}

export function CatalogCover({ src, children }) {
  return <span className="catalog-cover" aria-hidden="true">
    {children ?? (src ? <CardImage loading="lazy" src={src} /> : <Icon name="book" size={40} />)}
  </span>
}

export function LessonCover({ lessonId }) {
  const cover = useRef(null)
  const [picture, setPicture] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      fetchJson(base + '/api/lessons/' + encodeURIComponent(lessonId), undefined, controller.signal)
        .then(lesson => {
          if (!controller.signal.aborted) setPicture(lesson.draft.cards.find(card => card.picture)?.picture)
        }).catch(() => {})
    }, { rootMargin: '160px' })
    observer.observe(cover.current)
    return () => { controller.abort(); observer.disconnect() }
  }, [lessonId])
  return <CatalogCover><span ref={cover} className="catalog-lesson-art">
    {picture ? <Picture picture={picture} imageRoot={base + '/api/lessons/images/'} /> : <Icon name="book" size={40} />}
  </span></CatalogCover>
}

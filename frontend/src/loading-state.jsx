import React, { useEffect, useState } from 'react'
import { Animal } from './art.jsx'
import './loading-state.css'

export function LoadingSpinner() {
  return <span className="meyu-loading-spinner" aria-hidden="true" />
}

// Mount only for the lifetime of a pending operation. No delay to successful content.
export function LoadingState({ children = 'Đang tải nội dung…', variant = 'inline', student = false, count = 6 }) {
  const [visible, setVisible] = useState(false)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const show = setTimeout(() => setVisible(true), 200)
    const longer = setTimeout(() => setSlow(true), 5000)
    return () => { clearTimeout(show); clearTimeout(longer) }
  }, [])
  const skeleton = ['catalog', 'images', 'form'].includes(variant)
  return <div className="meyu-loading" data-variant={variant} data-visible={visible} data-student={student || undefined}
    aria-busy="true">
    <div className="meyu-loading-content">
      {student && <Animal animal="duck" className="meyu-loading-animal" />}
      <div className="meyu-loading-message" role="status"><LoadingSpinner />
        <span>{visible ? children : null}{slow && <small>{student ? 'Mình chờ thêm một chút nhé!' : 'MeYu đang cần thêm thời gian để tải nội dung.'}</small>}</span>
      </div>
      {skeleton && <div aria-hidden="true" className={variant === 'catalog' ? 'catalog-grid' : variant === 'images' ? 'shared-image-grid' : 'meyu-loading-fields'}>
        {Array.from({ length: variant === 'form' ? 4 : count }, (_, i) => <div key={i} className={'meyu-skeleton-card' + (variant === 'catalog' ? ' panel catalog-card' : '')}>
          {variant !== 'form' && <span className="meyu-skeleton meyu-skeleton-cover" />}
          <span className="meyu-skeleton meyu-skeleton-line" /><span className="meyu-skeleton meyu-skeleton-line short" />
        </div>)}
      </div>}
    </div>
  </div>
}

export function PendingLabel({ pending, label, children }) {
  return <span className="meyu-pending-label" data-pending={Boolean(pending)}>
    <span className="meyu-pending-reserve" aria-hidden={pending || undefined}>{children}</span>
    <span className="meyu-pending-active" aria-hidden={!pending || undefined}><LoadingSpinner />{label}</span>
  </span>
}

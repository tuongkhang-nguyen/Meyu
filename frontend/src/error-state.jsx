import { base } from './base.js'
import React from 'react'
import { Icon } from './art.jsx'
import { messageFor } from './room.js'

export function ErrorState({ title = 'MeYu chưa tải được nội dung', description, error, onRetry,
  retryLabel = 'Thử tải lại', disabled, home, children }) {
  return <section className="ui-feedback workspace-error" data-tone="warning" aria-label={title}>
    {children ?? <span className="workspace-error-icon"><Icon name="retry" size={24} /></span>}
    <div role="alert">
      <h2>{title}</h2>
      {description || error ? <p>{description ?? (error?.code ? messageFor(error.code) : error)}</p> : null}
    </div>
    <div className="workspace-error-actions">
      {onRetry && <button type="button" className="button secondary" disabled={disabled} onClick={onRetry}>{retryLabel}</button>}
      {home && <a className="button secondary" href={base + '/'}><Icon name="home" /> Về trang chủ</a>}
    </div>
  </section>
}

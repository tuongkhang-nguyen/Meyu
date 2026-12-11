import React, { useEffect, useId, useRef } from 'react'
import { messageFor } from './room.js'

export function ValidationDialog({ error, onDismiss, cards }) {
  const dialog = useRef(null)
  const titleId = useId()
  useEffect(() => {
    if (error && !dialog.current.open) dialog.current.showModal()
  }, [error])
  if (!error) return null
  const issues = error.issues ?? []

  return <dialog ref={dialog} className="close-room-dialog validation-dialog" role="alertdialog"
    aria-labelledby={titleId} onCancel={event => event.stopPropagation()} onClose={event => {
      event.stopPropagation()
      onDismiss()
    }}>
    <h2 id={titleId}>Cô kiểm tra lại</h2>
    <div role="alert">
      <p>{issues.length ? 'Cô sửa các mục dưới đây rồi thử lại nhé.' : error.message}</p>
      {!!issues.length && <ul>{issues.map((issue, index) => {
        const number = issue.cardIndex
        const word = cards?.[number]?.word?.trim()
        const card = number == null ? '' : 'Thẻ ' + (number + 1) + (word ? ' (' + word + ')' : '') + ' · '
        return <li key={index}>{issue.sheet
          ? `${issue.sheet} · dòng ${issue.row} · ${issue.column} — ${issue.message}`
          : card + messageFor(issue.code)}</li>
      })}</ul>}
    </div>
    <div className="create-actions">
      {error.code === 'STORAGE_GENERATION_CONFLICT' && <button type="button" className="button secondary"
        onClick={() => window.open(location.href, '_blank', 'noopener')}>Mở dữ liệu mới trong tab khác</button>}
      <button type="button" className="button primary" autoFocus onClick={() => dialog.current.close()}>Đã hiểu</button>
    </div>
  </dialog>
}

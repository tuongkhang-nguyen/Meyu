import { base } from './base.js'
import React, { useEffect, useState } from 'react'
import { Icon } from './art.jsx'
import { ErrorState } from './error-state.jsx'
import { LoadingState } from './loading-state.jsx'
import { useRouteUrl } from './navigation.js'
import { workspaceLinks, workspaceRoute } from './navigation-routes.js'
import { actionErrorMessage, fetchJson, messageFor } from './room.js'

function blockedReason(settings) {
  if (settings.child) return 'Trình duyệt này đang dùng phiên học sinh. Cô mở trang chủ bằng cửa sổ ẩn danh hoặc hồ sơ trình duyệt khác để bắt đầu buổi học.'
  if (settings.supportsLibrary === false) return messageFor('VOCABULARY_UNAVAILABLE')
  return settings.canUnlock === false ? messageFor('TEACHER_ACCESS_UNCONFIGURED') : null
}

// Mọi trang của cô dùng chung màn hình nhập mã này. `open` dành cho phần xem được mà không cần mã.
export function TeacherGate({ open = false, extra, children }) {
  const route = workspaceRoute(useRouteUrl())
  const label = route?.detail ? route.label : workspaceLinks.find(link => link.section === route?.section)?.label ?? 'Khu giáo viên'
  const [settings, setSettings] = useState(null)
  const [accessCode, setAccessCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [readError, setReadError] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (open || settings?.teacher) return
    const controller = new AbortController()
    async function check() {
      try {
        let current = await fetchJson(base + '/api/teacher-settings', undefined, controller.signal)
        if (!current.teacher && !current.requiresAccessCode && !blockedReason(current)) {
          await fetchJson(base + '/api/teacher-session', {}, controller.signal)
          current = { ...current, teacher: true }
        }
        if (!controller.signal.aborted) setSettings(current)
      } catch (failure) {
        if (!controller.signal.aborted) setReadError(failure)
      }
    }
    check()
    return () => controller.abort()
  }, [attempt, open])

  async function unlock(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await fetchJson(base + '/api/teacher-session', { accessCode })
      setAccessCode('')
      setSettings(current => ({ ...current, teacher: true }))
    } catch (failure) {
      setError(actionErrorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  if (open || settings?.teacher) return children
  if (readError) return <ErrorState error={readError} home onRetry={() => { setReadError(null); setAttempt(attempt + 1) }} />
  if (!settings) return <LoadingState variant="page">Đang mở {label}…</LoadingState>
  const blocked = blockedReason(settings)
  return <section className="panel teacher-gate" aria-labelledby="teacher-gate-title">
    <span className="teacher-gate-icon"><Icon name="lock" size={26} /></span>
    <h1 id="teacher-gate-title">{label}</h1>
    {blocked ? <p className="error" role="alert">{blocked}</p> : <>
      <p>Phần này dành cho giáo viên. Cô nhập mã một lần để mở tất cả các mục.</p>
      <form onSubmit={unlock}>
        <label>Mã giáo viên
          <input type="password" required autoComplete="off" value={accessCode} aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? 'teacher-gate-error' : undefined} onChange={event => setAccessCode(event.target.value)} />
        </label>
        {error && <p id="teacher-gate-error" className="error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>Xác nhận mã <Icon name="arrow" /></button>
      </form>
    </>}
    <div className="teacher-gate-links">
      {extra}
      <a className="button quiet" href={base + '/'}><Icon name="home" /> Về trang chủ</a>
    </div>
  </section>
}

import { base } from './base.js'
import React, { useEffect, useRef, useState } from 'react'
import { fetchJson } from './room.js'

const screenLabels = {
  VISIBLE: 'Đang mở trò chơi',
  BACKGROUND: 'Tab ẩn',
  STALE: 'Chưa nhận tín hiệu',
  UNKNOWN: 'Chưa nhận thông tin màn hình',
}

export function useScreenSignal({ code, gameId, enabled }) {
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    let pending = false, queued = false
    function send() {
      if (controller.signal.aborted) return
      if (pending) { queued = true; return }
      pending = true
      fetchJson(base + '/api/rooms/' + code + '/screen', {
        gameId, visible: document.visibilityState === 'visible',
      }, controller.signal).catch(() => {
        // The next update or reconnection refreshes the screen status.
      }).finally(() => {
        pending = false
        if (queued) { queued = false; send() }
      })
    }
    send()
    const heartbeat = setInterval(send, 8000)
    document.addEventListener('visibilitychange', send)
    return () => {
      controller.abort()
      clearInterval(heartbeat)
      document.removeEventListener('visibilitychange', send)
    }
  }, [code, gameId, enabled])
}

export function useScreenPolling(path, refreshKey, interval = 2200, gameId) {
  const [state, setState] = useState(null)
  const refresh = useRef(null)
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    let timer, pending = false, queued = false, previous, revision = -1, requestedRevision
    async function read() {
      clearTimeout(timer)
      if (document.hidden || controller.signal.aborted) return
      if (pending) { queued = true; return }
      pending = true
      try {
        const data = await fetchJson(path, undefined, controller.signal)
        const signature = JSON.stringify(data, (key, value) => key === 'revision' || key === 'serverTime' ? undefined
          : key === 'timing' && value ? { ...value, phase: value.serverTime < value.choicesOpenAt - 900 ? 'question'
            : value.serverTime < value.choicesOpenAt ? 'entrance' : 'choosing' } : value)
        const nextRevision = data.view?.room.revision ?? -1
        if (!controller.signal.aborted && nextRevision >= revision && (signature !== previous || nextRevision > revision)) {
          previous = signature
          revision = nextRevision
          setState({ path, gameId, data })
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          previous = undefined
          setState({ path, gameId, error: error.message })
        }
      } finally {
        pending = false
        if (!controller.signal.aborted && !document.hidden) {
          const needsRead = queued && (requestedRevision == null || revision < requestedRevision)
          queued = false
          if (needsRead) void read()
          else timer = setTimeout(read, interval)
        }
      }
    }
    refresh.current = value => {
      requestedRevision = value
      if (revision < value) void read()
    }
    document.addEventListener('visibilitychange', read)
    timer = setTimeout(read, 0)
    return () => {
      refresh.current = null
      document.removeEventListener('visibilitychange', read)
      controller.abort()
      clearTimeout(timer)
    }
  }, [path, interval, gameId])
  useEffect(() => { if (refreshKey != null) refresh.current?.(refreshKey) }, [path, gameId, refreshKey])
  return path && state?.path === path && state.gameId === gameId ? state : {}
}

export function ScreenStatus({ screen }) {
  const status = screen?.status ?? 'UNKNOWN'
  const showLabel = status === 'BACKGROUND' || status === 'STALE'
  return <span className="student-screen-status" data-status={status}
    role={showLabel ? undefined : 'img'} aria-label={showLabel ? undefined : screenLabels[status]}>
    {showLabel && screenLabels[status]}
  </span>
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { acceptSnapshot, fetchJson, RequestError } from './room.js'

const heartbeatInterval = 7000
const checkingAfter = 9000
const reconnectAfter = 20000

export function useRoom(code) {
  const [view, setView] = useState(null)
  const [error, setError] = useState(null)
  const [connection, setConnection] = useState('connecting')
  const [liveReveal, setLiveReveal] = useState(null)
  const [liveFinish, setLiveFinish] = useState(false)
  const latest = useRef(null)
  const refresh = useRef(null)
  const ready = useRef(null)
  const accept = useCallback((incoming, live = false) => {
    const previous = latest.current
    const next = acceptSnapshot(previous, incoming)
    if (next !== previous) {
      if (live && previous?.room.state === 'ROUND_OPEN' && next.room.state === 'ROUND_REVEALED' && next.round &&
          next.round.attemptId === previous.round?.attemptId) {
        setLiveReveal({ attemptId: next.round.attemptId, earnedStar: next.room.stars > previous.room.stars })
      } else if (!live || next.round?.attemptId !== previous?.round?.attemptId) {
        setLiveReveal(null)
      }
      if (!live || next.room.state !== 'FINISHED') setLiveFinish(false)
      else if (previous?.role === 'child' && next.role === 'child' && previous.room.gameId === next.room.gameId &&
          previous.room.state !== 'FINISHED') setLiveFinish(true)
      latest.current = next
      setView(next)
    }
    return next
  }, [])

  useEffect(() => {
    let stopped = false
    let socket, retry, heartbeat, checkingTimer, reconnectTimer, request, lastFrame
    let delay = 450
    let status = 'connecting'
    const endpoint = '/api/rooms/' + code

    function transition(next) {
      status = next
      setConnection(next)
    }

    function disconnect() {
      clearInterval(heartbeat)
      clearTimeout(checkingTimer)
      clearTimeout(reconnectTimer)
      if (socket) {
        socket.onclose = null
        socket.onmessage = null
        socket.close()
        socket = null
      }
    }

    function schedule() {
      disconnect()
      clearTimeout(retry)
      request?.abort()
      setLiveReveal(null)
      setLiveFinish(false)
      if (stopped || latest.current?.role === 'ended') return
      transition('reconnecting')
      if (!navigator.onLine) return
      retry = setTimeout(connect, delay)
      delay = Math.min(delay * 2, 4000)
    }

    async function connect() {
      if (stopped || latest.current?.role === 'ended') return
      clearTimeout(retry)
      disconnect()
      request?.abort()
      request = new AbortController()
      const signal = request.signal
      if (!navigator.onLine) {
        schedule()
        return
      }
      try {
        const snapshot = await fetchJson(endpoint, undefined, signal)
        if (signal.aborted || stopped || accept(snapshot).role === 'ended') return
      } catch (failure) {
        if (signal.aborted || stopped) return
        if (failure.code === 'ROOM_NOT_FOUND') {
          stopped = true
          setError(failure.code)
          return
        }
        schedule()
        return
      }

      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      socket = new WebSocket(protocol + '//' + location.host + '/ws/rooms/' + code)
      let receivedSnapshot = false
      socket.onmessage = (event) => {
        const snapshot = accept(JSON.parse(event.data), receivedSnapshot && status === 'connected')
        receivedSnapshot = true
        if (snapshot.role === 'ended') {
          disconnect()
          return
        }
        watchFrames()
        delay = 450
        transition('connected')
      }
      socket.onclose = schedule
      heartbeat = setInterval(() => {
        if (socket?.readyState !== WebSocket.OPEN) return
        const view = latest.current
        const teacherHeartbeat = status === 'connected' && Date.now() - lastFrame < checkingAfter &&
          view?.role === 'teacher' && view.room.teacherSpeaking
        socket.send(teacherHeartbeat ? 'sync-live' : 'sync')
      }, heartbeatInterval)
      watchFrames()
    }

    function watchFrames() {
      lastFrame = Date.now()
      clearTimeout(checkingTimer)
      clearTimeout(reconnectTimer)
      checkingTimer = setTimeout(() => {
        if (status === 'connected' || status === 'connecting') transition('checking')
      }, checkingAfter)
      reconnectTimer = setTimeout(schedule, reconnectAfter)
    }

    function revalidate() {
      if (!navigator.onLine || stopped || latest.current?.role === 'ended') return
      if (status !== 'reconnecting') transition('checking')
      void connect()
    }

    function resume() {
      if (status === 'connected' || socket) revalidate()
    }

    function visibilityChange() {
      if (document.visibilityState === 'visible') resume()
    }

    function pageShow(event) {
      if (event.persisted) resume()
    }

    refresh.current = revalidate
    ready.current = () => {
      if (status !== 'connected') return false
      if (Date.now() - lastFrame < checkingAfter) return true
      revalidate()
      return false
    }
    window.addEventListener('online', connect)
    window.addEventListener('offline', schedule)
    window.addEventListener('focus', resume)
    window.addEventListener('pageshow', pageShow)
    document.addEventListener('visibilitychange', visibilityChange)
    document.addEventListener('resume', resume)
    connect()
    return () => {
      stopped = true
      clearTimeout(retry)
      request?.abort()
      disconnect()
      refresh.current = null
      ready.current = null
      window.removeEventListener('online', connect)
      window.removeEventListener('offline', schedule)
      window.removeEventListener('focus', resume)
      window.removeEventListener('pageshow', pageShow)
      document.removeEventListener('visibilitychange', visibilityChange)
      document.removeEventListener('resume', resume)
    }
  }, [code, accept])

  async function send(action, body, signal) {
    if (!ready.current?.()) throw new RequestError('ROOM_SYNCING')
    try {
      return accept(await fetchJson('/api/rooms/' + code + '/' + action, body, signal))
    } catch (failure) {
      if (!signal?.aborted && ['STALE_ATTEMPT', 'STALE_GAME', 'STALE_PAUSE', 'TEACHER_SPEAKING', 'INVALID_STATE', 'NETWORK'].includes(failure.code)) {
        refresh.current?.()
      }
      throw failure
    }
  }

  return { view, error, connection, connected: connection === 'connected', liveReveal, liveFinish, send }
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { acceptSnapshot, fetchJson } from './room.js'

export function useRoom(code) {
  const [view, setView] = useState(null)
  const [error, setError] = useState(null)
  const [connected, setConnected] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [liveReveal, setLiveReveal] = useState(null)
  const [liveFinish, setLiveFinish] = useState(false)
  const latest = useRef(null)
  const refresh = useRef(null)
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
    let socket, retry, heartbeat, request, lastFrame
    let delay = 450
    const endpoint = '/api/rooms/' + code

    function disconnect() {
      clearInterval(heartbeat)
      if (socket) {
        socket.onclose = null
        socket.onmessage = null
        socket.close()
        socket = null
      }
    }

    function schedule() {
      disconnect()
      setConnected(false)
      setLiveReveal(null)
      setLiveFinish(false)
      if (stopped || latest.current?.role === 'ended') return
      setWaiting(true)
      if (!navigator.onLine) return
      clearTimeout(retry)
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
      lastFrame = Date.now()
      let receivedSnapshot = false
      socket.onmessage = (event) => {
        const snapshot = accept(JSON.parse(event.data), receivedSnapshot)
        receivedSnapshot = true
        lastFrame = Date.now()
        if (snapshot.role === 'ended') {
          disconnect()
          return
        }
        delay = 450
        setWaiting(false)
        setConnected(true)
      }
      socket.onclose = schedule
      heartbeat = setInterval(() => {
        if (Date.now() - lastFrame > 20000) {
          schedule()
        } else if (socket?.readyState === WebSocket.OPEN) {
          socket.send('sync')
        }
      }, 7000)
    }

    function offline() {
      request?.abort()
      clearTimeout(retry)
      schedule()
    }

    refresh.current = () => {
      if (socket?.readyState === WebSocket.OPEN) socket.send('sync')
    }
    window.addEventListener('online', connect)
    window.addEventListener('offline', offline)
    connect()
    return () => {
      stopped = true
      clearTimeout(retry)
      request?.abort()
      disconnect()
      refresh.current = null
      window.removeEventListener('online', connect)
      window.removeEventListener('offline', offline)
    }
  }, [code, accept])

  async function send(action, body, signal) {
    try {
      return accept(await fetchJson('/api/rooms/' + code + '/' + action, body, signal))
    } catch (failure) {
      if (!signal?.aborted) refresh.current?.()
      throw failure
    }
  }

  return { view, error, connected, waiting, liveReveal, liveFinish, send }
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { acceptSnapshot, fetchJson } from './room.js'

export function useRoom(code) {
  const [view, setView] = useState(null)
  const [error, setError] = useState(null)
  const [connected, setConnected] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const latest = useRef(null)
  const refresh = useRef(null)
  const accept = useCallback((incoming) => {
    const next = acceptSnapshot(latest.current, incoming)
    if (next !== latest.current) {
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
      socket.onmessage = (event) => {
        const snapshot = accept(JSON.parse(event.data))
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

  return { view, error, connected, waiting, send }
}

import { base } from './base.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { pointerScope, samePointerScope } from './teacher-pointer.jsx'
import { rewardChange } from './reward-events.js'
import { createPlaces } from './kid-world/place-store.js'
import { acceptSnapshot, fetchJson, isRoomSnapshot, isUnconfirmedMutation, RequestError } from './room.js'

const heartbeatInterval = 7000
const checkingAfter = 9000
const reconnectAfter = 20000
const fallbackInterval = 2500

export function useRoom(code) {
  const [view, setView] = useState(null)
  const [error, setError] = useState(null)
  const [connection, setConnection] = useState('connecting')
  const [checkedAt, setCheckedAt] = useState(-1)
  const [liveReveal, setLiveReveal] = useState(null)
  const [liveReward, setLiveReward] = useState(null)
  const [liveFinish, setLiveFinish] = useState(false)
  const [liveDesk, setLiveDesk] = useState(null)
  const [liveMystery, setLiveMystery] = useState(null)
  const latest = useRef(null)
  const refresh = useRef(null)
  const ready = useRef(null)
  const stopTransport = useRef(null)
  const pointerListener = useRef(null)
  const pointerTransport = useRef(null)
  const adventureTransport = useRef(null)
  const steerAdventure = useCallback((run, leg, lane) => adventureTransport.current?.(run, leg, lane), [])
  // Trong không gian của bé: máy bé báo vị trí, máy cô giữ vị trí mới nhất của từng bé.
  const [places] = useState(createPlaces)
  const placeTransport = useRef(null)
  const sendPlace = useCallback(place => placeTransport.current?.(place) ?? false, [])
  const sendPointer = useCallback(frame => pointerTransport.current?.(frame) ?? false, [])
  const accept = useCallback((incoming, live = false) => {
    const previous = latest.current
    let next = acceptSnapshot(previous, incoming)
    const telemetry = incoming.room.race?.adventure?.telemetry
    if (telemetry && next === previous && incoming.room.code === previous.room.code &&
        incoming.room.gameId === previous.room.gameId && incoming.room.revision === previous.room.revision &&
        telemetry.tick > previous.room.race?.adventure?.telemetry.tick) {
      next = incoming
      live = false
    }
    const clock = incoming.round?.mystery?.clock
    if (clock && next === previous && incoming.room.code === previous?.room.code &&
        incoming.room.revision === previous.room.revision && incoming.round.attemptId === previous.round?.attemptId &&
        clock.serverTime > previous.round.mystery?.clock?.serverTime) {
      next = incoming
      live = false
    }
    if (clock && next === incoming) {
      next = { ...incoming, round: { ...incoming.round,
        mystery: { ...incoming.round.mystery, receivedAt: performance.now() } } }
    }
    if (next !== previous) {
      if (live && previous?.role === 'child' && next.role === 'child' && previous.room.gameId === next.room.gameId &&
          document.visibilityState === 'visible') {
        const complete = previous.room.state !== 'FINISHED' && next.room.state === 'FINISHED'
        const change = rewardChange(previous.rewards, next.rewards, next.room.revision, complete)
        const sameAttempt = previous.round?.attemptId === next.round?.attemptId
        if (change && (sameAttempt || change.kind === 'teacher' || complete)) setLiveReward(change)
        else if (!sameAttempt || previous.room.state !== next.room.state || next.rewards?.sessionStars < previous.rewards?.sessionStars) {
          setLiveReward(null)
        }
      } else setLiveReward(null)
      const mystery = next.round?.mystery
      if (!live || !mystery || next.round.attemptId !== previous?.round?.attemptId) setLiveMystery(null)
      else if (document.visibilityState === 'visible') {
        const success = mystery.correct === true && previous.round.mystery?.correct == null
        const started = previous.round.mystery?.clock?.phase === 'READY' && ['RUNNING', 'MANUAL'].includes(mystery.clock?.phase)
        const timer = mystery.clock
        const auto = timer?.order?.length
        const timedOpen = auto ? Math.floor(timer.elapsedMs * auto / timer.durationMs) : 0
        const before = new Set([...(previous.round.mystery?.opened ?? []), ...(timer?.order?.slice(0, timedOpen) ?? [])])
        const opened = (auto && mystery.correct == null ? timer.manualOpened : mystery.opened).filter(tile => !before.has(tile))
        if (opened.length || success || started) {
          const tiles = Object.fromEntries(opened.map((tile, index) => [tile,
            success ? Math.round(index * Math.min(250, 38 * opened.length) / opened.length) : 0]))
          setLiveMystery(current => ({ attemptId: next.round.attemptId, success: success || current?.success, started: started || current?.started,
            tiles: { ...current?.tiles, ...tiles } }))
        }
      }
      if (live && previous?.room.state === 'ROUND_OPEN' && next.room.state === 'ROUND_REVEALED' && next.round &&
          next.round.attemptId === previous.round?.attemptId) {
        setLiveReveal({ attemptId: next.round.attemptId,
          visible: document.visibilityState === 'visible' })
      } else if (!live || next.round?.attemptId !== previous?.round?.attemptId) {
        setLiveReveal(null)
      }
      if (!live || next.room.state !== 'FINISHED' || document.hidden) setLiveFinish(false)
      else if (previous?.role === 'child' && next.role === 'child' && previous.room.gameId === next.room.gameId &&
          previous.room.state !== 'FINISHED') setLiveFinish(true)
      const stepId = next.intro?.stepId ?? next.round?.attemptId
      if (live && next.role === 'child' && next.room.playerCount === 1 && stepId &&
          (next.intro || next.room.mode === 'LISTEN_PICTURE')) {
        const welcome = previous?.room.state === 'LOBBY'
        const place = next.intro && next.intro.stepId !== previous?.intro?.stepId
        const now = performance.now()
        setLiveDesk(current => {
          const motion = current?.stepId === stepId ? current : null
          if (!welcome && !place) return motion
          return {
            ...motion, stepId,
            ...(welcome && { welcomeAt: now }),
            ...(place && { placeAt: now }),
          }
        })
      } else setLiveDesk(null)
      if (!next.room.spaceOpen) places.clear()
      latest.current = next
      setView(next)
      if (next.role === 'ended') stopTransport.current?.()
    }
    return next
  }, [])

  useEffect(() => {
    let stopped = false
    let socket, retry, heartbeat, checkingTimer, reconnectTimer, request, lastFrame, pollTimer
    let reading = false
    let fallback = false
    let probing = false
    let delay = 450
    let status = 'connecting'
    const endpoint = base + '/api/rooms/' + code

    function transition(next) {
      status = next
      setConnection(next)
    }

    function clearWatchdogs() {
      clearTimeout(checkingTimer)
      clearTimeout(reconnectTimer)
      checkingTimer = reconnectTimer = undefined
    }

    function disconnect() {
      pointerTransport.current = null
      placeTransport.current = null
      adventureTransport.current = null
      pointerListener.current?.(null)
      clearInterval(heartbeat)
      clearWatchdogs()
      probing = false
      if (socket) {
        socket.onclose = null
        socket.onmessage = null
        socket.close()
        socket = null
      }
    }

    function stop() {
      stopped = true
      clearTimeout(retry)
      clearTimeout(pollTimer)
      request?.abort()
      disconnect()
    }

    function schedule() {
      if (stopped || latest.current?.role === 'ended') {
        stop()
        return
      }
      disconnect()
      clearTimeout(retry)
      setLiveReveal(null)
      setLiveFinish(false)
      setLiveDesk(null)
      setLiveMystery(null)
      if (!navigator.onLine) {
        request?.abort()
        clearTimeout(pollTimer)
        pollTimer = undefined
        transition('offline')
        return
      }
      if (status !== 'fallback') transition('reconnecting')
      fallback = true
      if (!reading && pollTimer == null) void readRoom()
      retry = setTimeout(connect, delay + Math.random() * delay * .2)
      delay = Math.min(delay * 2, 12000)
    }

    let checkAgain = false
    let reconcileAfter
    async function readRoom() {
      if (reading || stopped || !navigator.onLine || latest.current?.role === 'ended') return
      clearTimeout(pollTimer)
      pollTimer = undefined
      reading = true
      const started = performance.now()
      request = new AbortController()
      const signal = request.signal
      try {
        const view = latest.current
        const keepPause = fallback && view?.role === 'teacher' && view.room.teacherSpeaking
        const snapshot = await fetchJson(keepPause ? endpoint + '/heartbeat' : endpoint, keepPause ? {} : undefined,
          signal, undefined, { expected: value => isRoomSnapshot(value) && value.room.code === code })
        if (signal.aborted || stopped) return
        if (accept(snapshot).role === 'ended') {
          return
        }
        if (reconcileAfter != null && started >= reconcileAfter) {
          reconcileAfter = undefined
          setCheckedAt(started)
        }
        if (fallback) transition('fallback')
      } catch (failure) {
        if (signal.aborted || stopped) return
        if (failure.code === 'ROOM_NOT_FOUND') {
          stop()
          setError(failure.code)
          return
        }
        if (fallback) transition('offline')
        else schedule()
      } finally {
        reading = false
        if (checkAgain && !stopped && navigator.onLine && latest.current?.role !== 'ended') {
          checkAgain = false
          void readRoom()
        } else if (fallback && !stopped && navigator.onLine && latest.current?.role !== 'ended') {
          pollTimer = setTimeout(readRoom, fallbackInterval)
        }
      }
    }

    async function connect() {
      if (stopped || latest.current?.role === 'ended') return
      clearTimeout(retry)
      if (!navigator.onLine) { schedule(); return }
      if (!fallback) await readRoom()
      else if (!reading && pollTimer == null) void readRoom()
      if (stopped || latest.current?.role === 'ended' || !navigator.onLine || socket) return
      clearTimeout(retry)
      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      try {
        socket = new WebSocket(protocol + '//' + location.host + base + '/ws/rooms/' + code)
      } catch {
        schedule()
        return
      }
      let receivedSnapshot = false
      let steerSequence = 0
      adventureTransport.current = (run, leg, lane) => {
        if (status !== 'connected' || socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 512) return
        socket.send('a ' + JSON.stringify({ run, leg, lane, sequence: ++steerSequence }))
      }
      pointerTransport.current = frame => {
        if (status !== 'connected' || socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 512) return false
        socket.send('p ' + JSON.stringify(frame))
        return true
      }
      placeTransport.current = place => {
        if (status !== 'connected' || socket?.readyState !== WebSocket.OPEN) return false
        socket.send('k ' + JSON.stringify(place))
        return true
      }
      socket.onmessage = (event) => {
        if (event.data.startsWith('k ')) {
          if (latest.current?.role === 'teacher' && latest.current.room.spaceOpen) places.set(JSON.parse(event.data.slice(2)))
          return
        }
        if (event.data.startsWith('a ')) {
          if (!receivedSnapshot) return
          const { gameId, revision, telemetry } = JSON.parse(event.data.slice(2))
          const current = latest.current
          const race = current?.room.race
          const adventure = race?.adventure
          if (adventure && current.room.gameId === gameId && current.room.revision === revision &&
              adventure.telemetry.phase === telemetry.phase && adventure.telemetry.tick < telemetry.tick) {
            const updated = { ...adventure, telemetry }
            const progress = adventure.complete ? 1 : Math.min(.99, telemetry.distance / telemetry.finish)
            const next = { ...current, room: { ...current.room, race: { ...race, adventure: updated, progress } } }
            latest.current = next
            setView(next)
            watchFrames()
            if (status === 'checking') transition('connected')
          }
          return
        }
        if (event.data.startsWith('p ')) {
          if (receivedSnapshot && status === 'connected' && latest.current?.role === 'child') {
            const frame = JSON.parse(event.data.slice(2))
            if (samePointerScope(frame, pointerScope(latest.current))) pointerListener.current?.(frame)
          }
          return
        }
        const snapshot = accept(JSON.parse(event.data), receivedSnapshot && status === 'connected')
        receivedSnapshot = true
        fallback = false
        clearTimeout(pollTimer)
        pollTimer = undefined
        request?.abort()
        if (snapshot.role === 'ended') {
          return
        }
        watchFrames()
        delay = 450
        transition('connected')
        if (checkAgain && !reading) {
          checkAgain = false
          void readRoom()
        }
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
      probing = false
      armWatchdogs()
    }

    function armWatchdogs() {
      clearWatchdogs()
      if (document.visibilityState === 'hidden') return
      const elapsed = probing ? 0 : Date.now() - lastFrame
      checkingTimer = setTimeout(() => {
        if (document.visibilityState === 'hidden') return
        if (status === 'connected' || status === 'connecting') transition('checking')
      }, Math.max(0, checkingAfter - elapsed))
      reconnectTimer = setTimeout(() => {
        if (document.visibilityState !== 'hidden') schedule()
      }, Math.max(0, reconnectAfter - elapsed))
    }

    function revalidate(afterMutation) {
      if (stopped || latest.current?.role === 'ended') return
      if (afterMutation != null) reconcileAfter = afterMutation
      if (!navigator.onLine) {
        if (afterMutation != null) checkAgain = true
        return
      }
      if (status === 'connected') transition('checking')
      if (afterMutation != null && reading) checkAgain = true
      else void readRoom()
    }

    function resume() {
      if (document.visibilityState === 'hidden' || !navigator.onLine || !socket) return
      if (socket.readyState === WebSocket.CONNECTING || Date.now() - lastFrame < checkingAfter) {
        if (!reconnectTimer) armWatchdogs()
      } else if (socket.readyState === WebSocket.OPEN && !probing) {
        probing = true
        transition('checking')
        armWatchdogs()
        socket.send('sync')
      }
    }

    function visibilityChange() {
      if (document.visibilityState === 'visible') resume()
      else {
        clearWatchdogs()
        probing = false
      }
    }

    function pageShow(event) {
      if (event.persisted) resume()
    }

    refresh.current = revalidate
    stopTransport.current = stop
    ready.current = () => {
      if (status === 'fallback') return navigator.onLine
      if (status !== 'connected') return false
      if (Date.now() - lastFrame < checkingAfter) return true
      resume()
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
      stop()
      refresh.current = null
      stopTransport.current = null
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
      const snapshot = await fetchJson(base + '/api/rooms/' + code + '/' + action, body, signal, undefined, {
        expected: value => isRoomSnapshot(value) && value.room.code === code,
      })
      return accept(snapshot, action === 'choices' || action === 'commands' && snapshot.room.mode === 'WORD_RACE'
        || ['commands', 'buzz', 'mystery-answer'].includes(action) && Boolean(snapshot.round?.mystery))
    } catch (failure) {
      if (!signal?.aborted && (isUnconfirmedMutation(failure) ||
          ['STALE_ATTEMPT', 'STALE_GAME', 'STALE_PAUSE', 'STALE_LETTER', 'TEACHER_SPEAKING', 'INVALID_STATE'].includes(failure.code))) {
        failure.checkAfter = performance.now()
        refresh.current?.(failure.checkAfter)
      }
      throw failure
    }
  }

  return { view, error, connection, checkedAt, connected: connection === 'connected' || connection === 'fallback', liveReveal, liveFinish, liveDesk,
    liveMystery, liveReward, send, sendPointer, sendPlace, places, pointerListener, steerAdventure }
}

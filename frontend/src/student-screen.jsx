import React, { useEffect, useRef, useState } from 'react'
import { Animal, Icon } from './art.jsx'
import { fetchJson } from './room.js'

const screenLabels = {
  VISIBLE: 'Đang mở trò chơi',
  BACKGROUND: 'Tab ẩn',
  STALE: 'Chưa nhận tín hiệu',
  UNKNOWN: 'Chưa nhận thông tin màn hình',
}

export function useScreenSignal({ code, gameId, panel, shownHelpId, enabled }) {
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    let resize
    function send() {
      fetchJson('/api/rooms/' + code + '/screen', {
        gameId, panel, shownHelpId, width: window.innerWidth, visible: document.visibilityState === 'visible',
      }, controller.signal).catch(() => {
        // The next update or reconnection refreshes the screen status.
      })
    }
    function onResize() {
      clearTimeout(resize)
      resize = setTimeout(send, 180)
    }
    send()
    const heartbeat = setInterval(send, 8000)
    document.addEventListener('visibilitychange', send)
    window.addEventListener('resize', onResize)
    return () => {
      controller.abort()
      clearTimeout(resize)
      clearInterval(heartbeat)
      document.removeEventListener('visibilitychange', send)
      window.removeEventListener('resize', onResize)
    }
  }, [code, gameId, panel, shownHelpId, enabled])
}

export function useScreenPolling(path, revision) {
  const [state, setState] = useState(null)
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    let timer
    async function read() {
      try {
        const data = await fetchJson(path, undefined, controller.signal)
        if (!controller.signal.aborted) setState({ path, data })
      } catch (error) {
        if (!controller.signal.aborted) setState({ path, error: error.message })
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(read, 2200)
      }
    }
    read()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [path, revision])
  return path && state?.path === path ? state : {}
}

export function ScreenStatus({ screen }) {
  const status = screen?.status ?? 'UNKNOWN'
  const showLabel = status === 'BACKGROUND' || status === 'STALE'
  return <span className="student-screen-status" data-status={status}
    role={showLabel ? undefined : 'img'} aria-label={showLabel ? undefined : screenLabels[status]}>
    {showLabel && screenLabels[status]}
  </span>
}

export function ChildGuidance({ view, help, dismiss }) {
  if (!help) return null
  const { room, relay, selection, spokenReady } = view
  let message = {
    LOBBY: 'Con ở đây chờ cô bắt đầu nhé!',
    INTRO: 'Con nhìn thẻ rồi đọc theo cô nhé!',
    ROUND_REVEALED: 'Con xem đáp án rồi chờ cô nhé!',
    FINISHED: 'Con xem kết quả rồi chờ cô nhé!',
  }[room.state]
  if (room.state === 'ROUND_OPEN') {
    if (relay) message = relay.canAct ? 'Đến lượt con rồi!' : 'Con chờ cô trao lượt nhé!'
    else if (selection || spokenReady) message = 'Cô đã nhận lượt của con rồi!'
    else message = room.mode === 'SAY_IT' ? 'Con nói rồi bấm báo cô nhé!' : 'Con chờ các thẻ hiện rồi chạm một đáp án nhé!'
  }
  return <aside className="child-guidance">
    <div role="status">
      <strong><Icon name={help.action === 'RETURN' ? 'arrow' : 'heart'} /> {help.action === 'RETURN'
        ? 'Cô đã đưa con về màn chơi' : 'Cô nhắc con'}</strong>
      <p>{message}</p>
    </div>
    <button type="button" className="button secondary" onClick={dismiss}>Con hiểu rồi</button>
  </aside>
}

function ScreenFrame({ code, revision, playerId, name, width }) {
  const frame = useRef(null)
  const viewport = useRef(null)
  const [available, setAvailable] = useState(null)
  const scale = Math.min(1, (available || width) / width)

  useEffect(() => {
    const resize = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width))
    resize.observe(viewport.current)
    return () => resize.disconnect()
  }, [])

  useEffect(() => {
    frame.current?.contentWindow?.postMessage({ type: 'quest-screen-refresh', revision }, location.origin)
  }, [revision])

  return <div className="student-frame-viewport" ref={viewport}>
    <div className="student-frame-window" style={{ '--student-width': width + 'px', '--student-scale': scale }}>
      <iframe ref={frame} title={'Bản xem màn chơi của ' + name} tabIndex={-1}
        src={'/teacher/' + code + '/screen/' + playerId} />
    </div>
  </div>
}

function StudentSupport({ code, gameId, playerId, name, screen, connected }) {
  const request = useRef(null)
  const [support, setSupport] = useState(null)
  const help = screen?.help

  useEffect(() => () => request.current?.abort(), [])

  async function send(kind) {
    if (request.current || !connected) return
    const controller = new AbortController()
    request.current = controller
    setSupport({ pending: true })
    try {
      await fetchJson('/api/rooms/' + code + '/players/' + playerId + '/support', { gameId, action: kind }, controller.signal)
      if (!controller.signal.aborted) setSupport({ sent: true, previousId: help?.id })
    } catch (error) {
      if (!controller.signal.aborted) setSupport({ error: error.message })
    } finally {
      if (request.current === controller) request.current = null
    }
  }

  const delivery = support?.sent && support.previousId === help?.id ? 'Đã gửi · Đang chờ hiện trên màn bé'
    : help && (screen.helpShown ? 'Đã hiện trên màn bé'
    : help.expiresAt <= Date.now() ? 'Hướng dẫn đã hết hạn' : 'Đã gửi · Đang chờ hiện trên màn bé')
  const busy = Boolean(support?.pending)
  return <>
    <div className="student-support-actions" role="group" aria-label={'Hỗ trợ ' + name}>
      <button type="button" className="button secondary" disabled={!connected || busy} onClick={() => send('GUIDE')}>
        <Icon name="heart" size={17} /> Gửi hướng dẫn
      </button>
      <button type="button" className="button secondary" disabled={!connected || busy} onClick={() => send('RETURN')}>
        <Icon name="arrow" size={17} /> Đưa bé về màn chơi
      </button>
    </div>
    <p className="student-support-status" role="status">{busy ? 'Đang gửi…' : delivery}</p>
    {support?.error && <p className="error" role="alert">{support.error}</p>}
  </>
}

export function StudentMonitor({ player, name, players, names, room, screen, connected, roundStatus, onSelect, onClose, rejoinControl }) {
  const panel = useRef(null)
  const [collapsed, setCollapsed] = useState(false)
  const playerId = player.id
  const width = Math.min(760, Math.max(280, screen?.width ?? 390))
  const panelLabel = screen && screen.status !== 'STALE' && {
    NAME: 'Đang mở bảng đặt tên',
    AVATAR: 'Đang mở bảng đổi con vật',
    WAITING: 'Đang chờ trò tiếp theo',
  }[screen.panel]

  useEffect(() => {
    if (matchMedia('(max-width: 980px)').matches) panel.current.scrollIntoView({ block: 'start' })
  }, [])

  return <section ref={panel} id="student-monitor" className="panel student-monitor" aria-labelledby="student-monitor-title">
    <header className="student-monitor-header">
      <h2 id="student-monitor-title"><Icon name="eye" size={20} /> Quan sát bé</h2>
      <div className="student-monitor-window-actions">
        <button type="button" aria-expanded={!collapsed} aria-controls={!collapsed ? 'student-monitor-preview' : undefined}
          aria-label={collapsed ? 'Mở rộng bản xem' : 'Thu gọn bản xem'} title={collapsed ? 'Mở rộng bản xem' : 'Thu gọn bản xem'}
          onClick={() => setCollapsed(value => !value)}><Icon name={collapsed ? 'down' : 'up'} size={18} /></button>
        <button type="button" aria-label="Đóng xem màn hình" title="Đóng xem màn hình" onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </div>
    </header>
    <div className="student-monitor-tools">
      <div className="student-monitor-person">
        <span className={'animal-disc ' + player.avatar}><Animal animal={player.avatar} /></span>
        <div className="student-monitor-picker">
          <select value={playerId} aria-label="Chọn bé để quan sát" onChange={event => onSelect(event.target.value)}>
            {players.map((item, index) => <option key={item.id} value={item.id}>{names[index]}</option>)}
          </select>
          <div className="student-monitor-activity">
            <ScreenStatus screen={screen} />
            {roundStatus}
            {panelLabel && <span className="student-panel-status">{panelLabel}</span>}
          </div>
        </div>
      </div>
      <StudentSupport key={room.gameId + ':' + playerId} code={room.code} gameId={room.gameId} playerId={playerId}
        name={name} screen={screen} connected={connected} />
      {rejoinControl}
    </div>
    {!collapsed && <div className="student-monitor-body" id="student-monitor-preview">
      <p>{screen?.status === 'STALE' ? 'Màn bé có thể đang ở bước trước. Bản xem dùng trạng thái của phòng.'
        : 'Bản xem màn chơi'}</p>
      <ScreenFrame key={playerId} code={room.code} revision={room.revision} playerId={playerId} name={name} width={width} />
    </div>}
  </section>
}

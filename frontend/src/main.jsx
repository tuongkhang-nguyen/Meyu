import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Animal, animalNames, Farm, Garden, GreetingRabbit, Icon, participantName, Star } from './art.jsx'
import { AudioProvider, AudioToggle } from './audio.jsx'
import { ChildResults } from './child-results.jsx'
import { IntroCard, RoundGame, TeacherSpeakingCue, vocabularyModes } from './play.jsx'
import { RelayChild } from './relay.jsx'
import { cancelSpeech } from './speech.js'
import { connectionMessages, isPlayerName, maxDisplayName, messageFor, roomRoute, screenRoute } from './room.js'
import { ChildGuidance, useScreenPolling, useScreenSignal } from './student-screen.jsx'
import { Teacher } from './teacher.jsx'
import { useRoom } from './useRoom.js'
import { FarmRoomForm, TeacherLibrary } from './vocabulary.jsx'
import '@fontsource-variable/nunito'
import './styles.css'
import './teacher.css'

const title = 'Little English Quest'

function Header({ avatar, name, audio = false, child = false }) {
  const brand = <>
    <img src="/art/rabbit.svg" alt="" width="44" height="44" />
    <span>{title}</span>
  </>
  return <header className={'topbar' + (audio ? ' has-audio' : '') + (child ? ' child-topbar' : '')}>
    {child ? <span className="brand">{brand}</span> : <a className="brand" href="/">{brand}</a>}
    {avatar && <div className="avatar-tag">
      <Animal animal={avatar} /><span>{participantName({ name, avatar })}</span>
    </div>}
    {audio && <AudioToggle showText={child} />}
  </header>
}

function Home() {
  return <>
    <Header />
    <main className="home shell">
      <section className="hero">
        <div className="hero-copy">
          <p className="kicker"><span /> TRÒ CHƠI TIẾNG ANH</p>
          <h1>Cùng trồng<br /><em>vườn sao!</em></h1>
          <p className="hero-description">Soạn bộ từ vựng theo chủ đề buổi học, mời các bé chơi và cùng gom sao.</p>
          <div className="home-actions">
            <a className="button primary hero-button" href="/lessons"><Icon name="book" /> Thư viện bài học</a>
            <FarmRoomForm />
          </div>
          <p className="hero-meta"><Icon name="users" size={17} /> Dành cho một cô và 1–6 bé</p>
        </div>
        <div className="hero-illustration"><Garden /></div>
      </section>
      <ul className="steps" aria-label="Cách chơi">
        <li><span className="step-icon mint"><Icon name="book" size={23} /></span><span>Soạn thẻ từ vựng</span></li>
        <li><span className="step-icon peach"><Icon name="link" size={23} /></span><span>Gửi link qua Google Meet</span></li>
        <li><span className="step-icon honey"><Star /></span><span>Cả lớp cùng nhận sao</span></li>
      </ul>
    </main>
  </>
}

function AvatarChoices({ avatars, disabled, select }) {
  return <div className="avatar-grid">
      {avatars.map(avatar =>
        <button type="button" className={'animal-button avatar-choice ' + avatar} key={avatar}
          aria-label={'Chọn ' + animalNames[avatar]} disabled={disabled} onClick={() => select(avatar)}>
          <Animal animal={avatar} />
          <span>{animalNames[avatar]}</span>
        </button>)}
  </div>
}

function RejoinForm({ action, connected, pending }) {
  const [code, setCode] = useState('')
  const valid = /^[A-HJ-NP-Z2-9]{6}$/.test(code.trim().toUpperCase())
  return <details className="child-rejoin">
    <summary>Con có mã vào lại</summary>
    <form onSubmit={event => {
      event.preventDefault()
      if (valid && connected && !pending) action('rejoin', { code: code.trim().toUpperCase() })
    }}>
      <label className="join-name">Mã vào lại
        <input value={code} maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false}
          disabled={pending} onChange={event => setCode(event.target.value)} />
      </label>
      <button className="button primary" disabled={!valid || !connected || pending}>Vào lại chỗ của con</button>
    </form>
  </details>
}

function Guest({ view, action, connected, pending }) {
  const [name, setName] = useState('')
  const rejoin = <RejoinForm action={action} connected={connected} pending={pending} />
  if (view.reason === 'ROOM_FINISHED') return <Notice code="ROOM_FINISHED">
    <p>Chờ cô mở trò tiếp theo nhé!</p>
    {rejoin}
  </Notice>
  if (view.full) return <Notice code="ROOM_FULL" detail={view.reason}>{rejoin}</Notice>
  const validName = isPlayerName(name)
  return <section className="child-page guest-welcome">
    <div className="welcome-banner">
      <GreetingRabbit />
      <div>
        <h1>Chào con!</h1>
        {view.room.teacherName && <p className="room-host">Giáo viên · <strong>{view.room.teacherName}</strong></p>}
      </div>
    </div>
    {view.reason && <p className="guest-note" role="status">{messageFor(view.reason)}</p>}
    <label className="join-name">Tên của con
      <input type="text" maxLength={maxDisplayName} placeholder="Ví dụ An" autoComplete="nickname"
        required aria-describedby="join-name-hint" aria-invalid={name.length > 0 && !validName}
        value={name} disabled={pending} onChange={event => setName(event.target.value)} />
    </label>
    <p id="join-name-hint" className="join-name-hint">Con điền tên rồi chọn bạn đồng hành nhé!</p>
    <AvatarChoices avatars={view.avatars} disabled={!validName || !connected || pending}
      select={avatar => action('join', { avatar, name: name.trim() })} />
    {rejoin}
  </section>
}

function ChildLobby({ view, action, disabled, showResults, panel, setPanel }) {
  const { room, avatar } = view
  const [name, setName] = useState(view.name ?? '')
  const garden = Boolean(vocabularyModes[room.mode])

  async function update(endpoint, body) {
    const response = await action(endpoint, body)
    if (response?.view) setPanel(null)
  }

  return <section className="child-page child-lobby">
    <div className="lobby-ticket">
      <div className="lobby-scene" aria-hidden="true">
        {garden ? <Garden /> : <Farm />}
        <span className={'lobby-character ' + avatar}><Animal animal={avatar} /></span>
      </div>
      <div className="lobby-entry">
        <h1>{showResults ? 'Phòng chờ' : 'Con đã vào phòng!'}</h1>
        <p className="lobby-greeting">Chào <strong>{participantName(view)}</strong>!</p>
        <p className="lobby-wait"><Icon name="wait" /><span>{showResults ? 'Chờ cô mở trò tiếp theo nhé!'
          : room.teacherName ? <>Chờ <strong>{room.teacherName}</strong> bắt đầu nhé.</> : 'Chờ cô bắt đầu nhé.'}</span></p>
        <p className="lobby-count"><Icon name="users" size={18} /> {room.playerCount} bạn trong phòng</p>
      </div>
    </div>
    {showResults ? <button type="button" className="button secondary lobby-results-link" onClick={showResults}>
      <Icon name="book" /> Xem lại kết quả
    </button> : <>
      <div className="lobby-actions">
        <button type="button" className="button secondary" aria-label="Đổi con vật" disabled={disabled}
          aria-expanded={panel === 'AVATAR'} aria-controls="lobby-avatar-options"
          onClick={() => setPanel(panel === 'AVATAR' ? null : 'AVATAR')}><Icon name="retry" /> Đổi con vật</button>
        <button type="button" className="button secondary" aria-label="Đặt tên của con" disabled={disabled}
          aria-expanded={panel === 'NAME'} aria-controls="lobby-name-options" onClick={() => {
            setName(view.name ?? '')
            setPanel(panel === 'NAME' ? null : 'NAME')
          }}><Icon name="edit" /> Đổi tên</button>
      </div>
      <div id="lobby-avatar-options" className="lobby-edit" hidden={panel !== 'AVATAR'}>
        <AvatarChoices avatars={view.avatars ?? []} disabled={disabled} select={avatar => update('avatar', { avatar })} />
      </div>
      <div id="lobby-name-options" className="lobby-edit" hidden={panel !== 'NAME'}>
        <form onSubmit={event => {
          event.preventDefault()
          if (disabled || !isPlayerName(name)) return
          update('name', { name: name.trim() })
        }}>
          <label className="join-name">Tên của con
            <input value={name} required maxLength={maxDisplayName} autoComplete="nickname" disabled={disabled}
              onChange={event => setName(event.target.value)} />
          </label>
          <button className="button secondary" disabled={disabled || !isPlayerName(name)} aria-label="Lưu tên">Lưu tên <Icon name="check" /></button>
        </form>
      </div>
    </>}
  </section>
}

function Child({ view, action, connected, pending, pendingChoice, liveReveal, liveFinish, previewPanel }) {
  const { room, round } = view
  const preview = previewPanel != null
  const [editPanel, setEditPanel] = useState(null)
  const [finishedPage, setFinishedPage] = useState(null)
  const [dismissedHelp, setDismissedHelp] = useState(null)
  const handledReturn = useRef(null)
  const returned = finishedPage?.gameId === room.gameId
  const panel = preview ? previewPanel : (
    room.state === 'LOBBY' && editPanel?.gameId === room.gameId ? editPanel.value
      : room.state === 'FINISHED' && returned && finishedPage.waiting ? 'WAITING' : 'MAIN'
  )
  const pendingHelp = preview || room.teacherSpeaking ? null : view.screenHelp
  const help = pendingHelp?.expiresAt > Date.now() ? pendingHelp : null

  useScreenSignal({
    code: room.code, gameId: room.gameId, panel, shownHelpId: help?.id, enabled: !preview && connected,
  })

  useEffect(() => {
    if (room.teacherSpeaking && !preview) cancelSpeech()
  }, [room.teacherSpeaking, preview])

  useEffect(() => {
    if (!help) return
    if (help.action === 'RETURN' && handledReturn.current !== help.id) {
      handledReturn.current = help.id
      setEditPanel(null)
      setFinishedPage({ gameId: room.gameId, waiting: false })
      window.scrollTo(0, 0)
    }
    const timer = setTimeout(() => setDismissedHelp(help.id), Math.max(0, help.expiresAt - Date.now()))
    return () => clearTimeout(timer)
  }, [help?.id, help?.action, help?.expiresAt, room.gameId])

  let stage
  if (room.state === 'FINISHED') {
    const openPage = waiting => setFinishedPage({ gameId: room.gameId, waiting })
    stage = panel === 'WAITING' ? <ChildLobby view={view} showResults={() => openPage(false)} />
      : <ChildResults view={view} animate={liveFinish && !returned} onLobby={() => openPage(true)} />
  } else if (room.state === 'LOBBY') {
    stage = <ChildLobby view={view} action={action} disabled={!connected || pending} panel={panel}
      setPanel={value => setEditPanel(value ? { gameId: room.gameId, value } : null)} />
  } else if (room.state === 'INTRO') {
    stage = <section className="child-page play-board">
      <h1>Mình học từ mới nhé!</h1>
      {room.teacherSpeaking && <TeacherSpeakingCue />}
      <IntroCard card={view.intro} imageRoot={'/api/rooms/' + room.code + '/images/'} meetFallback={!preview}
        teacherSpeaking={room.teacherSpeaking} />
    </section>
  } else {
    const choose = choice => action('choices', { roundId: round.roundId, attemptId: round.attemptId, choice })
    stage = view.relay
      ? <RelayChild view={view} choose={choose} connected={connected} pendingChoice={pendingChoice} liveReveal={liveReveal} />
      : <RoundGame view={view} connected={connected} pendingChoice={room.teacherSpeaking ? null : pendingChoice} liveReveal={liveReveal} choose={choose}
        readOnly={preview} pendingSpoken={pending} onSpoken={() => action('spoken', { roundId: round.roundId, attemptId: round.attemptId })} />
  }

  return <>
    <ChildGuidance view={view} help={help?.id !== dismissedHelp ? help : null} dismiss={() => setDismissedHelp(help.id)} />
    {stage}
  </>
}

function StudentScreen({ route }) {
  const [revision, setRevision] = useState(null)
  useEffect(() => {
    function refresh(event) {
      if (event.source === window.parent && event.origin === location.origin &&
          event.data?.type === 'quest-screen-refresh' && Number.isSafeInteger(event.data.revision)) {
        setRevision(current => Math.max(current ?? -1, event.data.revision))
      }
    }
    window.addEventListener('message', refresh)
    return () => window.removeEventListener('message', refresh)
  }, [])
  const { data, error } = useScreenPolling('/api/rooms/' + route.code + '/players/' + route.playerId + '/screen', revision)
  const view = data?.view
  return <div className="screen-preview-page">
    {error ? <p className="error" role="alert">{error}</p> : !view ? <p role="status">Đang mở bản xem…</p> :
      <div inert>
        <Header avatar={view.avatar} name={view.name} audio child />
        <main className="shell room-content child-room-content">
          <Child view={view} connected={data.screen.status !== 'STALE'} previewPanel={data.screen.panel} />
        </main>
      </div>}
  </div>
}

function Notice({ code, teacher, detail, children }) {
  const closed = code === 'ROOM_CLOSED'
  return <section className="notice child-page">
    <div className="lobby-avatar rabbit"><Animal animal="rabbit" /></div>
    <h1>{closed && !teacher ? 'Buổi chơi đã kết thúc. Hẹn gặp lại nhé!' : messageFor(code)}</h1>
    {detail && <p>{messageFor(detail)}</p>}
    {children}
    {teacher && <a className="button secondary" href="/lessons">Về thư viện bài học</a>}
  </section>
}

function useExpiryWarning(expiresAt) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!expiresAt) return
    let timer
    function update() {
      clearTimeout(timer)
      const current = Date.now()
      setNow(current)
      const remaining = Date.parse(expiresAt) - current
      if (remaining <= 0) return
      const delay = remaining > 600_000 ? remaining - 600_000 : remaining % 60_000 || 60_000
      timer = setTimeout(update, Math.min(delay, 3_600_000))
    }
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [expiresAt])
  const minutes = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 60_000))
  return minutes <= 10 ? minutes : null
}

function Room({ route }) {
  const { view, error, connection, connected, liveReveal, liveFinish, send } = useRoom(route.code)
  const activeAction = useRef(null)
  const [operation, setOperation] = useState(null)
  const [recovery, setRecovery] = useState(null)
  const expiryMinutes = useExpiryWarning(view?.room.expiresAt)
  const roundKey = view?.intro?.stepId ?? view?.round?.attemptId ?? view?.room.gameId
  const currentAction = operation?.roundKey === roundKey ? operation : null
  const teacherPage = route.page === 'teacher'
  const actionsReady = connected && (view?.role !== 'child' || !view.room.teacherSpeaking)

  useEffect(() => {
    const request = activeAction.current
    if (connection === 'reconnecting' && (request?.endpoint === 'choices' || request?.endpoint === 'spoken')) {
      activeAction.current = null
      request.controller.abort()
      setOperation(current => current === request ? null : current)
    }
  }, [connection])

  async function action(endpoint, body) {
    const active = activeAction.current
    if (!actionsReady || (active && (teacherPage || active.roundKey === roundKey))) return
    const controller = new AbortController()
    const request = { roundKey, endpoint, body, pending: true, controller }
    activeAction.current = request
    setRecovery(null)
    setOperation(request)
    try {
      const nextView = await send(endpoint, body, controller.signal)
      if (activeAction.current === request) setOperation(null)
      return { view: nextView }
    } catch (failure) {
      if (activeAction.current === request) {
        const recovering = failure.code === 'STALE_ATTEMPT' || failure.code === 'NETWORK'
        if (recovering) setRecovery({ endpoint, roundKey, code: failure.code, message: failure.message })
        setOperation(recovering || endpoint === 'game' || ['RELAY_TRY_AGAIN', 'ROOM_SYNCING', 'TEACHER_SPEAKING'].includes(failure.code)
          ? null : { roundKey, endpoint, error: failure.message })
      }
      return { error: failure }
    } finally {
      if (activeAction.current === request) activeAction.current = null
    }
  }

  const choiceResolved = view?.selection || view?.room.state === 'ROUND_REVEALED'
  const spokenResolved = view?.spokenReady || view?.room.state === 'ROUND_REVEALED'
  const recoveredSubmission = recovery?.code === 'NETWORK' && recovery.roundKey === roundKey &&
    ((recovery.endpoint === 'choices' && choiceResolved) || (recovery.endpoint === 'spoken' && spokenResolved))
  const actionError = (recovery && !recoveredSubmission ? recovery.message : null) ?? (
    (currentAction?.endpoint === 'choices' && choiceResolved) ||
    (currentAction?.endpoint === 'spoken' && spokenResolved) ? null : currentAction?.error
  )
  const notice = error ?? (view?.role === 'ended' ? view.reason : null)
    ?? (teacherPage && view && view.role !== 'teacher' ? 'TEACHER_ONLY' : null)
    ?? (!teacherPage && view?.role === 'teacher' ? 'TEACHER_SESSION' : null)

  const roomMode = view?.room.mode
  useEffect(() => {
    document.title = (teacherPage ? 'Phòng giáo viên' : roomMode === 'FARM' ? 'Nông trại' : 'Khu vườn ngôi sao') + ' · ' + title
  }, [teacherPage, roomMode])

  if (teacherPage && view?.role === 'teacher' && !notice) {
    return <main className="teacher-page">
      <Teacher view={view} connected={connected} connection={connection} action={action} expiryMinutes={expiryMinutes}
        operation={operation?.pending ? operation : null} actionError={actionError} />
    </main>
  }

  return <>
    <Header avatar={view?.avatar} name={view?.name} audio child={!teacherPage} />
    <main className={'shell room-content' + (!teacherPage ? ' child-room-content' : '')}>
      {notice ? <Notice code={notice} teacher={teacherPage} /> : <>
        {(connection === 'checking' || connection === 'reconnecting') &&
          <p className="connection" role="status"><Icon name="wait" /> {connectionMessages[connection]}</p>}
        {view?.role === 'child' && expiryMinutes != null &&
          <p role="status" className="room-expiry"><Icon name="wait" /> Phòng sắp đóng. Con cứ chơi cùng cô nhé!</p>}
        {actionError && <p className="error action-error" role="alert">{actionError}</p>}
        {!view && connection === 'connecting' && <p className="loading" role="status">Đang mở phòng…</p>}
        {view?.role === 'guest' && <Guest view={view} connected={connected} action={action} pending={currentAction?.pending} />}
        {view?.role === 'child' && <Child view={view} connected={connected} action={action} pending={currentAction?.pending} liveReveal={liveReveal}
          liveFinish={liveFinish}
          pendingChoice={connected && currentAction?.pending ? currentAction.body.choice : null} />}
      </>}
    </main>
  </>
}

function App() {
  const screen = screenRoute(location.pathname)
  if (screen) return <StudentScreen route={screen} />
  const route = roomRoute(location.pathname)
  if (route) return <Room route={route} />
  if (location.pathname === '/') return <Home />
  const lesson = /^\/lessons(?:\/([0-9a-f-]{36}))?\/?$/i.exec(location.pathname)
  if (lesson || /^\/vocabulary\/?$/.test(location.pathname)) return <><Header audio /><TeacherLibrary lessonId={lesson?.[1]} /></>
  return <><Header /><main className="shell"><Notice code="ROOM_NOT_FOUND" /></main></>
}

createRoot(document.getElementById('root')).render(<AudioProvider><App /></AudioProvider>)

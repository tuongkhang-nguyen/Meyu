import { base, isDemo, withoutBase } from './base.js'
import { DemoBar, DemoGate } from './demo.jsx'
import React, { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { LoadingState, PendingLabel } from './loading-state.jsx'
import { createRoot } from 'react-dom/client'
import { Animal, avatarCategories, avatarName, Icon, participantName } from './art.jsx'
import { AudioProvider } from './audio.jsx'
import { RewardStrip } from './rewards.jsx'
import { classroomReaction, TeachingClassroom } from './teaching-classroom.jsx'
import { RoomSoundProvider, useSoundSettings } from './sound-settings.js'
import { ChildResults } from './child-results.jsx'
import { SavingsGoal } from './savings-goal.jsx'
import { sentenceKind, SentenceRound } from './sentence-round.jsx'
import { MissingLettersBoard } from './missing-letters.jsx'
import { FindRound } from './find-round.jsx'
import { LuckyWheelRound } from './lucky-wheel.jsx'
import { QuestMascot } from './mascot.jsx'
import { MysteryRound } from './mystery-picture.jsx'
import { IntroCard, RoundGame, UpcomingGame, vocabularyModes } from './play.jsx'
import { cancelSpeech } from './speech.js'
import { actionErrorMessage, connectionMessages, fetchJson, isCancelledRequest, isPlayerName, isUnconfirmedMutation,
  maxDisplayName, messageFor, roomRoute } from './room.js'
import { ErrorBoundary, lazyFeature } from './error-boundary.jsx'
import { useScreenSignal } from './student-screen.jsx'
import { TeacherPointerOverlay } from './teacher-pointer.jsx'
import { useRoom } from './useRoom.js'
import { TeacherLibrary } from './vocabulary.jsx'
import { useRouteUrl } from './navigation.js'
import { studyPath } from './curriculum-data.js'
import { workspaceLinks, workspaceRoute } from './navigation-routes.js'
import { BrandIdentity, BrandMark } from './brand.jsx'
import { useWebsiteBranding, WebsiteBrandingProvider } from './website.jsx'
import { themeArt } from './themes.js'
import { ThemeMotifs, ThemeWaitingRoom } from './theme-motifs.jsx'
import { RaceGameplay } from './word-race/race-gameplay.jsx'
import './pupil-picker.css'
import './word-race/adventure.css'
import '@fontsource-variable/nunito'
import './design-tokens.css'
import './ui-components.css'
import './styles.css'
import './teacher.css'
import './website-settings.css'
import './themes.css'
import './student-waiting.css'
import './workspace.css'
import './game-workspace.css'
import './student-accessibility.css'
import './micro-interactions.css'
import './image-rendering.css'
import { useReducedMotion } from './use-reduced-motion.js'

const Teacher = lazyFeature(() => import('./teacher.jsx').then(module => ({ default: module.Teacher })))
const AdventureGameplay = lazyFeature(() => import('./word-race/adventure-gameplay.jsx').then(module => ({ default: module.AdventureGameplay })))
const WordRacePreview = lazyFeature(() => import('./word-race/word-race-preview.jsx').then(module => ({ default: module.WordRacePreview })))
const RoomSpace = lazyFeature(() => import('./kid-world/room-space.jsx').then(module => ({ default: module.RoomSpace })))
const WorldPreview = lazyFeature(() => import('./kid-world/world-preview.jsx').then(module => ({ default: module.WorldPreview })))

// Chức năng xem thử chỉ có ở trang chủ, chưa vào thanh điều hướng.
const headerLinks = workspaceLinks.filter(item => !item.preview)
const workspaceSections = workspaceLinks.filter(item => item.section !== 'study')

function Header({ avatar, name, child = false, showName = true, theme, workspace = false, active }) {
  const branding = useWebsiteBranding()
  const brand = <BrandIdentity name={branding.name} logoUrl={branding.logoUrl} />
  return <header className={'topbar' + (child ? ' child-topbar' : '') + (workspace ? ' workspace-header' : '')}>
    <ThemeMotifs theme={theme} placement="header" />
    {child ? <span className="brand">{brand}</span> : <a className="brand" href={base + '/'} aria-current={active === 'home' ? 'page' : undefined}>{brand}</a>}
    {avatar && <div className="avatar-tag">
      <Animal animal={avatar} />{showName && <span>{participantName({ name, avatar })}</span>}
    </div>}
    {workspace && active !== 'home' && <nav className="workspace-nav" aria-label="Điều hướng giáo viên">
      {headerLinks.map(item => <a key={item.section} href={item.href}
        aria-current={active === item.section ? 'page' : undefined}>{item.label}</a>)}
    </nav>}
  </header>
}

function Home() {
  const branding = useWebsiteBranding()
  return <>
    <Header workspace active="home" />
    <main className="home shell workspace-home">
      <section className="hero">
        <div className="hero-copy">
          <h1>{branding.welcome}</h1>
          <p className="hero-description">Mỗi bài học, một niềm vui.</p>
          <div className="home-actions">
            <a className="button primary hero-button" href={studyPath()}><Icon name="arrow" /> Bắt đầu buổi học</a>
          </div>
        </div>
        <div className="hero-illustration">
          {branding.theme !== 'DEFAULT' && <img className="home-theme-art" src={themeArt(branding.theme)} alt="" />}
          <span className="home-mascot-book" aria-hidden="true"><Icon name="book" size={28} /></span>
          <QuestMascot variant="hero" artSide="end" className="home-mascot" expression="welcome" message="Ready to teach?" />
        </div>
      </section>
      <nav className="workspace-links" aria-label="Khu giáo viên">
        {workspaceSections.map(item => <a className="panel workspace-game-card" key={item.href} href={item.href} aria-label={item.label}>
          <span className="step-icon mint"><Icon name={item.icon} size={24} /></span>
          <strong>{item.label}</strong><p>{item.description}</p>
        </a>)}
      </nav>
    </main>
  </>
}

function AvatarChoices({ avatars, current, disabled, select, heading = 'Chọn nhân vật của con' }) {
  const [category, setCategory] = useState(0)
  const group = avatarCategories[category]
  const available = new Set([...avatars, current])
  const choices = (group.ids ?? Object.keys(group.characters)).filter(id => available.has(id))
  return <section className="avatar-picker" aria-label="Chọn nhân vật của con">
    <h2>{heading}</h2>
    <div className="avatar-categories" role="group" aria-label="Danh mục nhân vật">
      {avatarCategories.map(({ name, icon }, index) => <button key={name} type="button"
        className="button quiet" aria-pressed={category === index} onClick={() => setCategory(index)}>
        <Animal animal={icon} className="avatar-category-icon" /> {name}
      </button>)}
    </div>
    <div className="avatar-grid">
      {choices.map(avatar => {
        const selected = current === avatar
        return <button type="button" className={'animal-button avatar-choice ' + avatar} key={avatar}
          aria-label={'Chọn ' + avatarName(avatar)} aria-pressed={selected} disabled={disabled || selected}
          onClick={() => select(avatar)}>
          <Animal animal={avatar} />
          <span>{avatarName(avatar)}</span>
          {selected && <span className="tile-badge chosen"><Icon name="check" size={17} /></span>}
        </button>
      })}
    </div>
  </section>
}

// Cô đã chọn bé cho phòng này, nên bé chỉ cần bấm vào nhân vật của mình.
function KidSeats({ seats, disabled, join }) {
  const solo = seats.length === 1
  return <section className="kid-seats" data-solo={solo || undefined} aria-label="Nhân vật của con">
    {!solo && <h2>Con là bạn nào?</h2>}
    {seats.map(seat => <button key={seat.id} type="button" className="kid-seat" disabled={disabled || seat.taken}
      aria-label={seat.taken ? seat.name + ' đã vào lớp' : 'Vào lớp: ' + seat.name} onClick={() => join(seat)}>
      <Animal animal={seat.avatar} /><strong>{seat.name}</strong>
      <span>{seat.taken ? <><Icon name="check" size={18} /> Đã vào lớp</> : <>Vào lớp <Icon name="arrow" size={20} /></>}</span>
    </button>)}
  </section>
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
      <button className="button primary" disabled={!valid || !connected || pending}><PendingLabel pending={pending} label="Đang vào phòng…">Vào lại chỗ của con</PendingLabel></button>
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
  if (view.full) return <Notice code={view.room.capacity === 1 ? 'ROOM_FULL_ONE_TO_ONE' : 'ROOM_FULL'} detail={view.reason}>{rejoin}</Notice>
  if (view.seats) {
    const only = view.seats.length === 1 ? view.seats[0].name : null
    return <section className="child-page guest-welcome">
      <div className="guest-welcome-intro">
        <QuestMascot variant="guide" className="welcome-banner" expression="welcome" animation="pop"
          message={only ? 'Hello, ' + only + '!' : 'Hello! Who are you?'}>
          <h1>Chào {only ?? 'con'}!</h1>
          {view.room.teacherName && <p className="room-host">Giáo viên · <strong>{view.room.teacherName}</strong></p>}
        </QuestMascot>
        {view.reason && <p className="guest-note" role="status">{messageFor(view.reason)}</p>}
        <p className="join-name-hint">Con bấm vào nhân vật của mình để vào lớp nhé!</p>
        {rejoin}
      </div>
      <KidSeats seats={view.seats} disabled={!connected || pending} join={seat => action('join', { pupilId: seat.id })} />
    </section>
  }
  const validName = isPlayerName(name)
  return <section className="child-page guest-welcome">
    <div className="guest-welcome-intro">
      <QuestMascot variant="guide" className="welcome-banner" expression="welcome" animation="pop"
        message={validName ? `Nice to meet you, ${name.trim()}!` : "Hello! What's your name?"}>
        <h1>Chào con!</h1>
        {view.room.teacherName && <p className="room-host">Giáo viên · <strong>{view.room.teacherName}</strong></p>}
      </QuestMascot>
      {view.reason && <p className="guest-note" role="status">{messageFor(view.reason)}</p>}
      <label className="join-name">1. Nhập tên của con
        <input type="text" maxLength={maxDisplayName} placeholder="Ví dụ An" autoComplete="nickname"
          required aria-describedby="join-name-hint" aria-invalid={name.length > 0 && !validName}
          value={name} disabled={pending} onChange={event => setName(event.target.value)} />
      </label>
      <p id="join-name-hint" className="join-name-hint">{validName
        ? 'Chọn một nhân vật để vào phòng nhé!' : 'Con điền tên rồi chọn một nhân vật nhé!'}</p>
      {rejoin}
    </div>
    <AvatarChoices heading="2. Chọn nhân vật của con" avatars={view.avatars} disabled={!validName || !connected || pending}
      select={avatar => action('join', { avatar, name: name.trim() })} />
  </section>
}

function ChildLobby({ view, action, disabled, showResults, panel, setPanel, enterSpace, connected = true }) {
  const { room } = view
  const [name, setName] = useState(view.name ?? '')
  const classmates = view.classroom?.members.filter(member => member.id !== view.classroom.selfId) ?? []

  async function update(endpoint, body) {
    const response = await action(endpoint, body)
    if (response?.view) setPanel(null)
  }

  return <section className="child-page child-lobby">
    <h1>Chào mừng {participantName(view)}!</h1>
    <h2 className="lobby-host">{room.teacherName ? "Phòng học của cô " + room.teacherName : "Phòng học"}</h2>
    {room.state === 'LOBBY' && <>
      <UpcomingGame mode={room.mode} />
      {room.curriculumTitle && <p className="lobby-unit-title" aria-live="polite">{room.curriculumTitle}</p>}
    </>}
    <div className="lobby-profile" data-self="true">
      <span key={view.avatar} className={'animal-disc ' + view.avatar}><Animal animal={view.avatar} /></span>
      <div><strong>{participantName(view)}</strong><span className="lobby-joined"><Icon name="check" size={17} /> Đã vào phòng</span></div>
    </div>
    {view.savings && <p className="lobby-savings">Con có <strong>{view.savings.wallet}</strong> sao để đổi đồ</p>}
    <SavingsGoal savings={view.savings} avatar={view.avatar} />
    {enterSpace && <button type="button" className="button primary lobby-space" onClick={enterSpace}><Icon name="home" /> Vào phòng của con</button>}
    <p className="lobby-wait-status">
      <span className="lobby-wait-dots" aria-hidden="true"><i /><i /><i /></span>
      {!connected ? 'Mình chờ kết nối lại nhé!' : showResults ? "Đang chờ cô mở lượt tiếp theo..." : "Đang chờ cô bắt đầu..."}
    </p>
    {showResults ? <button type="button" className="button secondary lobby-results-link" onClick={showResults}>
      <Icon name="book" /> Xem lại kết quả
    </button> : !view.savings && <>
      <div className="lobby-actions">
        <button type="button" className="button secondary" aria-label="Đổi nhân vật" disabled={disabled}
          aria-expanded={panel === 'AVATAR'} aria-controls="lobby-avatar-options"
          onClick={() => setPanel(panel === 'AVATAR' ? null : 'AVATAR')}><Icon name="retry" /> Đổi nhân vật</button>
        <button type="button" className="button secondary" aria-label="Đặt tên của con" disabled={disabled}
          aria-expanded={panel === 'NAME'} aria-controls="lobby-name-options" onClick={() => {
            setName(view.name ?? '')
            setPanel(panel === 'NAME' ? null : 'NAME')
          }}><Icon name="edit" /> Đổi tên</button>
      </div>
      <div id="lobby-avatar-options" className="lobby-edit" hidden={panel !== 'AVATAR'}>
        <AvatarChoices avatars={view.avatars ?? []} current={view.avatar} disabled={disabled} select={avatar => update('avatar', { avatar })} />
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
    {classmates.length > 0 && <section className="lobby-friends" aria-labelledby="lobby-friends-title">
      <h2 id="lobby-friends-title">Các bạn cùng lớp</h2>
      <ul className="lobby-classmates" role="list" aria-label="Các bạn trong phòng">
        {classmates.map(member => <li key={member.id}>
          <span className={'animal-disc ' + member.avatar}><Animal animal={member.avatar} /></span>
          <strong>{participantName(member)}</strong>
        </li>)}
      </ul>
    </section>}
  </section>
}

const waitingDialogue = ['happy', 'Con sẵn sàng chưa?', 'Mình chuẩn bị học nhé!']
const joinedDialogue = ['happy', 'Có thêm bạn đến rồi!', 'Mình cùng học thật vui nhé!']
const returningDialogue = ['happy', 'Cô trò mình nghỉ một chút nhé!', 'Cô sẽ mở lượt tiếp theo.']

function StudentWaitingRoom({ view, preview, connected, rewardProps, children }) {
  const returning = view.room.state === 'FINISHED'
  const [phase, setPhase] = useState(preview || returning ? 'waiting' : 'welcome')
  const classmates = classmateIds(view)
  const previous = useRef(classmates)
  useEffect(() => {
    const previousIds = new Set(previous.current.split(' '))
    const joined = classmates.split(' ').some(id => id && !previousIds.has(id))
    previous.current = classmates
    if (!preview && connected && !returning && joined) setPhase('joined')
    else if (!classmates) setPhase(current => current === 'joined' ? 'waiting' : current)
  }, [classmates, connected, preview, returning])
  useEffect(() => {
    if (phase === 'waiting') return
    const timer = setTimeout(() => setPhase('waiting'), 5500)
    return () => clearTimeout(timer)
  }, [phase])
  const name = participantName(view)
  const greeting = useMemo(() => ['welcome', 'Hello, ' + name + '!', 'Cô rất vui khi gặp con!'], [name])
  const dialogue = !connected ? ['listening', 'Mình chờ một chút nhé!', 'MeYu đang kết nối lại với cô giáo.'] : returning ? returningDialogue : phase === 'joined' ? joinedDialogue : phase === 'welcome' ? greeting : waitingDialogue
  const theme = view.room.appearance?.theme
  return <div className="student-waiting">
    <ThemeWaitingRoom theme={theme} />
    <RewardStrip {...rewardProps} waiting warm={!preview} name={view.name} reaction={connected ? 'welcome' : 'disconnected'} dialogue={dialogue} />
    {children}
  </div>
}

function classmateIds(view) {
  const { members = [], selfId } = view.classroom ?? {}
  return members.filter(member => member.id !== selfId).map(member => member.id).sort().join(' ')
}

function Child({ view, action, connected, pending, pendingChoice, liveReveal, liveFinish, liveDesk, liveMystery, liveReward, previewPanel, steerAdventure, sendPlace, compact = false }) {
  const { room, round } = view
  const reducedMotion = useReducedMotion(room.appearance?.reduceMotion)
  const { rewardMotion } = useSoundSettings()
  const preview = previewPanel != null
  const [editPanel, setEditPanel] = useState(null)
  const [finishedPage, setFinishedPage] = useState(null)
  const returned = finishedPage?.gameId === room.gameId
  const panel = preview ? previewPanel : (
    room.state === 'LOBBY' && editPanel?.gameId === room.gameId ? editPanel.value
      : room.state === 'FINISHED' && returned && finishedPage.waiting ? 'WAITING' : 'MAIN'
  )

  useScreenSignal({
    code: room.code, gameId: room.gameId, enabled: !preview && connected,
  })

  useEffect(() => {
    if (room.teacherSpeaking && !preview) cancelSpeech()
  }, [room.teacherSpeaking, preview])

  const [wheelMotion, setWheelMotion] = useState(null)
  const previousRound = useRef(null)
  const [retryAttempt, setRetryAttempt] = useState(null)
  const [sentenceProgress, setSentenceProgress] = useState(null)
  const attempt = round?.attemptId
  useEffect(() => {
    const previous = previousRound.current
    if (previous?.gameId === room.gameId && previous.number === round?.number &&
        previous.attempt && attempt && previous.attempt !== attempt) setRetryAttempt(attempt)
    previousRound.current = { gameId: room.gameId, number: round?.number, attempt }
  }, [room.gameId, round?.number, attempt])

  // Cô mở không gian thì bé vào thẳng. Cô đóng hoặc bắt đầu trò mới thì bé về phòng chờ, đồ đã đổi được giữ lại.
  const spaceOpen = Boolean(!preview && room.spaceOpen && view.savings)
  const [leftSpace, setLeftSpace] = useState(false)
  const leaveSpace = useCallback(() => setLeftSpace(true), [])
  useEffect(() => {
    if (!spaceOpen) return setLeftSpace(false)
    if (room.state === 'FINISHED') setFinishedPage({ gameId: room.gameId, waiting: true })
  }, [spaceOpen, room.gameId, room.state])
  if (spaceOpen && !leftSpace) return <Suspense fallback={<LoadingState variant="page" student>MeYu đang mở phòng của con…</LoadingState>}>
    <RoomSpace code={room.code} wallet={view.savings.wallet} calm={reducedMotion} onLeave={leaveSpace} sendPlace={sendPlace} connected={connected} />
  </Suspense>
  const enterSpace = spaceOpen ? () => setLeftSpace(false) : undefined

  let stage
  if (room.mode === 'WORD_RACE' && (room.state.startsWith('ROUND_') ||
      room.state === 'FINISHED' && (!room.race.adventure || panel !== 'WAITING'))) {
    const choose = preview ? undefined : choice => action('choices', {
      gameId: room.gameId, roundId: round.roundId, attemptId: round.attemptId, choice,
    })
    return <>
      {room.race.adventure
        ? <Suspense fallback={<LoadingState variant="page" student={!preview}>Đang tải đường đua…</LoadingState>}>
          <AdventureGameplay key={room.gameId} {...{ view, connected, choose, pendingChoice, liveFinish }}
          studentViewport={!preview}
          onLobby={preview ? undefined : () => setFinishedPage({ gameId: room.gameId, waiting: true })}
          steer={steerAdventure && (lane => {
            if (lane >= 0 && lane <= 2) steerAdventure(room.gameId, room.race.adventure.completedStations, lane)
          })} />
        </Suspense>
        : <RaceGameplay key={room.gameId} {...{ view, connected, choose, pendingChoice, liveReveal }} />}
    </>
  }
  if (room.state === 'FINISHED') {
    const openPage = waiting => setFinishedPage({ gameId: room.gameId, waiting })
    stage = panel === 'WAITING' ? <ChildLobby view={view} connected={connected} showResults={() => openPage(false)} enterSpace={enterSpace} />
      : <ChildResults view={view} animate={liveFinish && !returned && !reducedMotion && rewardMotion !== 'OFF'} onLobby={() => openPage(true)} />
  } else if (room.state === 'LOBBY') {
    stage = <ChildLobby view={view} connected={connected} action={action} disabled={!connected || pending} panel={panel} enterSpace={enterSpace}
      setPanel={value => setEditPanel(value ? { gameId: room.gameId, value } : null)} />
  } else if (room.state === 'INTRO') {
    stage = <section className="child-page play-board classroom-intro">
      <IntroCard card={view.intro} imageRoot={base + '/api/rooms/' + room.code + '/images/'} meetFallback={!preview}
        teacherSpeaking={room.teacherSpeaking} desk={room.playerCount === 1} avatar={view.avatar}
        readOnly={preview} prefer3d={room.prefer3d !== false} liveDesk={liveDesk} />
    </section>
  } else {
    const choose = preview ? undefined : (choice, position, step) => action('choices', { roundId: round.roundId, attemptId: round.attemptId, choice, position, step })
    stage = room.mode === 'SENTENCE_FRAME' ? <SentenceRound key={round.attemptId} view={view} readOnly={preview}
      connected={connected} pending={pending} onOrderProgress={setSentenceProgress} choose={preview ? undefined : choice => action('choices', {
        gameId: room.gameId, roundId: round.roundId, attemptId: round.attemptId, choice,
      })} />
      : round.wheel ? <LuckyWheelRound key={round.attemptId} view={view} connected={connected} blocked={!connected || pending}
      onPhaseChange={setWheelMotion} readOnly={preview} imageRoot={base + '/api/rooms/' + room.code + '/images/'} action={preview ? undefined : action} />
      : round.findObjects ? <FindRound view={view} connected={connected} pending={pending} readOnly={preview}
      imageRoot={base + '/api/rooms/' + room.code + '/images/'}
      choose={preview ? undefined : (choice, step) => action('choices', {
        gameId: room.gameId, roundId: round.roundId, attemptId: round.attemptId, choice, step,
      })}
      reportImage={preview ? undefined : imageId => {
        void fetchJson(base + '/api/rooms/' + room.code + '/find-image', {
          gameId: room.gameId, roundId: round.roundId, attemptId: round.attemptId, imageId,
        }).catch(() => {})
      }} />
      : round.mystery ? <MysteryRound key={round.attemptId} round={round} total={room.totalRounds} connected={connected}
      imageRoot={base + '/api/rooms/' + room.code + '/images/'} motion={liveMystery} blocked={pending || room.teacherSpeaking} readOnly={preview}
      teacherSpeaking={room.teacherSpeaking}
      buzz={preview ? undefined : mysteryVersion => action('buzz', { gameId: room.gameId, roundId: round.roundId,
        attemptId: round.attemptId, mysteryVersion })}
      choose={preview ? undefined : (option, mysteryVersion) => action('mystery-answer', { gameId: room.gameId,
        roundId: round.roundId, attemptId: round.attemptId, option, mysteryVersion })} />
      : round.letters ? <MissingLettersBoard key={round.attemptId} view={view} connected={connected} pending={pending}
      choose={choose} readOnly={preview} liveTiming={compact} liveReveal={liveReveal} />
      : <RoundGame classroom view={view} connected={connected} pendingChoice={room.teacherSpeaking ? null : pendingChoice} liveReveal={liveReveal} choose={choose}
        readOnly={preview} liveTiming={compact} pendingSpoken={pending} liveDesk={liveDesk}
        onSpoken={preview ? undefined : () => action('spoken', { roundId: round.roundId, attemptId: round.attemptId })} />
  }

  if (compact) return <TeachingClassroom preview>{stage}</TeachingClassroom>

  const waiting = room.state === 'LOBBY' || panel === 'WAITING'
  const find = round?.findObjects
  const findReviewWord = !room.teacherSpeaking && find?.target && find.self?.correct === false && !find.self.awaiting
    ? find.prompt ?? find.speech : null
  const completedRound = round?.wheel ? round.wheel.phase === 'REVIEWED'
    : round?.findObjects ? round.findObjects.phase === 'RESOLVED'
    : room.state === 'ROUND_REVEALED'
  const progress = view.intro ? { label: 'Thẻ', number: view.intro.number, total: view.intro.total, completed: view.intro.number }
    : round && room.state.startsWith('ROUND_') ? {
      label: round.wheel ? 'Lượt' : 'Câu',
      number: round.number, total: room.totalRounds, completed: round.number - (completedRound ? 0 : 1),
    } : null
  const orderProgress = sentenceProgress?.attempt === attempt ? sentenceProgress?.progress : view.selection ? "submitted" : null
  const sentenceTip = room.mode === "SENTENCE_FRAME" && room.state === "ROUND_OPEN" && !room.teacherSpeaking
    ? sentenceKind(round) === "ORDER" ? (orderProgress === "submitted" ? "Cùng chờ cô kiểm tra câu nào!"
      : orderProgress === "ready" ? "Con xếp đủ các từ rồi! Hãy xác nhận nhé!" : "Con chạm vào từng từ để tạo thành câu nhé!")
      : "Con đọc nghĩa và chọn từ còn thiếu nhé!" : null
  const rewardProps = {
    rewards: view.rewards, event: preview || !connected || panel === 'WAITING' ? null : liveReward,
    quiet: preview || room.teacherSpeaking, reduceMotion: reducedMotion, mode: room.mode,
  }
  return <>
    {waiting ? <StudentWaitingRoom {...{ view, preview, connected, rewardProps }}>{stage}</StudentWaitingRoom>
      : <>
        <TeachingClassroom preview={preview} theme={room.appearance?.theme ?? 'DEFAULT'}
          header={<RewardStrip {...rewardProps} progress={progress} finished={room.state === 'FINISHED'}
            step={view.intro?.stepId ?? round?.attemptId ?? room.gameId + room.state}
            name={view.name} word={view.answerWord ?? find?.prompt}
            dialogue={!connected ? undefined : findReviewWord ? ['encouraging', null, 'Cùng cô ghi nhớ từ ' + findReviewWord + ' nhé!'] : sentenceTip ? ['sentence-reading', sentenceTip] : undefined}
            reaction={!connected ? 'disconnected' : classroomReaction(view, Boolean(attempt && retryAttempt === attempt), pendingChoice, wheelMotion)}
            warm={!preview && (room.state === 'INTRO' || room.state === 'ROUND_OPEN')} />}>
          {stage}
        </TeachingClassroom>
      </>}
  </>
}

function stopPreviewAction(event, allowSpeaker = false) {
  if (allowSpeaker && event.target.closest?.('.speaker-button')) return
  if (event.type !== 'click' && !['Enter', ' '].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
}

function renderTeacherBoard(view) {
  const keepBoardReadOnly = event => stopPreviewAction(event, true)
  return <div className="teacher-synced-board" onClickCapture={keepBoardReadOnly} onKeyDownCapture={keepBoardReadOnly}>
    <Child view={view} connected previewPanel="MAIN" compact />
  </div>
}

function Notice({ code, teacher, detail, children }) {
  const { logoUrl } = useWebsiteBranding()
  const closed = code === 'ROOM_CLOSED'
  const missing = code === 'ROOM_NOT_FOUND'
  if (closed) return <section className="room-farewell" data-variant={teacher ? 'teacher' : 'student'}>
    {teacher ? <span className="room-farewell-icon" aria-hidden="true"><Icon name="check" size={34} /></span> 
      : <QuestMascot expression="goodbye" size="large" align="center" speechBubble={false} alt="" />}
    <h1 lang={teacher ? undefined : 'en'}>{teacher ? 'Buổi học đã kết thúc' : 'See you next time!'}</h1>
    <p>{teacher ? 'Phòng học đã được đóng thành công.' : 'Hẹn gặp lại con trong buổi học tiếp theo nhé!'}</p>
    {teacher ? <a className="button secondary" href={base + '/'}><Icon name="home" /> Về trang chủ</a> : null}

  </section>
  return <section className="notice child-page">
    <BrandMark logoUrl={logoUrl} className="notice-brand" />
    <h1>{teacher === false && missing ? 'MeYu không tìm thấy phòng của con. Con nhờ cô kiểm tra lại nhé!' : messageFor(code)}</h1>
    {detail && <p>{messageFor(detail)}</p>}
    {children}
    {missing && <a className="button secondary" href={base + '/'}><Icon name="home" /> Về trang chủ</a>}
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
  const branding = useWebsiteBranding()
  const { view, error, connection, checkedAt, connected, liveReveal, liveFinish, liveDesk, liveMystery, liveReward, send, sendPointer, sendPlace, places, pointerListener, steerAdventure } = useRoom(route.code)
  const rewardRequests = useRef(new Map())
  const childStage = useRef(null)
  const activeAction = useRef(null)
  const [operation, setOperation] = useState(null)
  const [recovery, setRecovery] = useState(null)
  const [pointerEnabled, setPointerEnabled] = useState(false)
  const expiryMinutes = useExpiryWarning(view?.room.expiresAt)
  const roundKey = view?.intro?.stepId ?? view?.round?.attemptId ?? view?.room.gameId
  const currentAction = operation?.roundKey === roundKey ? operation : null
  const teacherPage = route.page === 'teacher'
  const currentRecovery = recovery && recovery.roundKey === roundKey ? recovery : null
  const awaitingCheck = Boolean(currentRecovery?.uncertain && checkedAt < currentRecovery.checkAfter)
  const actionsReady = connected && !awaitingCheck && (view?.role !== 'child' || !view.room.teacherSpeaking)

  useLayoutEffect(() => () => cancelSpeech(), [route.code, roundKey])

  useEffect(() => {
    if (view?.role === 'teacher') sessionStorage.setItem('little-english-quest.lastRoom', route.code)
    if (teacherPage && view?.role === 'ended' && sessionStorage.getItem('little-english-quest.lastRoom') === route.code) {
      sessionStorage.removeItem('little-english-quest.lastRoom')
      setPointerEnabled(false)
    }
  }, [view?.role, route.code, teacherPage])

  useEffect(() => () => {
    const request = activeAction.current
    activeAction.current = null
    request?.controller.abort()
  }, [])

  useEffect(() => {
    if (!view?.room.gameId) return
    const gameId = view.room.gameId
    return () => {
      const request = activeAction.current
      if (!teacherPage && request?.gameId === gameId) {
        activeAction.current = null
        request.controller.abort()
      }
    }
  }, [view?.room.gameId, teacherPage])

  async function action(endpoint, body) {
    const active = activeAction.current
    const stopping = teacherPage && endpoint === 'commands' && ['STOP', 'FINISH_EARLY'].includes(body.command)
    const supersede = stopping && active && !['STOP', 'FINISH_EARLY', 'CLOSE'].includes(active.body.command)
    if (!navigator.onLine || !actionsReady || (!supersede && active && (teacherPage || active.roundKey === roundKey))) return
    if (supersede) active.controller.abort()
    const controller = new AbortController()
    const request = { gameId: view?.room.gameId, roundKey, endpoint, body, pending: true, controller }
    activeAction.current = request
    setRecovery(null)
    setOperation(request)
    try {
      const nextView = await send(endpoint, body, controller.signal)
      if (activeAction.current === request) setOperation(null)
      return { view: nextView }
    } catch (failure) {
      if (activeAction.current === request) {
        const uncertain = isUnconfirmedMutation(failure)
        const recovering = failure.code === 'STALE_ATTEMPT' || uncertain
        if (recovering) setRecovery({ endpoint, roundKey, uncertain, checkAfter: failure.checkAfter ?? performance.now(),
          message: teacherPage ? actionErrorMessage(failure) : 'MeYu đang kiểm tra lại với cô giáo. Mình chờ một chút nhé!',
          step: body?.step })
        setOperation(recovering || isCancelledRequest(failure) || endpoint === 'game'
          || ['ROOM_SYNCING', 'TEACHER_SPEAKING'].includes(failure.code)
          ? null : { roundKey, endpoint, body, error: teacherPage ? actionErrorMessage(failure)
            : failure.kind === 'domain' ? failure.message : 'Con nhờ cô kiểm tra giúp nhé!' })
      }
      return { error: failure }
    } finally {
      if (activeAction.current === request) activeAction.current = null
    }
  }

  const choiceResolved = step => (step == null ? view?.selection : (view?.round?.letters?.step ?? view?.round?.findObjects?.self?.attempts) > step)
    || view?.room.state === 'ROUND_REVEALED'
  const spokenResolved = view?.spokenReady || view?.room.state === 'ROUND_REVEALED'
  const recoveredSubmission = currentRecovery?.uncertain &&
    ((currentRecovery.endpoint === 'choices' && choiceResolved(currentRecovery.step)) || (currentRecovery.endpoint === 'spoken' && spokenResolved))
  const actionError = (currentRecovery && currentRecovery.endpoint !== 'game' && !recoveredSubmission && !awaitingCheck
    ? (teacherPage || !currentRecovery.uncertain ? currentRecovery.message : 'MeYu chưa xác nhận được. Con nhờ cô kiểm tra giúp nhé!') : null) ?? (
    (currentAction?.endpoint === 'choices' && choiceResolved(currentAction.body?.step)) ||
    (currentAction?.endpoint === 'spoken' && spokenResolved) ? null : currentAction?.error
  )
  const notice = error ?? (view?.role === 'ended' ? view.reason : null)
    ?? (teacherPage && view && view.role !== 'teacher' ? 'TEACHER_ONLY' : null)
    ?? (!teacherPage && view?.role === 'teacher' ? 'TEACHER_SESSION' : null)

  const roomTitle = teacherPage ? view?.lessonName || 'Phòng giáo viên' : 'Phòng học'
  const appearance = view?.room.appearance
  const palette = appearance?.palette ?? 'GARDEN'
  useEffect(() => {
    document.title = roomTitle + ' · ' + branding.name
  }, [roomTitle, branding.name])

  if (teacherPage && view?.role === 'teacher' && !notice) {
    return <RoomSoundProvider value={view.room.sound}><main className="teacher-page" data-room-state={view.room.state} data-website-palette={palette} data-room-theme={appearance?.theme}
      data-reduce-motion={appearance?.reduceMotion || undefined}>
      <ErrorBoundary><Suspense fallback={<LoadingState variant="page">Đang tải phòng học…</LoadingState>}>
        <Teacher view={view} connected={connected && !awaitingCheck} connection={awaitingCheck ? 'checking' : connection} action={action} expiryMinutes={expiryMinutes}
          operation={operation?.pending ? operation : null} actionError={actionError} liveMystery={liveMystery} liveReveal={liveReveal}
          sendPointer={sendPointer} places={places} renderBoard={renderTeacherBoard} rewardRequests={rewardRequests}
          pointerEnabled={pointerEnabled} setPointerEnabled={setPointerEnabled} />
      </Suspense></ErrorBoundary>
    </main></RoomSoundProvider>
  }

  return <RoomSoundProvider value={view?.room.sound}><div className="room-frame" data-student-accessibility={!teacherPage || undefined} data-room-state={view?.role === 'child' ? view.room.state : undefined} data-website-palette={palette} data-room-theme={appearance?.theme}
    data-reduce-motion={appearance?.reduceMotion || undefined}>
    <Header avatar={view?.avatar} name={view?.name} child={!teacherPage} showName={view?.room.state !== 'LOBBY'}
      theme={teacherPage ? undefined : appearance?.theme} />
    <main ref={childStage} className={'shell room-content' + (!teacherPage ? ' child-room-content' : '') +
      (notice === 'ROOM_CLOSED' ? ' room-farewell-main' : '')}>
      {view?.role === 'child' && !notice && <TeacherPointerOverlay view={view} connected={connection === 'connected'}
        listener={pointerListener} stage={childStage} />}
      {notice ? <Notice code={notice} teacher={teacherPage} /> : <>
        {['checking', 'reconnecting', 'fallback', 'offline'].includes(connection) &&
          <p className="connection ui-feedback" data-tone={connection === 'fallback' ? 'info' : 'warning'}
            data-connection={connection} role="status"><Icon name="wait" /> {teacherPage ? connectionMessages[connection]
              : connection === 'fallback' ? 'MeYu đang cập nhật phòng của con.' : 'MeYu đang kết nối lại với cô giáo.'}</p>}
        {view?.role === 'child' && expiryMinutes != null && view.room.canExtend === false &&
          <p role="status" className="room-expiry"><Icon name="wait" /> Phòng sắp đóng. Con cứ chơi cùng cô nhé!</p>}
        {actionError && <p className="error action-error" role="alert">{actionError}</p>}
        {!view && connection === 'connecting' && <LoadingState variant="page" student={!teacherPage}>{teacherPage ? 'Đang mở phòng…' : 'MeYu đang chuẩn bị phòng học cho con.'}</LoadingState>}
        <ErrorBoundary child={!teacherPage}>
          {view?.role === 'guest' && <Guest view={view} connected={connected && !awaitingCheck} action={action} pending={currentAction?.pending} />}
          {view?.role === 'child' && <Child view={view} connected={connected && !awaitingCheck} action={action} pending={currentAction?.pending} liveReveal={liveReveal}
            steerAdventure={connection === 'connected' ? steerAdventure : undefined} sendPlace={sendPlace}
            liveFinish={liveFinish} liveDesk={liveDesk} liveMystery={liveMystery} liveReward={liveReward}
            pendingChoice={connected && currentAction?.pending ? currentAction.body.choice : null} />}
        </ErrorBoundary>
      </>}
    </main>
  </div></RoomSoundProvider>
}

function App() {
  const url = useRouteUrl()
  const pathname = withoutBase(url.split('?')[0])
  const branding = useWebsiteBranding()
  const route = roomRoute(pathname)
  const params = new URLSearchParams(url.split('?')[1])
  const racePreview = ['/lessons', '/lessons/', '/vocabulary', '/vocabulary/'].includes(pathname)
    && params.get('view') === 'games' && params.get('game') === 'WORD_RACE'
  const workspace = workspaceRoute(url)
  const label = racePreview ? 'Word Race' : workspace?.game && vocabularyModes[workspace.game]?.title || workspace?.label || 'Không tìm thấy trang'
  const title = workspace?.section === 'home' ? branding.name : label + ' · ' + branding.name
  useLayoutEffect(() => { if (!route) document.title = title }, [title, Boolean(route)])
  if (route) return <Room key={pathname} route={route} />
  if (pathname === '/') return <Home />
  if (/^\/website-settings\/?$/.test(pathname)) return <><Header workspace active="settings" />
    <ErrorBoundary workspace key={pathname}><TeacherLibrary websitePage /></ErrorBoundary></>
  const lesson = /^\/lessons(?:\/([0-9a-f-]{36}))?\/?$/i.exec(pathname)
  if (lesson || /^\/vocabulary\/?$/.test(pathname)) {
    const mode = params.get('view')
    if (racePreview) {
      return <ErrorBoundary workspace fallbackHeader={<Header workspace active="games" />} key={pathname + ':race'}><Suspense fallback={<LoadingState variant="page">Đang mở Word Race…</LoadingState>}><WordRacePreview /></Suspense></ErrorBoundary>
    }
    const active = workspace?.section
    if (active === 'world') {
      const header = <Header workspace active={active} />
      return <ErrorBoundary workspace fallbackHeader={header} key="world"><Suspense fallback={<>{header}<LoadingState variant="page">Đang mở không gian của bé…</LoadingState></>}>
        <WorldPreview header={header} /></Suspense></ErrorBoundary>
    }
    return <><Header workspace active={active} /><ErrorBoundary workspace key={pathname + ':' + mode}>
      <TeacherLibrary lessonId={lesson?.[1]} />
    </ErrorBoundary></>
  }
  return <><Header /><main className="shell"><Notice code="ROOM_NOT_FOUND" /></main></>
}

function DemoApp() {
  const pathname = withoutBase(useRouteUrl().split('?')[0])
  return <DemoGate>{!roomRoute(pathname) && <DemoBar home={pathname === '/'} />}<App /></DemoGate>
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary root><WebsiteBrandingProvider><AudioProvider>{isDemo ? <DemoApp /> : <App />}</AudioProvider></WebsiteBrandingProvider></ErrorBoundary>,
)

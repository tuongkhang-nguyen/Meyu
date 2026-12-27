import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Animal, Icon, Star, participantLabels, participantName } from './art.jsx'
import { SpeakerButton } from './audio.jsx'
import { pointerScope, samePointerScope, TeacherPointerOverlay, useTeacherPointer } from './teacher-pointer.jsx'
import { RaceGameplay, useRaceCountdown } from './word-race/race-gameplay.jsx'
import { centeredChoiceModes, ChoiceContent, choiceLabel, IntroCard, Picture, RoundClue, TeacherGameHeader, UpcomingGame, vocabularyModes } from './play.jsx'
import { LetterResult, LetterWord } from './missing-letters.jsx'
import { SentenceRound } from './sentence-round.jsx'
import { FindRound } from './find-round.jsx'
import { LuckyWheelRound, LuckyWheelSummary } from './lucky-wheel.jsx'
import { MysteryRound } from './mystery-picture.jsx'
import { ClassReport, RelayReport } from './report.jsx'
import { RoomGameHistory, RoomGamePicker } from './room-games.jsx'
import { RelayBoard, RelayTeacherControls, RelayTeacherRound } from './relay.jsx'
import { connectionMessages, fetchJson, isPlayerName, isUnconfirmedMutation, maxDisplayName, teachingBoardView, completeSentence } from './room.js'
import { ScreenStatus, useScreenPolling } from './student-screen.jsx'
import { BrandMark, BrandName } from './brand.jsx'
import { useWebsiteBranding } from './website.jsx'
import { PupilPicker, worldPath } from './pupil-picker.jsx'
import { ThemeMotifs } from './theme-motifs.jsx'
import { teacherQuickActions } from './teacher-quick-actions.js'
import { TeacherActionMenu, TeacherGameplayLayout, TeacherPrimaryActions, TeacherRoundActions } from './teacher-controls.jsx'

const AdventureGameplay = lazy(() => import('./word-race/adventure-gameplay.jsx').then(module => ({ default: module.AdventureGameplay })))
const AdventureControls = lazy(() => import('./word-race/adventure-gameplay.jsx').then(module => ({ default: module.AdventureControls })))

function Invite({ code, primary = false, label = 'Sao chép link' }) {
  const url = location.origin + '/join/' + code
  const [status, setStatus] = useState(null)
  const [copying, setCopying] = useState(false)
  const field = useRef(null)
  const copyingRef = useRef(false)
  const fallback = status === 'fallback'

  useEffect(() => {
    if (fallback) {
      field.current.focus()
      field.current.select()
    }
  }, [fallback])

  async function copy() {
    if (copyingRef.current) return
    copyingRef.current = true
    setStatus(null)
    setCopying(true)
    try {
      await navigator.clipboard.writeText(url)
      setStatus('copied')
    } catch {
      setStatus('fallback')
    } finally {
      copyingRef.current = false
      setCopying(false)
    }
  }

  return <div className="teacher-invite" aria-busy={copying || undefined}>
    <button type="button" className={'button ' + (primary ? 'primary' : 'secondary')} disabled={copying} onClick={copy}>
      <Icon name="link" size={18} /> {copying ? 'Đang sao chép…' : label}
    </button>
    {fallback && <input ref={field} aria-label="Link mời" readOnly value={url} onFocus={event => event.target.select()} />}
    <p className="teacher-copy-message" role="status" data-micro-success={status === 'copied' || undefined}>{fallback ? 'Đã chọn link. Cô có thể sao chép bằng bàn phím.'
      : status === 'copied' ? 'Đã sao chép link mời' : null}</p>
  </div>
}

function TeacherMenu({ label, children }) {
  const menu = useRef(null)
  useEffect(() => {
    function dismiss(event) {
      if (menu.current?.open && !menu.current.contains(event.target)) menu.current.open = false
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [])

  function handleKey(event) {
    if (event.key !== 'Escape' || !event.currentTarget.open) return
    event.stopPropagation()
    event.currentTarget.open = false
    event.currentTarget.querySelector('summary').focus()
  }

  return <details ref={menu} className="teacher-menu" name="teacher-menu" onKeyDown={handleKey}>
    <summary className="button quiet">{label} <span aria-hidden="true">⋯</span></summary>
    <div className="teacher-menu-items">{children}</div>
  </details>
}

function TeacherHeader({ room, lessonName, connected, connection, lobby, roomMenu }) {
  const branding = useWebsiteBranding()
  const [openTitle, setOpenTitle] = useState(null)
  const expanded = openTitle === lessonName
  return <header className="teacher-top">
    <ThemeMotifs theme={room.appearance?.theme} placement="header" />
    <div className="teacher-identity">
      <BrandMark logoUrl={branding.logoUrl} />
      <div className="teacher-title">
        <BrandName as="p" className="teacher-brand-name" name={branding.name} />
        <h1><button type="button" title={lessonName} aria-expanded={expanded} aria-controls={expanded ? 'teacher-full-title' : undefined}
          onClick={() => setOpenTitle(expanded ? null : lessonName)}>{lessonName}</button></h1>
        {expanded && <p className="teacher-full-title" id="teacher-full-title">{lessonName}</p>}
        <div className="teacher-context">
          {room.teacherName && <p className="teacher-host">Giáo viên <strong>{room.teacherName}</strong></p>}
          <p className="teacher-room-code">Phòng <strong>{room.code}</strong></p>
          {room.usingDefaultImages && <small role="status">Đang sử dụng ảnh kiểm thử</small>}
        </div>
      </div>
    </div>
    <div className="teacher-tools">
      {(!connected || connection === 'fallback') && <p role="status" className="teacher-connection">
        <Icon name="wait" size={16} /> {connectionMessages[connection]}
      </p>}
      {!lobby && <Invite code={room.code} />}
      {roomMenu}
    </div>
  </header>
}

function RoomSeats({ seats, block, choose }) {
  return <section className="room-seats" aria-labelledby="room-seats-title">
    <h3 id="room-seats-title">Bé học hôm nay</h3>
    {seats ? <ul>{seats.map(seat => <li key={seat.id}><Animal animal={seat.avatar} />
      <span><strong>{seat.name}</strong><small>{seat.taken ? 'Đã vào phòng' : 'Đang chờ bé vào'}</small></span></li>)}</ul>
      : <p>Cô chưa chọn bé. Bé sẽ tự nhập tên, và sao không được giữ lại sau buổi học.</p>}
    <div className="create-actions"><button type="button" className="button secondary" disabled={block} onClick={choose}>
      <Icon name="users" size={18} /> {seats ? 'Đổi bé' : 'Chọn bé'}</button></div>
  </section>
}

// Bé chỉ vào được không gian của mình khi cô mở. Bắt đầu trò mới thì không gian tự đóng.
function SpaceSwitch({ room, seats, block, operation, action }) {
  if (!seats) return null
  const inside = seats.some(seat => seat.taken), pending = operation?.endpoint === 'space'
  return <button type="button" className={'button ' + (room.spaceOpen ? 'primary' : 'secondary')} disabled={block || !room.spaceOpen && !inside}
    title={inside ? undefined : 'Chờ bé vào phòng rồi cô mở nhé.'} onClick={() => action('space', { open: !room.spaceOpen })}>
    <Icon name={room.spaceOpen ? 'lock' : 'heart'} size={18} /> {pending ? room.spaceOpen ? 'Đang đóng…' : 'Đang mở…' : room.spaceOpen ? 'Đóng không gian của bé' : 'Mở không gian của bé'}</button>
}

function SeatsDialog({ seats, capacity, block, action, onClose }) {
  const dialog = useRef(null)
  useEffect(() => { dialog.current.showModal() }, [])
  const taken = (seats ?? []).filter(seat => seat.taken).map(seat => seat.id)
  const [chosen, setChosen] = useState(() => (seats ?? []).map(seat => seat.id))
  return <dialog ref={dialog} className="close-room-dialog" aria-labelledby="seats-dialog-title" onClose={onClose}>
    <form onSubmit={event => {
      event.preventDefault()
      if (block) return
      dialog.current.close()
      action('pupils', { pupilIds: [...new Set([...taken, ...chosen])] })
    }}>
      <h2 id="seats-dialog-title">Chọn bé học hôm nay</h2>
      <PupilPicker value={chosen} onChange={setChosen} capacity={capacity} locked={taken} titled />
      <div className="create-actions">
        <button type="button" className="button secondary" onClick={() => dialog.current.close()}>Hủy</button>
        <button className="button primary" disabled={block}>Lưu lựa chọn</button>
      </div>
    </form>
  </dialog>
}

export function RoundStage() {
  return <ol className="lesson-stages" role="list" aria-label="Giai đoạn buổi học">
    <li aria-current="step"><Icon name="hand" size={16} /> Chơi</li>
  </ol>
}

function PlayerStatus({ player, round, speaking, revealed, imageRoot, showLetters = true }) {
  if (player.letters) {
    const { filled, blanks, complete } = player.letters
    const progress = Object.keys(filled).length
    return <div className="player-status">
      {showLetters && <LetterWord letters={player.letters} />}
      {revealed ? <LetterResult letters={player.letters} /> : <span className="player-result" data-tone="waiting">
        <Icon name={complete ? 'picked' : 'wait'} size={15} /> {progress}/{blanks.length} chữ
      </span>}
    </div>
  }
  let status = ['check', 'Đã tham gia', 'joined']
  if (round && speaking) {
    if (revealed) status = player.speakingMark == null ? ['wait', 'Chưa đánh giá', 'waiting']
      : player.speakingMark ? ['check', 'Đã nói được', 'right'] : ['retry', 'Thử thêm', 'wrong']
    else status = player.spokenReady ? ['picked', 'Đã báo nói xong', 'picked'] : ['wait', 'Đang luyện nói', 'waiting']
  } else if (round) {
    if (!player.selection) status = ['wait', revealed ? 'Đã bỏ qua' : 'Chưa chọn', 'waiting']
    else if (player.correct === true) status = ['check', 'Đúng', 'right']
    else if (player.correct === false) status = ['close', 'Chưa đúng', 'wrong']
    else status = ['picked', 'Đã chọn', 'picked']
  }
  const selection = !speaking && round && player.selection
  const label = selection && choiceLabel(round, selection)
  const picture = selection && round.pictures?.[selection]
  const word = picture && player.selectedWord !== label ? player.selectedWord : null

  return <span className="player-status">
    {selection && <span className="player-selection" title={word ? `${label} · ${word}` : label}>
      {picture && <span className="roster-picture"><Picture picture={picture} imageRoot={imageRoot} /></span>}
      <span>{label}{word && <> · <span className="player-word" lang="en">{word}</span></>}</span>
    </span>}
    <span className="player-result" data-tone={status[2]}><Icon name={status[0]} size={15} /> {status[1]}</span>
  </span>
}

function useRejoinCode(code) {
  const request = useRef(null)
  const [result, setResult] = useState(null)
  useEffect(() => () => request.current?.abort(), [])

  function clear() {
    request.current?.abort()
    request.current = null
    setResult(null)
  }

  async function issue(playerId) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setResult({ pending: true })
    try {
      const ticket = await fetchJson('/api/rooms/' + code + '/players/' + playerId + '/rejoin-code', {}, controller.signal)
      if (!controller.signal.aborted) setResult(ticket)
    } catch (error) {
      if (!controller.signal.aborted) setResult({ error: error.message })
    } finally {
      if (request.current === controller) request.current = null
    }
  }

  return { result, issue, clear }
}

function RejoinCodeResult({ result }) {
  return <>
    {result?.pending && <p role="status">Đang tạo mã…</p>}
    {result?.code && <p role="status">Mã vào lại <strong className="teacher-rejoin-code">{result.code}</strong><br />
      Gửi riêng cho bé. Mã dùng một lần trong tối đa 3 phút.</p>}
    {result?.error && <p role="alert">{result.error}</p>}
  </>
}

function Roster({ code, players, round, speaking, imageRoot, revealed, connected, block, action, mark, publishFind, count, capacity, screens,
  invitedSpeakerId, inviteSpeaker, wheel, assignWheel, rewardRequests }) {
  const focusedControl = useRef(null)
  const editDialog = useRef(null)
  const kickDialog = useRef(null)
  const rejoinDialog = useRef(null)
  const rejoin = useRejoinCode(code)
  const [target, setTarget] = useState(null)
  const [name, setName] = useState('')
  const targetPresent = players.some(player => player.id === target?.id)
  const [awarded, setAwarded] = useState(null)
  useEffect(() => {
    if (!awarded) return
    const timer = setTimeout(() => setAwarded(null), 2400)
    return () => clearTimeout(timer)
  }, [awarded])
  async function giveStar(event, player) {
    if (event.detail > 1) return
    const existing = rewardRequests.current.get(player.id)
    const requestId = existing ?? crypto.randomUUID()
    rewardRequests.current.set(player.id, requestId)
    const response = await action('players/' + player.id + '/reward', { requestId })
    if (response?.view || (!existing && response?.error && !isUnconfirmedMutation(response.error)))
      rewardRequests.current.delete(player.id)
    if (response?.view?.players?.some(member => member.id === player.id)) {
      setAwarded({ pupil: player.id })
    }
  }
  const labels = participantLabels(players)
  const entries = players.map((player, index) => {
    const findResult = round?.findObjects?.players?.[player.id]
    const submitted = Boolean(findResult || round && (speaking ? (revealed ? player.speakingMark != null : player.spokenReady) : player.selection))
    return { player, displayName: labels[index], submitted, findResult, wheelTurns: wheel?.progress?.pupilTurns?.[player.id] ?? 0 }
  }).sort((a, b) => Number(a.submitted) - Number(b.submitted))
  const playerOrder = entries.map(({ player }) => player.id).join(',')

  useLayoutEffect(() => {
    if (focusedControl.current?.isConnected && document.activeElement === document.body) {
      focusedControl.current.focus({ preventScroll: true })
    }
  }, [playerOrder])

  function openPlayerDialog(player, dialog) {
    setTarget(player)
    if (dialog === editDialog) setName(player.name ?? '')
    if (dialog === rejoinDialog) rejoin.issue(player.id)
    dialog.current.showModal()
  }

  function closePlayerDialog() {
    setTarget(null)
    rejoin.clear()
    if (target) document.getElementById('player-menu-' + target.id)?.focus()
  }

  return <section className="panel roster" aria-labelledby="roster-title" data-wheel={Boolean(wheel) || undefined}
    data-solo={capacity === 1 || undefined}>
    <div className="roster-heading">
      <h2 id="roster-title"><Icon name="users" size={20} /> {capacity === 1 ? 'Bé đang học' : 'Các bé trong phòng'}</h2>
      {connected && <span className="roster-count">{count}</span>}
    </div>
    {!connected && <p className="roster-sync ui-feedback" data-tone="warning" role="status"><Icon name="wait" size={16} />
      Danh sách đang chờ đồng bộ.</p>}
    {players.length === 0 ? connected && <div className="roster-empty"><Icon name="users" size={29} />
      <p>{capacity === 1 ? 'Đang chờ bé tham gia…' : 'Đang chờ các bé tham gia…'}</p></div> :
      <ul aria-labelledby="roster-title" tabIndex={0} onFocus={event => { focusedControl.current = event.target }}
        onBlur={event => {
          const control = event.target
          queueMicrotask(() => {
            if (focusedControl.current === control && document.activeElement !== control) focusedControl.current = null
          })
        }}>{entries.map(({ player, displayName, submitted, findResult, wheelTurns }) => {
        const status = (
          <span id={'player-status-' + player.id} className="roster-status">
            {round?.findObjects ? <span className="find-roster-status">{findResult
              ? findResult.awaiting ? 'Đang chờ công bố' : findResult.correct ? 'Đã tìm đúng' : 'Đã trả lời sai' : 'Chưa trả lời'}
              {findResult?.word && <> · <strong lang="en">{findResult.word}</strong></>}</span> : round && !wheel && <PlayerStatus player={player} round={round} speaking={speaking} revealed={revealed} imageRoot={imageRoot} showLetters={false} />}
            {connected && !player.letters && <ScreenStatus screen={screens.get(player.id)} />}
            {!wheel && player.rewards && <span className="roster-rewards">
              {player.rewards.sessionStars} sao buổi học{player.rewards.score > 0 && <> · {player.rewards.score} điểm</>}
              {player.savings && <> · ví {player.savings.wallet} sao</>}
            </span>}
            {wheel?.progress && <span className="wheel-roster-status">
              <span>{wheelTurns ? `${wheelTurns} lượt` : 'Chưa chơi'}</span>
              {wheel.pupil?.id === player.id && <span className="wheel-roster-badge">
                {wheel.pupilSpinUnlocked ? 'Được quay' : 'Tới lượt'}
              </span>}
            </span>}
          </span>
        )
        return <li key={player.id} data-submitted={submitted} data-screen={screens.get(player.id)?.status} data-letter-preview={Boolean(player.letters) || undefined}
          data-speaking={invitedSpeakerId === player.id} data-wheel-assigned={wheel?.pupil?.id === player.id || undefined}>
          <div className="roster-player" aria-describedby={'player-status-' + player.id}>
            <span className={'animal-disc ' + player.avatar}><Animal animal={player.avatar} /></span>
            <span className="player-name">
              <span className="roster-name" title={displayName}>{displayName}</span>
              {wheel ? player.rewards && <span className="wheel-roster-stars" title={player.rewards.sessionStars + ' sao buổi học'}>
                <Star /> {player.rewards.sessionStars}<span className="classroom-sr-only"> sao buổi học</span>
              </span> : player.letters ? <ScreenStatus screen={screens.get(player.id)} /> : status}
            </span>
          </div>
          {wheel && status}
          <div className={'roster-row-actions' + (assignWheel ? ' wheel-roster-actions' : '')}>
            {assignWheel && <button type="button" className="roster-menu-toggle wheel-assign" aria-label={'Chọn ' + displayName + ' thực hiện lượt'}
              title={'Chọn ' + displayName + ' thực hiện lượt'} disabled={block || wheel.pupil?.id === player.id}
              onClick={() => assignWheel(player.id)}><Icon name={wheel.pupil?.id === player.id ? 'check' : 'hand'} size={18} /></button>}
            <button type="button" className="roster-menu-toggle reward-button" disabled={block}
              aria-label={'Thưởng sao cho ' + displayName} title="Thưởng sao" onClick={event => giveStar(event, player)}><Star />+1</button>
            <TeacherActionMenu buttonId={'player-menu-' + player.id} buttonClass="roster-menu-toggle"
              label={'Tùy chọn của ' + displayName} triggerContent="⋯">
              {player.savings ? <a className="button quiet" href={worldPath(player.savings.pupilId)} target="_blank" rel="noopener">Không gian của bé</a>
                : <button type="button" className="button quiet" disabled={block} aria-label={'Sửa tên ' + displayName}
                  onClick={() => openPlayerDialog(player, editDialog)}>Đổi tên</button>}
              <button type="button" className="button quiet" disabled={block}
                onClick={() => openPlayerDialog(player, rejoinDialog)}>Tạo mã vào lại</button>
              <button type="button" className="button quiet danger-action" disabled={block} aria-label={'Mời bạn ra · ' + displayName}
                onClick={() => openPlayerDialog(player, kickDialog)}>Mời bạn ra</button>
            </TeacherActionMenu>
          </div>
          {player.letters && <div className="roster-letter-preview">
            <LetterWord letters={player.letters} />
            {status}
          </div>}
          {awarded?.pupil === player.id &&
            <p className="roster-awarded" role="status">Đã thưởng sao cho {displayName}</p>}
          {publishFind && findResult?.awaiting && <button type="button" className="button quiet roster-publish"
            aria-label={'Công bố kết quả cho ' + displayName} disabled={block}
            onClick={() => publishFind(player.id, findResult.attempts)}>Công bố lượt này</button>}
          {speaking && round && !revealed && <div className="speaking-marks">
            {invitedSpeakerId === player.id ?
              <button type="button" className="button secondary speaking-turn-end" disabled={block}
                onClick={() => inviteSpeaker(player.id, true)}>Xong lượt</button> :
              <button type="button" className="button secondary" disabled={block}
                aria-label={(invitedSpeakerId ? 'Đổi bạn sang ' : 'Mời bé nói ') + displayName}
                onClick={() => inviteSpeaker(player.id, false)}>{invitedSpeakerId ? 'Đổi bạn' : 'Mời bé nói'}</button>}
            <button type="button" className="button secondary" disabled={block} aria-pressed={player.speakingMark === true}
              onClick={() => mark(player.id, true)}>Đã nói được</button>
            <button type="button" className="button secondary" disabled={block} aria-pressed={player.speakingMark === false}
              onClick={() => mark(player.id, false)}>Thử thêm</button>
          </div>}
        </li>
      })}</ul>}
    <dialog ref={editDialog} className="close-room-dialog" aria-labelledby="edit-player-title" onClose={closePlayerDialog}>
      <form onSubmit={event => {
        event.preventDefault()
        if (block || !targetPresent || !isPlayerName(name)) return
        editDialog.current.close()
        action('players/' + target.id + '/name', { name: name.trim() })
      }}>
        <h2 id="edit-player-title">Đổi tên hiển thị</h2>
        <label className="teacher-name-field roster-name-field">Tên hiển thị
          <input value={name} required maxLength={maxDisplayName} placeholder={target && participantName({ avatar: target.avatar })}
            onChange={event => setName(event.target.value)} autoFocus />
        </label>
        <div className="create-actions">
          <button type="button" className="button secondary" onClick={() => editDialog.current.close()}>Hủy</button>
          <button className="button primary" disabled={block || !targetPresent || !isPlayerName(name)}>Lưu tên</button>
        </div>
      </form>
    </dialog>
    <dialog ref={rejoinDialog} className="close-room-dialog" aria-labelledby="rejoin-player-title" onClose={closePlayerDialog}>
      <form method="dialog">
        <h2 id="rejoin-player-title">Mã vào lại</h2>
        <RejoinCodeResult result={rejoin.result} />
        <div className="create-actions"><button className="button secondary" autoFocus>Đóng</button></div>
      </form>
    </dialog>
    <dialog ref={kickDialog} className="close-room-dialog" aria-labelledby="kick-player-title" onClose={closePlayerDialog}>
      <form method="dialog">
        <h2 id="kick-player-title">Mời bạn ra khỏi phòng?</h2>
        <p>{target && participantName(target)} có thể dùng link mời để vào lại.</p>
        <div className="create-actions">
          <button className="button secondary" autoFocus>Giữ bạn lại</button>
          <button type="button" className="button end-room-button" disabled={block || !targetPresent} onClick={() => {
            kickDialog.current.close()
            action('commands', { command: 'KICK', playerId: target.id })
          }}>Mời bạn ra</button>
        </div>
      </form>
    </dialog>
  </section>
}

function QuestionOptions({ view, imageRoot, revealed }) {
  const { room, round, answer, players } = view
  return <ul className="teacher-options shared-answer-grid" data-pointer-board="board:options" data-answer-count={round.options.length} aria-label="Các phương án">
    {round.options.map(choice => {
      const correct = revealed && choice === answer
      const votes = players.filter(player => player.selection === choice).length
      return <li key={choice} className="teacher-option" data-correct={correct}>
        <div className="teacher-option-content" data-pointer-target={'option:' + choice} data-pointer-art={round.pictures?.[choice] ? true : undefined}>
          <ChoiceContent round={round} choice={choice} mode={room.mode} imageRoot={imageRoot} />
          {round.pictures?.[choice] && <span className="teacher-option-label">{choiceLabel(round, choice)}</span>}
        </div>
        <div className="teacher-option-summary" data-empty={!(votes > 0 || revealed) || undefined}>
          <span className="teacher-option-count" aria-label={votes + ' bé chọn'}>{votes} bé</span>
          <strong className="teacher-answer" data-empty={!correct || undefined}
            data-pointer-target={correct ? 'answer-word' : undefined}><Icon name="check" size={16} /> Đáp án đúng</strong>
        </div>
      </li>
    })}
  </ul>
}

export function Teacher({ view, connected, connection, action, operation, actionError, expiryMinutes, liveMystery, liveReveal,
  sendPointer, renderBoard, pointerEnabled, setPointerEnabled, rewardRequests }) {
  const { room, round, players, intro, relay } = view
  const closeDialog = useRef(null)
  const stopDialog = useRef(null)
  const revealDialog = useRef(null)
  const finishEarlyDialog = useRef(null)
  const [choosingSeats, setChoosingSeats] = useState(false)
  const { data: screenList } = useScreenPolling(connected && players.length ? '/api/rooms/' + room.code + '/screens' : null)
  const screens = new Map((screenList ?? []).map(screen => [screen.playerId, screen]))
  const names = participantLabels(players)
  const stageTitle = useRef(null)
  const returningToLobby = useRef(false)
  const focusAfterStart = useRef(false)
  const game = vocabularyModes[room.mode]
  const speaking = room.mode === 'SAY_IT'
  const spelling = room.mode === 'MISSING_LETTERS'
  const mystery = round?.mystery
  const find = round?.findObjects
  const wheel = round?.wheel
  const hintSent = spelling && Object.keys(round?.letters?.hints ?? {}).length > 0
  const lobby = room.state === 'LOBBY'
  const revealed = room.state === 'ROUND_REVEALED'
  const finished = room.state === 'FINISHED'
  const race = room.mode === 'WORD_RACE'
  const adventure = room.race?.adventure
  const raceCue = useRaceCountdown(race && !adventure && round?.number === 1 ? room.timing : null)
  const total = room.totalRounds ?? 3
  const liveRound = Boolean(round && !finished)
  const standardRound = Boolean(round && !relay && !mystery && !find && !wheel)
  const lessonName = view.lessonName || (game ? 'Bài từ vựng' : 'Farm Animals')
  const imageRoot = '/api/rooms/' + room.code + '/images/'
  const remaining = Math.max(0, room.playerCount - room.submittedCount)
  const allSubmitted = room.playerCount > 0 && remaining === 0
  const block = Boolean(operation || !connected)
  const pendingCommand = operation?.body.command
  const canStop = !lobby && !finished && !block
  const canFinishEarly = Boolean((intro || liveRound) && !race && room.mode !== 'LUCKY_WHEEL' && !speaking && !relay)

  useEffect(() => {
    stopDialog.current?.close()
    finishEarlyDialog.current?.close()
  }, [room.gameId, lobby, finished])
  const pendingReadingPrompt = operation?.endpoint === 'settings' ? operation.body.showReadingPrompt : undefined
  const count = standardRound ? `${room.submittedCount}/${room.playerCount} ${speaking ? 'bé đã báo nói xong' : spelling ? 'bé đã ghép xong' : 'bé đã chọn'}`
    : `${players.length}/${room.capacity ?? 6} bé`
  const attempt = round?.attemptId

  useEffect(() => {
    revealDialog.current.close()
  }, [attempt, revealed])

  useEffect(() => {
    if (lobby && returningToLobby.current) {
      returningToLobby.current = false
      stageTitle.current?.focus()
    }
    if (!lobby && focusAfterStart.current) {
      focusAfterStart.current = false
      stageTitle.current?.focus()
    }
  }, [lobby])

  const command = (command, fields = {}) => action('commands', {
    command,
    gameId: room.gameId,
    roundId: round?.roundId,
    attemptId: round?.attemptId ?? intro?.stepId,
    ...fields,
  })

  async function returnToLobby() {
    returningToLobby.current = true
    const result = await command('STOP')
    if (result?.view?.room.state !== 'LOBBY') returningToLobby.current = false
  }

  async function start(event) {
    focusAfterStart.current = event.detail === 0
    const result = await command('START')
    if (!result?.view) focusAfterStart.current = false
  }
  const nextLabel = round?.number === total ? 'Hoàn thành bài' : 'Câu tiếp theo'
  const roundLabel = revealed ? nextLabel : speaking ? 'Xong vòng này' : 'Hiện đáp án'
  const pendingRoundLabel = !revealed && pendingCommand === 'REVEAL' ? speaking ? 'Đang chốt đánh giá…' : 'Đang công bố…'
    : revealed && pendingCommand === 'NEXT' ? round.number === total ? 'Đang hoàn thành bài…' : 'Đang chuyển câu…' : null

  function advanceRound() {
    if (revealed) command('NEXT')
    else if (speaking || remaining === 0) command('REVEAL')
    else revealDialog.current.showModal()
  }

  const pointerStep = pointerScope(view).s
  const quick = teacherQuickActions(view, pointerStep, connection)
  const pauseButton = quick.canSpeak &&
    <button type="button" className="button secondary teacher-speaking-toggle" aria-label="Cô đang nói"
    aria-pressed={Boolean(room.teacherSpeaking)} disabled={block} onClick={() => action('pause', {
      teacherSpeaking: !room.teacherSpeaking, stepId: intro?.stepId ?? attempt, pauseVersion: room.pauseVersion,
    })}>
    <Icon name="ear" size={18} /> <span className="teacher-quick-label">Cô đang nói
      <small>{operation?.endpoint === 'pause' ? 'Đang cập nhật…' : room.teacherSpeaking ? 'Đang bật · Bấm để tiếp tục' : 'Tạm dừng cho cô nói'}</small>
    </span>
  </button>
  const finishEarlyButton = canFinishEarly && <button type="button" className="button quiet" disabled={block}
    title="Bỏ qua các câu còn lại và xem tổng kết." onClick={() => finishEarlyDialog.current.showModal()}>Kết thúc sớm</button>

  const teachingStage = useRef(null)
  const localPointer = useRef(null)
  const currentStep = intro?.stepId ?? (liveRound ? attempt : null)
  const pointerOn = Boolean(quick.canPoint && pointerEnabled && quick.pointerConnected)
  const mirrorPointer = useCallback(frame => {
    localPointer.current?.(frame)
  }, [])
  const previewPlayer = players[0]
  const specializedBoard = !intro && (find || relay)
  const { data: boardSnapshot } = useScreenPolling(connected && currentStep && previewPlayer && specializedBoard
    ? '/api/rooms/' + room.code + '/players/' + previewPlayer.id + '/screen' : null, room.revision, 900, room.gameId)
  const snapshot = boardSnapshot?.view
  const boardView = specializedBoard
    ? snapshot && snapshot.room.revision >= room.revision && samePointerScope(pointerScope(snapshot), pointerScope(view)) ? snapshot : null
    : intro || liveRound && !race && !wheel && !mystery ? teachingBoardView(view) : null
  const board = boardView ? renderBoard(boardView) : null
  useTeacherPointer(view, pointerOn, sendPointer, teachingStage, mirrorPointer)
  const pointerTool = quick.canPoint && <button type="button" className="button secondary teacher-pointer-toggle"
    aria-label="Con trỏ của cô" aria-pressed={pointerEnabled}
    disabled={!quick.pointerConnected && !pointerEnabled}
    onClick={() => setPointerEnabled(enabled => !enabled)}>
    <Icon name="hand" size={18} /> <span className="teacher-quick-label">Con trỏ của cô
      <small>{!quick.pointerConnected ? 'Chờ kết nối trực tiếp' : pointerEnabled ? 'Đang bật · Bấm để tắt' : 'Đang tắt'}</small>
    </span>
  </button>
  const pronunciation = quick.speechText && <SpeakerButton key={quick.scope} text={quick.speechText}
    label="Phát âm nhanh" quickLabel="Phát âm nhanh" />
  const shownPrompt = revealed ? completeSentence(view.prompt, view.revealedCard?.word) : view.prompt
  const sharedPrompt = room.mode === 'LISTEN_PICTURE' || room.mode === 'FARM'

  const solo = room.capacity === 1
  const retryLabel = solo ? 'Cho bé thử lại' : 'Cho cả lớp thử lại'
  const retrySuggested = view.roundPassed === false
  const retryButton = <button type="button" className={'button ' + (retrySuggested ? 'secondary' : 'quiet')}
    aria-label={retryLabel} disabled={block} onClick={() => command('RETRY')}>
    <Icon name="retry" size={18} /> {pendingCommand === 'RETRY' ? 'Đang mở lượt thử lại…'
      : retrySuggested ? 'Thử lại' : retryLabel}
  </button>
  const moreActions = !race && (!revealed || !retrySuggested) && <>
    {!revealed && <button type="button" className="button quiet danger-action" disabled={block} onClick={() => command('SKIP_ROUND')}>
      <Icon name="arrow" size={18} /> {pendingCommand === 'SKIP_ROUND' ? 'Đang bỏ qua câu…' : 'Bỏ qua câu'}
    </button>}
    {!retrySuggested && retryButton}
  </>

  const controls = standardRound && <section className="round-control" aria-label="Điều khiển câu hiện tại"
    aria-busy={Boolean(operation) || undefined} data-round-status={revealed ? 'revealed' : allSubmitted ? 'ready' : 'waiting'}>
    <div className="round-control-progress">
      <div className="round-control-status" role="status">
        <strong>{!connected ? 'Đang chờ đồng bộ đáp án…' : room.playerCount === 1
          ? `Bé ${allSubmitted ? 'đã' : 'chưa'} ${speaking ? 'báo nói xong' : spelling ? 'ghép xong' : 'chọn'}` : count}</strong>
        {!race && connected && !revealed && !room.teacherSpeaking && !speaking && remaining > 0 &&
          <span>{solo ? 'Chờ thêm hoặc nhắc bé' : `Còn ${remaining} bé ${spelling ? 'chưa ghép xong' : 'chưa chọn'} · Chờ thêm hoặc nhắc`}</span>}
      </div>
      {connected && room.playerCount > 0 && <div className="round-meter" role="progressbar"
        aria-label={speaking ? 'Tiến độ luyện nói' : spelling ? 'Tiến độ ghép từ' : 'Tiến độ chọn đáp án'}
        aria-valuemin={0} aria-valuemax={room.playerCount} aria-valuenow={room.submittedCount}>
        {players.map((player, index) => <span key={player.id} data-received={index < room.submittedCount} />)}
      </div>}
    </div>
    <TeacherPrimaryActions more={moreActions}>
      <button type="button" className="button primary round-primary" disabled={block || Boolean(raceCue && raceCue !== 'go')} onClick={advanceRound}>
        <Icon name={revealed ? 'arrow' : speaking ? 'check' : 'eye'} /> {pendingRoundLabel ?? roundLabel}
      </button>
    </TeacherPrimaryActions>
    <div className="teacher-round-secondary">
      {spelling && !revealed && <button type="button" className="button secondary"
        disabled={block || allSubmitted || hintSent} onClick={() => command('LETTERS_HINT')}>
        <Icon name={hintSent ? 'check' : 'lightbulb'} size={18} /> {hintSent ? 'Đã gửi gợi ý' : 'Hiện gợi ý'}
      </button>}
      {!race && retrySuggested && retryButton}
    </div>
  </section>

  const roster = <Roster code={room.code} players={players} round={standardRound || find ? round : null} speaking={speaking}
    imageRoot={imageRoot} revealed={revealed} connected={connected} block={block} action={action} mark={(playerId, ok) => command('MARK', { playerId, ok })}
    publishFind={find && room.capacity > 1 ? (playerId, attempts) => command('FIND_PUBLISH', { findAttempts: { [playerId]: attempts } }) : undefined}
    count={players.length + '/' + (room.capacity ?? 6) + ' bé'} capacity={room.capacity} invitedSpeakerId={view.invitedSpeakerId}
    inviteSpeaker={(playerId, finish) => command(finish ? 'FINISH_SPEAKER' : 'INVITE_SPEAKER', { playerId })}
    wheel={wheel} assignWheel={wheel?.phase === 'READY' && room.capacity > 1 ? playerId => action('wheel', {
      gameId: room.gameId, roundId: round.roundId, attemptId: round.attemptId, action: 'ASSIGN', playerId, controlId: wheel.controlId,
    }) : undefined}
    screens={screens} rewardRequests={rewardRequests} />
  const replay = { MISSING_LETTERS: 'REPLAY_LETTERS', GUESS_PICTURE: 'MYSTERY_REPLAY',
    FIND_OBJECTS: 'FIND_REPLAY', LUCKY_WHEEL: 'WHEEL_REPLAY', WORD_RACE: 'RACE_REPLAY' }[room.mode] ?? 'REPLAY'

  return <>
    {choosingSeats && <SeatsDialog seats={view.seats} capacity={room.capacity ?? 6} block={block} action={action} onClose={() => setChoosingSeats(false)} />}
    <TeacherPointerOverlay view={view} connected={pointerOn} listener={localPointer} stage={teachingStage} immediate />
    <TeacherHeader room={room} lessonName={lessonName} connected={connected} connection={connection} lobby={lobby}
      roomMenu={<TeacherMenu label="Phòng">
        {!lobby && <button type="button" className="button quiet" disabled={block} onClick={() => setChoosingSeats(true)}>Chọn bé học</button>}
        {!finished && (room.mode === 'LISTEN_PICTURE' || room.mode === 'FARM') && <label className="reading-setting">
          <input type="checkbox" role="switch" checked={pendingReadingPrompt ?? room.showReadingPrompt ?? true} disabled={block}
            onChange={event => action('settings', { showReadingPrompt: event.target.checked })} />
          <span>Hiện câu đọc trên màn bé</span>
        </label>}
        {!lobby && !finished && <button type="button" className="button quiet" disabled={!canStop} onClick={event => {
          const menu = event.currentTarget.closest('details')
          menu.open = false
          menu.querySelector('summary').focus()
          stopDialog.current.showModal()
        }}><Icon name="stop" size={18} /> Dừng trò chơi</button>}
        <button type="button" className="button quiet danger-action" disabled={block} onClick={event => {
          const menu = event.currentTarget.closest('details')
          menu.open = false
          menu.querySelector('summary').focus()
          closeDialog.current.showModal()
        }}>
          <Icon name="close" size={18} /> {pendingCommand === 'CLOSE' ? 'Đang đóng phòng…' : 'Đóng phòng'}
        </button>
      </TeacherMenu>} />
    {expiryMinutes != null && <div className="room-expiry teacher-expiry">
      <p role="status"><Icon name="wait" /> {expiryMinutes > 0
        ? 'Phòng còn khoảng ' + expiryMinutes + ' phút.' : 'Phòng sắp hết hạn.'}
        {!room.canExtend && ' Phòng đã đạt thời gian tối đa.'}</p>
      {room.canExtend && <button type="button" className="button secondary" disabled={block}
        onClick={() => action('extend', { expiresAt: room.expiresAt })}>
        {operation?.endpoint === 'extend' ? 'Đang gia hạn…' : 'Gia hạn'}
      </button>}
    </div>}
    {actionError && <p className="error action-error" role="alert">{actionError}</p>}
    {room.spaceOpen && <p className="ui-feedback room-space-open" data-tone="success" role="status"><Icon name="heart" size={20} />
      <span><strong>{solo ? 'Bé đang ở trong không gian của mình.' : 'Các bé đang ở trong không gian của mình.'}</strong> Khi cô đóng lại hoặc bắt đầu trò mới, bé về lớp và giữ nguyên đồ đã đổi.</span></p>}
    <dialog ref={stopDialog} className="close-room-dialog" aria-labelledby="stop-game-title">
      <form method="dialog">
        <h2 id="stop-game-title">Dừng trò chơi?</h2>
        <p>{solo ? 'Bé sẽ về phòng chờ, vẫn giữ chỗ và dùng cùng link mời.'
          : 'Cả lớp sẽ về phòng chờ. Các bé vẫn giữ chỗ và dùng cùng link mời.'}</p>
        <div className="create-actions">
          <button className="button secondary" autoFocus>Chơi tiếp</button>
          <button type="button" className="button primary" disabled={!canStop} onClick={() => {
            stopDialog.current.close()
            command('STOP')
          }}>Dừng và về phòng chờ</button>
        </div>
      </form>
    </dialog>
    <dialog ref={closeDialog} className="close-room-dialog" aria-labelledby="close-room-title" aria-describedby="close-room-description">
      <form method="dialog">
        <h2 id="close-room-title">Đóng phòng chơi?</h2>
        <p id="close-room-description">Link mời sẽ hết hiệu lực. Bài học đã lưu vẫn nằm trong thư viện.</p>
        <div className="create-actions">
          <button className="button secondary" autoFocus>Ở lại</button>
          <button type="button" className="button end-room-button" disabled={block} onClick={() => {
            closeDialog.current.close()
            command('CLOSE')
          }}>Đóng phòng</button>
        </div>
      </form>
    </dialog>
    <dialog ref={revealDialog} className="close-room-dialog" aria-labelledby="reveal-title">
      <form method="dialog">
        <h2 id="reveal-title">Hiện đáp án ngay?</h2>
        <p>{adventure && remaining > 0 ? 'Bé chưa chọn đáp án. Nếu hiện bây giờ, câu này không được tính là bé tự làm đúng.'
          : solo ? remaining > 0 ? 'Bé chưa chọn và sẽ bỏ qua lượt này.' : 'Đáp án sẽ hiện trên màn của bé.'
          : remaining > 0 ? `Còn ${remaining} bé chưa chọn. Các bé sẽ bỏ qua lượt này.`
          : 'Đáp án sẽ hiện trên màn của cả lớp.'}</p>
        <div className="create-actions">
          <button className="button secondary" autoFocus>Chờ thêm</button>
          <button type="button" className="button primary" disabled={block || revealed} onClick={() => {
            revealDialog.current.close()
            command('REVEAL')
          }}>Hiện đáp án</button>
        </div>
      </form>
    </dialog>
    <dialog ref={finishEarlyDialog} className="close-room-dialog" aria-labelledby="finish-early-title">
      <form method="dialog">
        <h2 id="finish-early-title">Kết thúc trò chơi?</h2>
        <p>Các câu hỏi còn lại sẽ được bỏ qua. Kết quả đã hoàn thành vẫn được giữ nguyên.</p>
        <div className="create-actions">
          <button className="button secondary" autoFocus>Tiếp tục chơi</button>
          <button type="button" className="button primary" disabled={block || !canFinishEarly} onClick={() => {
            finishEarlyDialog.current.close()
            command('FINISH_EARLY')
          }}>Kết thúc và xem tổng kết</button>
        </div>
      </form>
    </dialog>
    <TeacherGameplayLayout {...{ roster, liveRound }} pointer={pointerTool} speaking={pauseButton} pronunciation={pronunciation || null} finishEarly={finishEarlyButton}
      stage={quick.stage} scope={quick.scope}>
        {finished && !race ? <>
          <section className="panel teacher-finished">
            <span className="teacher-emblem"><Icon name="check" size={28} /></span>
            <div>
              <h2>Đã hoàn thành bài</h2>
              <p>{solo ? 'Bé' : 'Các bé'} vẫn ở trong phòng. Cô có thể chơi lại hoặc chọn trò tiếp theo.</p>
            </div>
          </section>
          {relay && <RelayBoard relay={relay} imageRoot={imageRoot} />}
          {view.report?.wheel ? <LuckyWheelSummary summary={view.report.wheel} />
            : view.report && <ClassReport report={view.report} gameId={room.gameId} lessonName={lessonName} solo={solo} />}
          {relay && players.length > 0 && <RelayReport players={players} names={names} />}
        </> : <div className="teacher-grid">
          <section ref={teachingStage} className="panel teacher-main" aria-labelledby="teacher-stage-title" data-live-pointer={pointerOn || undefined}
            data-centered-choice={liveRound && centeredChoiceModes.includes(room.mode) || undefined}>
            {lobby ? <>
              <div className="teacher-round-meta"><h2 id="teacher-stage-title" ref={stageTitle} tabIndex={-1}>Phòng chờ</h2><span>{total} câu</span></div>
              {race && room.race.requestedQuestions > total && <p role="status">
                Bài này có {total} câu hợp lệ. Word Race sẽ dùng {total} câu trong số {room.race.requestedQuestions} câu đã chọn.
              </p>}
              <UpcomingGame mode={room.mode} />
              <div className="teacher-lobby-guide">
                <span className="teacher-emblem"><Icon name={players.length ? 'users' : 'link'} size={25} /></span>
                <div>
                  <h3>{players.length >= (room.mode === 'RELAY' ? 2 : 1) ? 'Sẵn sàng bắt đầu' : players.length ? 'Chờ thêm học sinh' : 'Gửi link qua Google Meet'}</h3>
                  <p>{players.length >= (room.capacity ?? 6) ? (solo ? 'Bé đã vào phòng.' : 'Phòng đã đủ bé.') + ' Cô bấm Bắt đầu khi sẵn sàng nhé!'
                    : players.length ? 'Cô vẫn có thể mời thêm bé qua Meet.'
                    : `Dán link vào phần trò chuyện của Meet. ${solo ? 'Bé' : 'Các bé'} ${view.seats ? 'bấm vào nhân vật của mình' : 'chọn nhân vật'} để vào phòng.`}</p>
                  <Invite code={room.code} primary={players.length === 0} label="Sao chép link mời" />
                </div>
              </div>
              <RoomSeats seats={view.seats} block={block} choose={() => setChoosingSeats(true)} />
              {room.mode === 'RELAY' && players.length === 1 &&
                <p role="status">Cần thêm một bé để bắt đầu tiếp sức.</p>}
              <TeacherRoundActions><div className="teacher-actions lobby-game-actions">
                {players.length >= (room.mode === 'RELAY' ? 2 : 1) && <button type="button" className="button primary" disabled={block} onClick={start}>
                  {pendingCommand === 'START' ? 'Đang bắt đầu…' : 'Bắt đầu'} <Icon name="arrow" />
                </button>}
                <SpaceSwitch {...{ room, block, operation, action }} seats={view.seats} />
                <RoomGamePicker room={room} lessonName={lessonName} action={action}
                  blocked={block} pending={operation?.endpoint === 'game'} />
              </div></TeacherRoundActions>
            </> : intro ? <>
              <div className="teacher-round-meta"><h2 id="teacher-stage-title" ref={stageTitle} tabIndex={-1}>Giới thiệu từ</h2></div>
              {board ?? <div data-pointer-board="board"><IntroCard card={intro} imageRoot={imageRoot} teacher solo={solo} /></div>}
              <TeacherRoundActions><div className="teacher-actions intro-actions">
                <button type="button" className="button primary" disabled={block} onClick={() => command('INTRO_NEXT')}>
                  {pendingCommand === 'INTRO_NEXT' ? 'Đang chuyển thẻ…' : intro.number === intro.total ? 'Vào chơi' : 'Thẻ tiếp theo'}
                  <Icon name="arrow" />
                </button>
                <button type="button" className="button secondary" disabled={block || intro.number === 1}
                  onClick={() => command('INTRO_PREV')}>{pendingCommand === 'INTRO_PREV' ? 'Đang chuyển thẻ…' : 'Thẻ trước'}</button>
                <button type="button" className="button quiet" disabled={block}
                  onClick={() => command('SKIP_INTRO')}>{pendingCommand === 'SKIP_INTRO' ? 'Đang vào chơi…' : 'Bỏ qua giới thiệu'}</button>
              </div></TeacherRoundActions>
            </> : race ? <div className="teacher-synced-board">
              {adventure ? <Suspense fallback={<p role="status">Đang tải đường đua…</p>}>
                <AdventureGameplay key={room.gameId} view={view} connected={connected} titleRef={stageTitle} />
              </Suspense>
                : <RaceGameplay key={room.gameId} view={view} connected={connected} liveReveal={liveReveal} countdown={raceCue} titleRef={stageTitle} />}
            </div> : wheel ? <LuckyWheelRound key={round.attemptId} view={view} titleRef={stageTitle} connected={connected} blocked={block}
              command={command} action={action} imageRoot={imageRoot} />
              : find ? <FindRound view={view} titleRef={stageTitle} pending={block} command={command} imageRoot={imageRoot}
              previewPlayerId={previewPlayer?.id} board={board} />
              : mystery ? <MysteryRound key={round.attemptId} round={round} total={total} imageRoot={imageRoot}
              motion={liveMystery} pointing={pointerEnabled} titleRef={stageTitle} connected={connected} blocked={block} command={command}
              pupils={players.map((player, index) => ({ id: player.id, name: names[index] }))} />
              : relay ? <RelayTeacherRound view={view} imageRoot={imageRoot} stageTitle={stageTitle}
              stage={<RoundStage />} board={board} /> : <>
              <TeacherGameHeader title={game?.title ?? 'Nông trại'} number={round.number} total={total}>
                <RoundStage />

              </TeacherGameHeader>
              <div className="teacher-prompt teacher-question-bar" data-long-prompt={view.prompt.length > 120}>
                <p className="reading-label"><Icon name="book" size={17} /> {
                  game?.teacherPromptLabel ?? (game ? 'Từ tiếng Anh cần tìm' : 'Câu cô đọc qua Meet')
                }</p>
                <h2 className="prompt" id="teacher-stage-title" ref={stageTitle} lang="en"
                  data-pointer-target={sharedPrompt ? room.showReadingPrompt !== false ? 'prompt' : undefined : revealed ? 'answer-word' : undefined} tabIndex={view.prompt.length > 120 ? 0 : -1}>{shownPrompt}</h2>
                <SpeakerButton text={shownPrompt} label="Nghe thử câu đọc" pointerId={sharedPrompt ? 'teacher-prompt' : undefined} />
              </div>
              {board ?? (room.mode === 'SENTENCE_FRAME' ? <SentenceRound key={round.attemptId} view={view} readOnly />
                : <div data-pointer-board="board">
                <RoundClue round={round} mode={speaking ? undefined : room.mode} imageRoot={imageRoot} />
                {!speaking && !spelling && <QuestionOptions view={view} imageRoot={imageRoot} revealed={revealed} />}
              </div>)}
            </>}
          </section>
        </div>}
        <TeacherRoundActions>
          {finished ? <div className="teacher-actions">
            <button type="button" className="button quiet" disabled={block} onClick={returnToLobby}>
              {pendingCommand === 'STOP' ? 'Đang về phòng chờ…' : 'Về phòng chờ'}
            </button>
            <button type="button" className="button primary" disabled={block || !players.length} onClick={() => command(replay)}>
              <Icon name="retry" /> Chơi lại
            </button>
            <SpaceSwitch {...{ room, block, operation, action }} seats={view.seats} />
            <RoomGamePicker room={room} lessonName={lessonName} finished action={action} blocked={block} pending={operation?.endpoint === 'game'} />
          </div> : adventure && !lobby && !intro
            ? <Suspense>
              <AdventureControls view={view} command={command} reveal={advanceRound} blocked={block} />
            </Suspense>
            : liveRound && relay
            ? <RelayTeacherControls view={view} blocked={block} pendingCommand={pendingCommand} command={command} />
            : controls}
        </TeacherRoundActions>
        <RoomGameHistory games={view.pastGames} />
    </TeacherGameplayLayout>
  </>
}

import React, { useEffect, useRef, useState } from 'react'
import { Animal, Icon, participantLabels, participantName, Stars } from './art.jsx'
import { AudioToggle, SpeakerButton } from './audio.jsx'
import { ChoiceContent, choiceLabel, IntroCard, Picture, RoundClue, vocabularyModes } from './play.jsx'
import { ClassReport } from './report.jsx'
import { RoomGameHistory, RoomGamePicker } from './room-games.jsx'
import { RelayBoard, RelayTeacherControls, RelayTeacherRound } from './relay.jsx'
import { connectionMessages, fetchJson, isPlayerName, maxDisplayName } from './room.js'
import { ScreenStatus, StudentMonitor, useScreenPolling } from './student-screen.jsx'

function Invite({ code, primary }) {
  const url = location.origin + '/join/' + code
  const [status, setStatus] = useState(null)
  const [copying, setCopying] = useState(false)
  const field = useRef(null)
  const fallback = status === 'fallback'

  useEffect(() => {
    if (fallback) {
      field.current.focus()
      field.current.select()
    }
  }, [fallback])

  async function copy() {
    setStatus(null)
    setCopying(true)
    try {
      await navigator.clipboard.writeText(url)
      setStatus('copied')
    } catch {
      setStatus('fallback')
    } finally {
      setCopying(false)
    }
  }

  return <div className="teacher-invite">
    <button type="button" className={'button ' + (primary ? 'primary' : 'secondary')} disabled={copying} onClick={copy}>
      <Icon name="link" size={18} /> {copying ? 'Đang sao chép…' : primary ? 'Sao chép link mời' : 'Sao chép link'}
    </button>
    {fallback && <input ref={field} aria-label="Link mời" readOnly value={url} onFocus={event => event.target.select()} />}
    <p className="teacher-copy-message" role="status">{fallback ? 'Đã chọn link. Cô có thể sao chép bằng bàn phím.'
      : status === 'copied' ? 'Đã sao chép link mời' : null}</p>
  </div>
}

function TeacherHeader({ room, lessonName, connected, connection, invitePrimary }) {
  const [openTitle, setOpenTitle] = useState(null)
  const expanded = openTitle === lessonName
  return <header className="teacher-top">
    <div className="teacher-identity">
      <span className="teacher-emblem"><Icon name="book" size={27} /></span>
      <div className="teacher-title">
        <h1><button type="button" title={lessonName} aria-expanded={expanded} aria-controls={expanded ? 'teacher-full-title' : undefined}
          onClick={() => setOpenTitle(expanded ? null : lessonName)}>{lessonName}</button></h1>
        {expanded && <p className="teacher-full-title" id="teacher-full-title">{lessonName}</p>}
        {room.teacherName && <p className="teacher-host">Giáo viên <strong>{room.teacherName}</strong></p>}
      </div>
    </div>
    <div className="teacher-tools">
      {!connected && <p role="status" className="teacher-connection">
        <Icon name="wait" size={16} /> {connectionMessages[connection]}
      </p>}
      <p className="teacher-room-code">Phòng <strong>{room.code}</strong></p>
      <Invite code={room.code} primary={invitePrimary} />
    </div>
  </header>
}

const lessonStages = [
  ['intro', 'Giới thiệu', 'book'], ['play', 'Chơi', 'hand'],
  ['review', 'Ôn', 'retry'], ['results', 'Tổng kết', 'check'],
]

function LessonStages({ current }) {
  return <ol className="lesson-stages" role="list" aria-label="Giai đoạn buổi học">
    {lessonStages.map(([stage, label, icon]) => <li key={stage} aria-current={current === stage ? 'step' : undefined}>
      <Icon name={icon} size={16} /> {label}
    </li>)}
  </ol>
}

function PlayerStatus({ player, round, speaking, revealed, imageRoot }) {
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

  return <div className="player-status">
    {selection && <span className="player-selection" title={word ? `${label} · ${word}` : label}>
      {picture && <span className="roster-picture"><Picture picture={picture} imageRoot={imageRoot} /></span>}
      <span>{label}{word && <> · <span className="player-word" lang="en">{word}</span></>}</span>
    </span>}
    <span className="player-result" data-tone={status[2]}><Icon name={status[0]} size={15} /> {status[1]}</span>
  </div>
}

function RejoinCodeButton({ code, playerId, disabled }) {
  const request = useRef(null)
  const [result, setResult] = useState(null)
  useEffect(() => () => request.current?.abort(), [])

  async function issue() {
    if (request.current || disabled) return
    const controller = new AbortController()
    request.current = controller
    setResult({ pending: true })
    try {
      const ticket = await fetchJson('/api/rooms/' + code + '/players/' + playerId + '/rejoin-code', {}, controller.signal)
      if (!controller.signal.aborted) setResult(ticket)
    } catch (error) {
      if (!controller.signal.aborted) setResult({ error: error.message })
    } finally {
      request.current = null
    }
  }

  return <div>
    <button type="button" className="button secondary" disabled={disabled || result?.pending} onClick={issue}>Tạo mã vào lại</button>
    {result?.code && <p role="status">Mã vào lại <strong className="teacher-rejoin-code">{result.code}</strong><br />
      Gửi riêng cho bé. Mã dùng một lần trong tối đa 3 phút.</p>}
    {result?.error && <p role="alert">{result.error}</p>}
  </div>
}

function Roster({ code, players, round, speaking, imageRoot, revealed, block, action, mark, count, screens, observedId, openScreen }) {
  const editDialog = useRef(null)
  const kickDialog = useRef(null)
  const [target, setTarget] = useState(null)
  const [name, setName] = useState('')
  const [selectionFilter, setSelectionFilter] = useState(null)
  const targetPresent = players.some(player => player.id === target?.id)
  const labels = participantLabels(players)
  const canFilter = Boolean(round && players.length > 1)
  const filterScope = round && round.attemptId + (revealed ? ':results' : ':choices')
  const filter = canFilter && selectionFilter?.scope === filterScope ? selectionFilter.value : 'all'
  const entries = players.map((player, index) => {
    const submitted = speaking ? (revealed ? player.speakingMark != null : player.spokenReady) : Boolean(player.selection)
    const correct = speaking ? player.speakingMark : player.correct
    const status = !submitted ? 'waiting' : revealed && correct === false ? 'practice' : 'submitted'
    return { player, displayName: labels[index], status }
  })
  const visiblePlayers = entries.filter(entry => filter === 'all' || entry.status === filter)
  const waitingLabel = revealed ? (speaking ? 'Chưa đánh giá' : 'Bỏ qua') : speaking ? 'Đang luyện' : 'Đang chờ'
  const filters = [
    ['all', 'Tất cả'],
    ['waiting', waitingLabel],
    revealed ? ['practice', 'Cần ôn'] : ['submitted', speaking ? 'Đã báo xong' : 'Đã gửi'],
  ]
  const emptyFilter = revealed
    ? filter === 'practice' ? 'Chưa có bé nào cần ôn lại câu này.' : `Không có bé ở mục “${waitingLabel}”.`
    : filter === 'waiting' ? 'Cả lớp đã gửi lượt.' : speaking ? 'Chưa có bé nào báo nói xong.' : 'Chưa có bé nào gửi đáp án.'

  return <section className="panel roster" aria-labelledby="roster-title">
    <div className="roster-heading">
      <h2 id="roster-title"><Icon name="users" size={20} /> Các bé trong phòng</h2>
      <span className="roster-count">{count}</span>
    </div>
    {canFilter && <div className="roster-filters" role="group" aria-label="Lọc các bé theo trạng thái">
      {filters.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value}
        onClick={() => setSelectionFilter({ scope: filterScope, value })}>
        {label} <span>{value === 'all' ? entries.length : entries.filter(entry => entry.status === value).length}</span>
      </button>)}
    </div>}
    {players.length === 0 ? <div className="roster-empty"><Icon name="users" size={29} />
      <p>Đang chờ các bé tham gia…</p></div> :
      visiblePlayers.length === 0 ? <p className="roster-empty" role="status">{emptyFilter}</p> :
      <ul aria-labelledby="roster-title" tabIndex={0}>{visiblePlayers.map(({ player, displayName, status }) =>
        <li key={player.id} data-submitted={Boolean(round && status !== 'waiting')} data-screen={screens.get(player.id)?.status}>
          <span className={'animal-disc ' + player.avatar}><Animal animal={player.avatar} /></span>
          <div className="roster-player">
            <button type="button" className="player-name" disabled={block}
              aria-label={'Sửa tên ' + displayName} onClick={() => {
                setTarget(player)
                setName(player.name ?? '')
                editDialog.current.showModal()
              }}><span>{displayName}</span><Icon name="edit" size={15} /></button>
            <PlayerStatus player={player} round={round} speaking={speaking} revealed={revealed} imageRoot={imageRoot} />
          </div>
          <button type="button" className="roster-remove" disabled={block}
            aria-label={'Mời bạn ra · ' + displayName} title="Mời bạn ra" onClick={() => {
              setTarget(player)
              kickDialog.current.showModal()
            }}><Icon name="leave" size={18} /></button>
          <div className="roster-screen-tools">
            <ScreenStatus screen={screens.get(player.id)} />
            <button type="button" aria-label={'Xem màn hình ' + displayName} aria-pressed={observedId === player.id}
              onClick={() => openScreen(player.id)}>
              <Icon name="eye" size={16} /> {observedId === player.id ? 'Đang xem' : 'Xem màn hình'}
            </button>
          </div>
          {speaking && round && !revealed && <div className="speaking-marks">
            <button type="button" className="button secondary" disabled={block} aria-pressed={player.speakingMark === true}
              onClick={() => mark(player.id, true)}>Đã nói được</button>
            <button type="button" className="button secondary" disabled={block} aria-pressed={player.speakingMark === false}
              onClick={() => mark(player.id, false)}>Thử thêm</button>
          </div>}
        </li>
      )}</ul>}
    <dialog ref={editDialog} className="close-room-dialog" aria-labelledby="edit-player-title" onClose={() => setTarget(null)}>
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
      {targetPresent && <div className="teacher-rejoin">
        <RejoinCodeButton key={target.id} code={code} playerId={target.id} disabled={block} />
      </div>}
    </dialog>
    <dialog ref={kickDialog} className="close-room-dialog" aria-labelledby="kick-player-title">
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
  return <ul className="teacher-options" aria-label="Các phương án">
    {round.options.map(choice => {
      const correct = revealed && choice === answer
      const votes = players.filter(player => player.selection === choice).length
      return <li key={choice} className="teacher-option" data-correct={correct}>
        <div className="teacher-option-content">
          <ChoiceContent round={round} choice={choice} mode={room.mode} imageRoot={imageRoot} />
          {round.pictures?.[choice] && <span className="teacher-option-label">{choiceLabel(round, choice)}</span>}
        </div>
        {(votes > 0 || revealed) && <div className="teacher-option-summary">
          <span className="teacher-option-count" aria-label={votes + ' bé chọn'}>{votes} bé</span>
          {correct && <strong className="teacher-answer"><Icon name="check" size={16} /> Đáp án đúng</strong>}
        </div>}
      </li>
    })}
  </ul>
}

export function Teacher({ view, connected, connection, action, operation, actionError, expiryMinutes }) {
  const { room, round, players, intro, relay } = view
  const closeDialog = useRef(null)
  const revealDialog = useRef(null)
  const [screenPlayerId, setScreenPlayerId] = useState(null)
  const { data: screenList } = useScreenPolling(connected && players.length ? '/api/rooms/' + room.code + '/screens' : null)
  const screens = new Map((screenList ?? []).map(screen => [screen.playerId, screen]))
  const screenIndex = players.findIndex(player => player.id === screenPlayerId)
  const observed = players[screenIndex]
  const names = participantLabels(players)
  const observeButton = useRef(null)
  const stageTitle = useRef(null)
  const focusAfterStart = useRef(false)
  const game = vocabularyModes[room.mode]
  const speaking = room.mode === 'SAY_IT'
  const lobby = room.state === 'LOBBY'
  const revealed = room.state === 'ROUND_REVEALED'
  const finished = room.state === 'FINISHED'
  const stage = finished ? 'results' : intro ? 'intro' : round?.review ? 'review' : lobby ? null : 'play'
  const total = room.totalRounds ?? 3
  const liveRound = Boolean(round && !finished)
  const standardRound = Boolean(round && !relay)
  const lessonName = view.lessonName || (game ? 'Bài từ vựng' : 'Farm Animals')
  const imageRoot = '/api/rooms/' + room.code + '/images/'
  const remaining = Math.max(0, room.playerCount - room.submittedCount)
  const allSubmitted = room.playerCount > 0 && remaining === 0
  const block = Boolean(operation || !connected)
  const pendingCommand = operation?.body.command
  const pendingReadingPrompt = operation?.endpoint === 'settings' ? operation.body.showReadingPrompt : undefined
  const count = round && !relay ? `${room.submittedCount}/${room.playerCount} ${speaking ? 'bé đã báo nói xong' : 'bé đã chọn'}`
    : `${players.length}/6 bé`
  const attempt = round?.attemptId

  useEffect(() => {
    revealDialog.current.close()
  }, [attempt, revealed])

  useEffect(() => {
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

  function closeMonitor() {
    setScreenPlayerId(null)
    observeButton.current?.focus({ preventScroll: true })
  }

  function toggleMonitor() {
    if (observed) closeMonitor()
    else {
      const waitingPlayer = !revealed && players.find(player => !(speaking ? player.spokenReady : player.selection))
      setScreenPlayerId((waitingPlayer || players[0]).id)
    }
  }

  const observe = players.length > 0 && <button ref={observeButton} type="button" className="button secondary observe-live-button"
    aria-label="Quan sát bé" aria-expanded={Boolean(observed)} aria-controls={observed ? 'student-monitor' : undefined}
    title={observed ? 'Đóng bảng quan sát bé' : 'Mở bảng quan sát bé'} onClick={toggleMonitor}>
    <Icon name="users" size={19} /> <span>Quan sát bé</span>
  </button>

  const pauseButton = <button type="button" className="button secondary teacher-speaking-toggle" aria-label="Cô đang nói"
    aria-pressed={Boolean(room.teacherSpeaking)} disabled={block} onClick={() => action('pause', {
      teacherSpeaking: !room.teacherSpeaking, stepId: intro?.stepId ?? attempt, pauseVersion: room.pauseVersion,
    })}>
    <Icon name="ear" size={18} /> Cô đang nói{room.teacherSpeaking && ' · Đang bật'}
  </button>

  const controls = standardRound && <section className="round-control teacher-livebar" aria-label="Điều khiển câu hiện tại"
    data-round-status={revealed ? 'revealed' : allSubmitted ? 'ready' : 'waiting'}>
    <div className="round-control-progress">
      <div className="round-control-status" role="status">
        <strong>{count}</strong>
        {connected && <span>{revealed ? speaking ? 'Đã chốt đánh giá luyện nói' : 'Đã hiện đáp án'
          : room.teacherSpeaking ? 'Cả lớp đang nghe cô.'
            : room.playerCount === 0 ? 'Chưa có bé trong phòng.'
            : speaking ? 'Cô đánh giá từng bé.' : allSubmitted ? 'Cả lớp đã chọn.'
              : `Còn ${remaining} bé chưa chọn · Chờ thêm hoặc nhắc`}</span>}
      </div>
      {room.playerCount > 0 && <div className="round-meter" role="progressbar"
        aria-label={speaking ? 'Tiến độ luyện nói' : 'Tiến độ chọn đáp án'}
        aria-valuemin={0} aria-valuemax={room.playerCount} aria-valuenow={room.submittedCount}>
        {players.map((player, index) => <span key={player.id} data-received={index < room.submittedCount} />)}
      </div>}
    </div>
    <div className="round-control-actions">
      {observe}
      <button type="button" className="button primary round-primary" disabled={block} onClick={advanceRound}>
        <Icon name={revealed ? 'arrow' : speaking ? 'check' : 'eye'} /> {pendingRoundLabel ?? roundLabel}
      </button>
    </div>
    <div className="teacher-round-secondary">
      {!revealed && !speaking && pauseButton}
      {!revealed && <button type="button" className="button quiet danger-action" disabled={block} onClick={() => command('SKIP_ROUND')}>
        <Icon name="arrow" size={18} /> {pendingCommand === 'SKIP_ROUND' ? 'Đang bỏ qua câu…' : 'Bỏ qua câu'}
      </button>}
      <button type="button" className="button quiet" disabled={block} onClick={() => command('RETRY')}>
        <Icon name="retry" size={18} /> {pendingCommand === 'RETRY' ? 'Đang mở lượt thử lại…' : 'Cho cả lớp thử lại'}
      </button>
      {view.roundPassed === false && <p className="teacher-retry-hint">Nhiều bé chọn chưa đúng, cô muốn thử lại không?</p>}
    </div>
  </section>

  return <>
    <TeacherHeader room={room} lessonName={lessonName} connected={connected} connection={connection}
      invitePrimary={lobby && players.length === 0} />
    {expiryMinutes != null && <div className="room-expiry teacher-expiry">
      <p role="status"><Icon name="wait" /> {expiryMinutes > 0
        ? 'Phòng còn khoảng ' + expiryMinutes + ' phút.' : 'Phòng sắp hết hạn.'}
        {!room.canExtend && ' Phòng đã đạt thời gian tối đa.'}</p>
      {room.canExtend && <button type="button" className="button secondary" disabled={block}
        onClick={() => action('extend', { expiresAt: room.expiresAt })}>
        {operation?.endpoint === 'extend' ? 'Đang gia hạn…' : 'Gia hạn'}
      </button>}
    </div>}
    <LessonStages current={stage} />
    {actionError && <p className="error action-error" role="alert">{actionError}</p>}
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
        <p>{remaining > 0 ? `Còn ${remaining} bé chưa chọn. Các bé sẽ bỏ qua lượt này.`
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
    <div className="teacher-workspace" data-monitoring={Boolean(observed)} data-live-round={liveRound}>
      <div className="teacher-workspace-main">
        {finished ? <>
          <section className="panel teacher-finished">
            <span className="teacher-emblem"><Icon name="check" size={28} /></span>
            <div>
              <h2>Đã hoàn thành bài</h2>
              <p>Các bé vẫn ở đây. Cô có thể chọn trò tiếp theo hoặc mở thư viện trong tab mới.</p>
            </div>
            <Stars count={room.stars} total={total} compact={room.autoReview} />
            <RoomGamePicker room={room} lessonName={lessonName} finished action={action}
              blocked={block} pending={operation?.endpoint === 'game'} />
            <a className="button secondary" href="/lessons" target="_blank" rel="noopener">
              <Icon name="book" /> Về thư viện bài học
            </a>
          </section>
          {relay && <RelayBoard relay={relay} imageRoot={imageRoot} />}
          {view.report && <ClassReport report={view.report} code={room.code} gameId={room.gameId} lessonName={lessonName} connected={connected} />}
          {players.length > 0 && <section className="panel finished-screens" aria-label="Màn chơi của các bé">
            <h2>Màn chơi của các bé</h2>
            {names.map((name, index) =>
              <button key={players[index].id} type="button" className="button secondary" onClick={() => setScreenPlayerId(players[index].id)}
                aria-label={'Xem màn hình ' + name} aria-pressed={screenPlayerId === players[index].id}><Icon name="eye" size={17} /> {name}</button>)}
          </section>}
        </> : <div className={'teacher-grid' + (liveRound ? ' teacher-grid-live' : '')}>
          <section className="panel teacher-main" aria-labelledby="teacher-stage-title">
            {lobby ? <>
              <div className="teacher-round-meta"><h2 id="teacher-stage-title">Phòng chờ</h2><span>{total} câu</span></div>
              <div className="teacher-lobby-guide">
                <span className="teacher-emblem"><Icon name={players.length ? 'users' : 'link'} size={25} /></span>
                <div>
                  <h3>{players.length ? 'Sẵn sàng bắt đầu' : 'Gửi link qua Google Meet'}</h3>
                  <p>{players.length ? `${players.length} bé đã vào phòng. Cô vẫn có thể gửi link cho các bé khác.`
                    : 'Sao chép link mời ở trên và dán vào phần trò chuyện của Meet. Các bé chọn con vật để vào phòng.'}</p>
                </div>
              </div>
              {room.mode === 'RELAY' && players.length === 1 &&
                <p role="status">Cần thêm một bé để bắt đầu tiếp sức.</p>}
              <div className="teacher-actions lobby-game-actions">
                {players.length >= (room.mode === 'RELAY' ? 2 : 1) && <button type="button" className="button primary" disabled={block} onClick={start}>
                  {pendingCommand === 'START' ? 'Đang bắt đầu…' : 'Bắt đầu'} <Icon name="arrow" />
                </button>}
                <RoomGamePicker room={room} lessonName={lessonName} action={action}
                  blocked={block} pending={operation?.endpoint === 'game'} />
              </div>
            </> : intro ? <>
              <div className="teacher-round-meta"><h2 id="teacher-stage-title" ref={stageTitle} tabIndex={-1}>Giới thiệu từ</h2></div>
              <IntroCard card={intro} imageRoot={imageRoot} teacher />
              <div className="teacher-actions intro-actions">
                <button type="button" className="button primary" disabled={block} onClick={() => command('INTRO_NEXT')}>
                  {pendingCommand === 'INTRO_NEXT' ? 'Đang chuyển thẻ…' : intro.number === intro.total ? 'Vào chơi' : 'Thẻ tiếp theo'}
                  <Icon name="arrow" />
                </button>
                <button type="button" className="button secondary" disabled={block || intro.number === 1}
                  onClick={() => command('INTRO_PREV')}>{pendingCommand === 'INTRO_PREV' ? 'Đang chuyển thẻ…' : 'Thẻ trước'}</button>
                <button type="button" className="button quiet" disabled={block}
                  onClick={() => command('SKIP_INTRO')}>{pendingCommand === 'SKIP_INTRO' ? 'Đang vào chơi…' : 'Bỏ qua giới thiệu'}</button>
                {pauseButton}
              </div>
            </> : relay ? <RelayTeacherRound view={view} imageRoot={imageRoot} stageTitle={stageTitle} /> : <>
              <div className="teacher-round-meta">
                <div className="teacher-round-index">
                  <span>Câu {round.number}/{total}</span>
                  {round.review && <span className="teacher-review"><Icon name="retry" size={15} /> Ôn lại nhé!</span>}
                </div>
                <Stars count={room.stars} total={total} compact={room.autoReview} />
              </div>
              <div className="teacher-prompt" data-long-prompt={view.prompt.length > 120}>
                <p className="reading-label"><Icon name="book" size={17} /> {
                  game?.teacherPromptLabel ?? (game ? 'Từ tiếng Anh cần tìm' : 'Câu cô đọc qua Meet')
                }</p>
                <h2 className="prompt" id="teacher-stage-title" ref={stageTitle} lang="en" tabIndex={view.prompt.length > 120 ? 0 : -1}>{view.prompt}</h2>
                <SpeakerButton text={view.prompt} label="Nghe thử câu đọc" />
              </div>
              <RoundClue round={round} mode={speaking ? undefined : room.mode} imageRoot={imageRoot} />
              {!speaking && <QuestionOptions view={view} imageRoot={imageRoot} revealed={revealed} />}
            </>}
          </section>
          {liveRound && relay ? <RelayTeacherControls view={view} blocked={block} pendingCommand={pendingCommand} command={command} observe={observe} /> : controls}
          <Roster code={room.code} players={players} round={relay ? null : round} speaking={speaking} imageRoot={imageRoot} revealed={revealed} block={block}
            action={action} mark={(playerId, ok) => command('MARK', { playerId, ok })} count={count}
            screens={screens} observedId={screenPlayerId} openScreen={setScreenPlayerId} />
        </div>}
        <RoomGameHistory games={view.pastGames} code={room.code} connected={connected} />
      </div>
      {observed && <StudentMonitor player={observed} name={names[screenIndex]} players={players} names={names} room={room}
        screen={screens.get(observed.id)} connected={connected} onSelect={setScreenPlayerId} onClose={closeMonitor}
        rejoinControl={finished && <RejoinCodeButton key={observed.id} code={room.code} playerId={observed.id} disabled={block} />}
        roundStatus={standardRound && <PlayerStatus player={observed} round={round} speaking={speaking}
          revealed={revealed} imageRoot={imageRoot} />} />}
    </div>
    <footer className="teacher-room-footer">
      {!finished && (room.mode === 'LISTEN_PICTURE' || room.mode === 'FARM') && <label className="reading-setting">
        <input type="checkbox" role="switch" checked={pendingReadingPrompt ?? room.showReadingPrompt ?? true} disabled={block}
          onChange={event => action('settings', { showReadingPrompt: event.target.checked })} />
        <span title="Hiện câu đọc bằng chữ lớn để bé theo dõi qua Meet">Hiện câu đọc trên màn bé</span>
      </label>}
      <div className="teacher-close-zone">
        <AudioToggle />
        <button type="button" className="button quiet danger-action" disabled={block} onClick={() => closeDialog.current.showModal()}>
          <Icon name="close" size={18} /> {pendingCommand === 'CLOSE' ? 'Đang đóng phòng…' : 'Đóng phòng'}
        </button>
      </div>
    </footer>
  </>
}

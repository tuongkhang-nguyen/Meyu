import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Animal, animalNames, Farm, Garden, Icon, participantName, Star, Stars } from './art.jsx'
import { AudioProvider, AudioToggle, SpeakerButton, useGameAudio } from './audio.jsx'
import { choiceColors, ChoiceContent, choiceLabel, IntroCard, Picture, RoundClue, RoundGame, vocabularyModes } from './play.jsx'
import { ClassReport } from './report.jsx'
import { attemptKey, maxDisplayName, messageFor, roomRoute } from './room.js'
import { useRoom } from './useRoom.js'
import { FarmRoomForm, TeacherLibrary } from './vocabulary.jsx'
import './styles.css'

const title = 'Little English Quest'

function Header({ avatar, code, name, audio = false }) {
  return <header className={'topbar' + (audio ? ' has-audio' : '')}>
    <a className="brand" href="/">
      <img src="/art/rabbit.svg" alt="" width="44" height="44" />
      <span>{title}</span>
    </a>
    {avatar && <div className="avatar-tag">
      <Animal animal={avatar} /><span>{participantName({ name, avatar })}</span>
    </div>}
    {code && <div className="room-tag">Phòng <strong>{code}</strong></div>}
    {audio && <AudioToggle />}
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

function Invite({ code }) {
  const url = location.origin + '/join/' + code
  const [status, setStatus] = useState(null)
  const [copying, setCopying] = useState(false)
  const field = useRef(null)

  async function copy() {
    setCopying(true)
    try {
      await navigator.clipboard.writeText(url)
      setStatus('Đã sao chép link.')
    } catch {
      field.current.focus()
      field.current.select()
      setStatus('Đã chọn link. Cô có thể sao chép bằng bàn phím.')
    } finally {
      setCopying(false)
    }
  }

  return <section className="panel invite">
    <div>
      <h2>Link mời các bé</h2>
      <p>Gửi link vào Google Meet để các bé mở phòng.</p>
    </div>
    <div className="invite-control">
      <input ref={field} aria-label="Link mời" readOnly value={url} onFocus={event => event.target.select()} />
      <button type="button" className="button secondary" disabled={copying} onClick={copy}>
        <Icon name="link" /> Sao chép link
      </button>
      <span className="copy-message" role="status">{status}</span>
    </div>
  </section>
}

function Roster({ players, round, mode, imageRoot, revealed, block, action, mark }) {
  const speaking = mode === 'SAY_IT'
  const submitted = players.filter(player => speaking ? player.spokenReady : player.selection).length
  const editDialog = useRef(null)
  const kickDialog = useRef(null)
  const [target, setTarget] = useState(null)
  const [name, setName] = useState('')
  const targetPresent = players.some(player => player.avatar === target?.avatar)
  return <section className="panel roster">
    <div className="panel-heading">
      <h2>Các bé trong phòng</h2>
      <span className="roster-count" role="status">{round
        ? speaking ? `Đã báo nói xong ${submitted}/${players.length}`
          : revealed ? `${submitted} bé đã chọn` : `Đã chọn ${submitted}/${players.length}`
        : `${players.length}/6`}</span>
    </div>
    {round && !revealed && <p className="roster-waiting">
      {players.length - submitted} bé {speaking ? 'chưa báo nói xong' : 'chưa chọn'}</p>}
    {players.length === 0 ? <div className="roster-empty"><Icon name="users" size={30} />
      <p>Đang chờ các bé tham gia…</p></div> :
      <ul>{players.map(player => <li key={player.avatar}>
        <span className={'animal-disc ' + player.avatar}><Animal animal={player.avatar} /></span>
        <button type="button" className="player-name" disabled={block}
          aria-label={'Sửa tên ' + participantName(player)} onClick={() => {
            setTarget(player)
            setName(player.name ?? '')
            editDialog.current.showModal()
          }}>
          <span>{participantName(player)}</span><Icon name="edit" size={16} />
        </button>
        <span className={'player-status ' + (player.correct === true ? 'is-right' : player.correct === false ? 'is-wrong' : '')}>
          {round && speaking ? speakingStatus(player, revealed) : round ? player.selection
            ? <><span>
              {round.pictures?.[player.selection] &&
                <span className="roster-picture"><Picture picture={round.pictures[player.selection]} imageRoot={imageRoot} /></span>}
              {choiceLabel(round, player.selection)}{revealed && (player.correct ? ' · Đúng' : ' · Chưa đúng')}
            </span>
              {mode !== 'TRUE_FALSE' && player.selectedWord && player.selectedWord !== choiceLabel(round, player.selection) &&
                <span className="player-word" lang="en">{player.selectedWord}</span>}
            </>
            : revealed ? 'Đã bỏ qua' : 'Đang chờ' : 'Đã tham gia'}
        </span>
        <button type="button" className="roster-remove" disabled={block}
          aria-label={'Mời bạn ra · ' + participantName(player)} title="Mời bạn ra" onClick={() => {
            setTarget(player)
            kickDialog.current.showModal()
          }}>
          <Icon name="leave" size={18} /><span>Mời bạn ra</span>
        </button>
        {speaking && round && !revealed && <div className="speaking-marks">
          <button type="button" className="button secondary" disabled={block} aria-pressed={player.speakingMark === true}
            onClick={() => mark(player.avatar, true)}>Đã nói được</button>
          <button type="button" className="button secondary" disabled={block} aria-pressed={player.speakingMark === false}
            onClick={() => mark(player.avatar, false)}>Thử thêm</button>
        </div>}
      </li>)}</ul>}
    <dialog ref={editDialog} className="close-room-dialog" aria-labelledby="edit-player-title">
      <form onSubmit={event => {
        event.preventDefault()
        editDialog.current.close()
        action('players/' + target.avatar + '/name', { name: name.trim() })
      }}>
        <h2 id="edit-player-title">Đổi tên hiển thị</h2>
        <label className="teacher-name-field roster-name-field">Tên hiển thị
          <input value={name} maxLength={maxDisplayName} placeholder={target && participantName({ avatar: target.avatar })}
            onChange={event => setName(event.target.value)} autoFocus />
        </label>
        <div className="create-actions">
          <button type="button" className="button secondary" onClick={() => editDialog.current.close()}>Hủy</button>
          <button className="button primary" disabled={block || !targetPresent}>Lưu tên</button>
        </div>
      </form>
    </dialog>
    <dialog ref={kickDialog} className="close-room-dialog" aria-labelledby="kick-player-title">
      <form method="dialog">
        <h2 id="kick-player-title">Mời bạn ra khỏi phòng?</h2>
        <p>{target && participantName(target)} có thể dùng link mời để vào lại.</p>
        <div className="create-actions">
          <button className="button secondary" autoFocus>Giữ bạn lại</button>
          <button type="button" className="button end-room-button" disabled={block || !targetPresent} onClick={() => {
            kickDialog.current.close()
            action('commands', { command: 'KICK', avatar: target.avatar })
          }}>Mời bạn ra</button>
        </div>
      </form>
    </dialog>
  </section>
}

function speakingStatus(player, revealed) {
  if (!revealed) return player.spokenReady ? 'Đã báo nói xong' : 'Đang luyện nói'
  if (player.speakingMark == null) return 'Chưa đánh giá'
  return player.speakingMark ? 'Đã nói được' : 'Thử thêm'
}

function Teacher({ view, connected, action, pending, pendingReadingPrompt }) {
  const { room, round, players, intro } = view
  const closeDialog = useRef(null)
  const revealDialog = useRef(null)
  const game = vocabularyModes[room.mode]
  const speaking = room.mode === 'SAY_IT'
  const total = room.totalRounds ?? 3
  const imageRoot = '/api/rooms/' + room.code + '/images/'
  const revealed = room.state === 'ROUND_REVEALED'
  const remaining = room.playerCount - room.submittedCount
  const block = pending || !connected
  const attempt = round?.attemptId
  useEffect(() => {
    revealDialog.current.close()
  }, [attempt, revealed])
  const command = (command, fields = {}) => action('commands', {
    command,
    roundId: round?.roundId,
    attemptId: round?.attemptId ?? intro?.stepId,
    ...fields,
  })
  return <>
    <div className="page-heading">
      <div>
        <p className="kicker"><span /> {game?.title ?? 'LISTEN & TAP'}</p>
        <h1>{intro ? 'Giới thiệu từ' : room.state === 'LOBBY' ? 'Phòng chờ' :
          room.state === 'FINISHED' ? 'Đã hoàn thành bài' : 'Bảng điều khiển'}</h1>
        <p className="room-lesson-name">{view.lessonName || (game ? 'Bài từ vựng' : 'Farm Animals')}</p>
        {room.teacherName && <p className="room-host">Giáo viên · <strong>{room.teacherName}</strong></p>}
      </div>
      <button type="button" className="button quiet" onClick={() => closeDialog.current.showModal()} disabled={block}>
        <Icon name="close" /> Đóng phòng
      </button>
    </div>
    <dialog ref={closeDialog} className="close-room-dialog" aria-labelledby="close-room-title" aria-describedby="close-room-description">
      <form method="dialog">
        <h2 id="close-room-title">Đóng phòng chơi?</h2>
        <p id="close-room-description">Link mời sẽ hết hiệu lực. {
          game ? 'Bài học vẫn được lưu trong thư viện.' : 'Cô có thể mở lại bài chơi thử từ trang chủ.'
        }</p>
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
        <h2 id="reveal-title">Mở đáp án ngay?</h2>
        <p>{remaining > 0
          ? `Còn ${remaining} bé chưa chọn, các bé sẽ bỏ qua lượt này.`
          : 'Đáp án sẽ hiện trên màn của cả lớp.'}</p>
        <div className="create-actions">
          <button className="button secondary" autoFocus>Chờ thêm</button>
          <button type="button" className="button primary" disabled={block || revealed} onClick={() => {
            revealDialog.current.close()
            command('REVEAL')
          }}>Mở đáp án ngay</button>
        </div>
      </form>
    </dialog>
    {(room.state === 'LOBBY' || intro) && <Invite code={room.code} />}
    {room.mode === 'LISTEN_PICTURE' && room.state !== 'FINISHED' &&
      <label className="reading-setting">
        <input type="checkbox" role="switch" checked={pendingReadingPrompt ?? room.showReadingPrompt ?? true} disabled={block}
          onChange={event => action('settings', { showReadingPrompt: event.target.checked })} />
        <span>Hiện câu đọc trên màn bé</span>
      </label>}
    {room.state === 'FINISHED' ? <Finished room={room} report={view.report} connected={connected}
      lessonName={view.lessonName || (game ? 'Bài từ vựng' : 'Farm Animals')} /> :
      <div className="teacher-grid">
        <section className="panel teacher-main">
          {room.state === 'LOBBY' ? <>
            <div className="lobby-picture">{game ? <Garden /> : <Farm />}</div>
            <div className="teacher-lobby-copy">
              <h2>{game ? 'Sẵn sàng vào Khu vườn ngôi sao?' : 'Sẵn sàng vào nông trại?'}</h2>
              <p>{game ? `Bộ từ của cô có ${total} vòng. ` : ''}Cô có thể bắt đầu khi ít nhất một bé đã vào phòng.</p>
              <p className="lobby-joined"><Icon name="users" size={18} /> {players.length} bé đã vào phòng</p>
              <button type="button" className="button primary" disabled={block || !players.length}
                onClick={() => command('START')}>Bắt đầu <Icon name="arrow" /></button>
            </div>
          </> : intro ? <>
            <IntroCard card={intro} imageRoot={imageRoot} teacher />
            <div className="teacher-actions intro-actions">
              <button type="button" className="button secondary" disabled={block || intro.number === 1}
                onClick={() => command('INTRO_PREV')}>Thẻ trước</button>
              <button type="button" className="button quiet" disabled={block}
                onClick={() => command('SKIP_INTRO')}>Bỏ qua giới thiệu</button>
              <button type="button" className="button primary" disabled={block} onClick={() => command('INTRO_NEXT')}>
                {intro.number === intro.total ? 'Vào chơi' : 'Thẻ tiếp theo'} <Icon name="arrow" />
              </button>
            </div>
          </> : <>
            <div className="prompt-top"><strong>Vòng {round.number}/{total}</strong>
              <Stars count={room.stars} total={total} compact={room.autoReview} /></div>
            {round.review && <p className="review-label"><Icon name="retry" /> Ôn lại nhé!</p>}
            <p className="reading-label"><Icon name="book" /> {
              speaking ? 'Từ mẫu' : !game || room.mode === 'LISTEN_PICTURE' || room.mode === 'TRUE_FALSE'
                ? 'Câu cô đọc qua Meet' : 'Từ tiếng Anh cần tìm'
            }</p>
            <div className="teacher-prompt">
              <h2 className="prompt" lang="en">{view.prompt}</h2>
              <SpeakerButton text={view.prompt} label="Nghe thử câu đọc" />
            </div>
            <RoundClue round={round} mode={speaking ? undefined : room.mode} imageRoot={imageRoot} />
            {!speaking && <div className="preview-options">{round.options.map((choice, index) =>
              <div key={choice} className={'preview-option ' + (game ? choiceColors[index] : choice)}>
                <ChoiceContent round={round} choice={choice} mode={room.mode} imageRoot={imageRoot} />
                {revealed && choice === view.answer && <Icon name="check" size={17} />}
              </div>)}</div>}
            <p className={'teacher-phase' + (revealed ? ' phase-revealed' : '')} role="status">
              <Icon name={revealed ? 'check' : 'wait'} />
              {speaking ? revealed ? 'Đã chốt đánh giá luyện nói' : 'Cô đánh giá từng bé rồi bấm Xong vòng này.'
                : revealed ? 'Đã mở đáp án' : 'Đáp án sẽ tự mở khi cả lớp chọn xong'}
            </p>
            {view.roundPassed === false && <p className="review-tip">Nhiều bé chọn chưa đúng, cô muốn thử lại không?</p>}
            <div className="teacher-actions">
              <button type="button" className="button secondary" onClick={() => command('RETRY')} disabled={block}>
                <Icon name="retry" /> Cho cả lớp thử lại
              </button>
              {!revealed && speaking && <button type="button" className="button primary" disabled={block}
                onClick={() => command('REVEAL')}>Xong vòng này <Icon name="check" /></button>}
              {!revealed && !speaking && <button type="button" className="button secondary" disabled={block}
                onClick={() => revealDialog.current.showModal()}>
                <Icon name="eye" /> Mở đáp án ngay <small>(còn {remaining} bé chưa chọn)</small>
              </button>}
              {revealed &&
                <button type="button" className="button primary" disabled={block} onClick={() => command('NEXT')}>
                  {round.number === total ? 'Hoàn thành bài' : 'Câu tiếp theo'} <Icon name="arrow" />
                </button>}
            </div>
          </>}
        </section>
        <Roster players={players} round={round} mode={room.mode} imageRoot={imageRoot} revealed={revealed} block={block}
          action={action} mark={(avatar, ok) => command('MARK', { avatar, ok })} />
      </div>}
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

function Guest({ view, action, connected, pending }) {
  const [name, setName] = useState('')
  if (view.full) return <Notice code="ROOM_FULL" detail={view.reason} />
  return <section className="child-page">
    <h1>Chọn bạn đồng hành</h1>
    {view.room.teacherName && <p className="room-host">Giáo viên · <strong>{view.room.teacherName}</strong></p>}
    {view.reason && <p className="guest-note" role="status">{messageFor(view.reason)}</p>}
    <AvatarChoices avatars={view.avatars} disabled={!connected || pending}
      select={avatar => action('join', { avatar, name: name.trim() || undefined })} />
    <label className="join-name"><span>Tên của con <small>(không bắt buộc)</small></span>
      <input type="text" maxLength={maxDisplayName} placeholder="Ví dụ An" autoComplete="nickname"
        value={name} disabled={pending} onChange={event => setName(event.target.value)} />
    </label>
  </section>
}

function ChildLobby({ view, action, disabled }) {
  const { room, avatar } = view
  const [name, setName] = useState(view.name ?? '')
  const nameForm = useRef(null)
  const garden = Boolean(vocabularyModes[room.mode])
  return <section className="child-page child-lobby">
    {garden ? <Garden avatar={avatar} /> : <div className={'lobby-avatar ' + avatar}><Animal animal={avatar} /></div>}
    <h1>Con đã vào phòng!</h1>
    {garden && <p>Bạn Thỏ chào con!</p>}
    <p className="wait-label"><Icon name="wait" /> {room.teacherName ? `Chờ ${room.teacherName} bắt đầu nhé.` : 'Chờ cô bắt đầu nhé.'}</p>
    <details className="child-lobby-options" key={avatar}>
      <summary aria-label="Đổi con vật"><Icon name="retry" /> Đổi con vật</summary>
      <AvatarChoices avatars={view.avatars ?? []} disabled={disabled} select={avatar => action('avatar', { avatar })} />
    </details>
    <details className="child-lobby-options" ref={nameForm}>
      <summary aria-label="Đặt tên của con" onClick={() => {
        if (!nameForm.current.open) setName(view.name ?? '')
      }}><Icon name="edit" /> {view.name ? 'Đổi tên' : 'Thêm tên'}</summary>
      <form onSubmit={event => {
        event.preventDefault()
        nameForm.current.open = false
        action('name', { name: name.trim() })
      }}>
        <label className="join-name">Tên của con
          <input value={name} maxLength={maxDisplayName} autoComplete="nickname" disabled={disabled}
            onChange={event => setName(event.target.value)} />
        </label>
        <button className="button secondary" disabled={disabled} aria-label="Lưu tên">Lưu tên <Icon name="check" /></button>
      </form>
    </details>
  </section>
}

function Child({ view, action, connected, pending, pendingChoice }) {
  const { room, round } = view
  if (room.state === 'FINISHED') return <Finished room={room} />
  if (room.state === 'LOBBY') return <ChildLobby view={view} action={action} disabled={!connected || pending} />
  if (room.state === 'INTRO') return <section className="child-page play-board">
    <h1>Mình học từ mới nhé!</h1>
    <IntroCard card={view.intro} imageRoot={'/api/rooms/' + room.code + '/images/'} />
  </section>

  return <RoundGame view={view} connected={connected} pendingChoice={pendingChoice} choose={choice => action('choices', {
    roundId: round.roundId, attemptId: round.attemptId, choice,
  })} pendingSpoken={pending} onSpoken={() => action('spoken', { roundId: round.roundId, attemptId: round.attemptId })} />
}

function Finished({ room, report, connected, lessonName }) {
  const { sound } = useGameAudio()
  const celebrated = useRef(false)
  useEffect(() => {
    if (celebrated.current) return
    celebrated.current = true
    sound('fanfare')
  }, [sound])
  const garden = Boolean(vocabularyModes[room.mode])
  const fullGarden = room.stars === room.totalRounds
  return <>
    <section className="finished child-page">
      <Stars count={room.stars} total={room.totalRounds} compact={room.autoReview} />
      <h1>{garden
        ? fullGarden ? 'Vườn sao đã bừng sáng!' : 'Vườn sao đã sáng thêm rồi!'
        : 'Cổng nông trại đã mở!'}</h1>
      <p>{garden && fullGarden ? 'Chúc mừng cả lớp đã gom đủ sao!' : 'Cảm ơn cả lớp đã giúp bạn Thỏ!'}</p>
      {garden ? <Garden celebrate /> : <Farm open />}
    </section>
    {report && <ClassReport report={report} code={room.code} lessonName={lessonName} connected={connected} />}
  </>
}

function Notice({ code, teacher, detail }) {
  const closed = code === 'ROOM_CLOSED'
  return <section className="notice child-page">
    <div className="lobby-avatar rabbit"><Animal animal="rabbit" /></div>
    <h1>{closed && !teacher ? 'Buổi chơi đã kết thúc. Hẹn gặp lại nhé!' : messageFor(code)}</h1>
    {detail && <p>{messageFor(detail)}</p>}
    {teacher && <a className="button secondary" href="/lessons">Về thư viện bài học</a>}
  </section>
}

function Room({ route }) {
  const { view, error, connected, waiting, send } = useRoom(route.code)
  const { sound } = useGameAudio()
  const activeAction = useRef(null)
  const [operation, setOperation] = useState(null)
  const roundKey = view?.intro?.stepId ?? attemptKey(view?.round)
  const currentAction = operation?.roundKey === roundKey ? operation : null

  useEffect(() => {
    const request = activeAction.current
    if (!connected && (request?.endpoint === 'choices' || request?.endpoint === 'spoken')) {
      activeAction.current = null
      request.controller.abort()
      setOperation(current => current === request ? null : current)
    }
  }, [connected])

  async function action(endpoint, body) {
    if (!connected || activeAction.current?.roundKey === roundKey) return
    if (endpoint === 'join' || endpoint === 'avatar') sound('tap')
    const controller = new AbortController()
    const request = { roundKey, endpoint, body, pending: true, controller }
    activeAction.current = request
    setOperation(request)
    try {
      await send(endpoint, body, controller.signal)
      if (activeAction.current === request) setOperation(null)
    } catch (failure) {
      if (activeAction.current === request) setOperation({ roundKey, endpoint, error: failure.message })
    } finally {
      if (activeAction.current === request) activeAction.current = null
    }
  }

  const teacherPage = route.page === 'teacher'
  const pendingReadingPrompt = currentAction?.pending && currentAction.endpoint === 'settings'
    ? currentAction.body.showReadingPrompt : undefined
  const choiceResolved = view?.selection || view?.room.state === 'ROUND_REVEALED'
  const spokenResolved = view?.spokenReady || view?.room.state === 'ROUND_REVEALED'
  const actionError = (currentAction?.endpoint === 'choices' && choiceResolved) ||
    (currentAction?.endpoint === 'spoken' && spokenResolved) ? null : currentAction?.error
  const notice = error ?? (view?.role === 'ended' ? view.reason : null)
    ?? (teacherPage && view && view.role !== 'teacher' ? 'TEACHER_ONLY' : null)
    ?? (!teacherPage && view?.role === 'teacher' ? 'TEACHER_SESSION' : null)

  const roomMode = view?.room.mode
  useEffect(() => {
    document.title = (teacherPage ? 'Phòng giáo viên' : roomMode === 'FARM' ? 'Nông trại' : 'Khu vườn ngôi sao') + ' · ' + title
  }, [teacherPage, roomMode])

  return <>
    <Header code={teacherPage && view?.role === 'teacher' ? route.code : null} avatar={view?.avatar} name={view?.name} audio />
    <main className={'shell room-content ' + (teacherPage ? 'teacher-page' : '')}>
      {notice ? <Notice code={notice} teacher={teacherPage} /> : <>
        {waiting && <p className="connection" role="status"><Icon name="wait" /> Đang chờ kết nối…</p>}
        {actionError && <p className="error action-error" role="alert">{actionError}</p>}
        {!view && !waiting && <p className="loading" role="status">Đang mở phòng…</p>}
        {view?.role === 'teacher' && <Teacher view={view} connected={connected} action={action}
          pending={currentAction?.pending} pendingReadingPrompt={pendingReadingPrompt} />}
        {view?.role === 'guest' && <Guest view={view} connected={connected} action={action} pending={currentAction?.pending} />}
        {view?.role === 'child' && <Child view={view} connected={connected} action={action} pending={currentAction?.pending}
          pendingChoice={connected && currentAction?.pending ? currentAction.body.choice : null} />}
      </>}
    </main>
  </>
}

function App() {
  const route = roomRoute(location.pathname)
  if (route) return <Room route={route} />
  if (location.pathname === '/') return <Home />
  const lesson = /^\/lessons(?:\/([0-9a-f-]{36}))?\/?$/i.exec(location.pathname)
  if (lesson || /^\/vocabulary\/?$/.test(location.pathname)) return <><Header audio /><TeacherLibrary lessonId={lesson?.[1]} /></>
  return <><Header /><main className="shell"><Notice code="ROOM_NOT_FOUND" /></main></>
}

createRoot(document.getElementById('root')).render(<AudioProvider><App /></AudioProvider>)

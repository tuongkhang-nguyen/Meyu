import { findSoundEnabled } from './website-preferences.js'
import React, { useEffect, useRef, useState } from 'react'
import { TeacherRoundActions } from './teacher-controls.jsx'
import { Icon } from './art.jsx'
import { playTap, SpeakerButton, useGameAudio } from './audio.jsx'
import { PlaygroundScene } from './playground.jsx'
import { cancelSpeech } from './speech.js'
import { TeacherGameHeader, TeacherSpeakingCue } from './play.jsx'

const praise = ['Amazing!', 'Well done!', 'Great job!', 'Fantastic!', 'You found it!', 'Excellent!']
const encouragement = ['Nice try!', 'Good effort!', 'Keep going!', 'Better luck next time!']
const pick = messages => messages[Math.floor(Math.random() * messages.length)]

export function FindRound({ view, imageRoot, connected = true, pending, choose, reportImage, command, titleRef, pause, previewPlayerId, readOnly = false, board }) {
  const { room, round } = view
  const find = round.findObjects
  const { scene, phase, self } = find
  const teacher = Boolean(command)
  const ready = phase === 'READY'
  const running = phase === 'RUNNING'
  const resolved = phase === 'RESOLVED'
  const [failedAudio, setFailedAudio] = useState(null)
  const [failedImages, setFailedImages] = useState(null)
  const [visual, setVisual] = useState(null)
  const [sound, setSound] = useState(findSoundEnabled)
  const previous = useRef(null)
  const sent = useRef(null)
  const seenAnswer = useRef(null)
  const discardDialog = useRef(null)
  const pendingAdvance = useRef(null)
  const { hear } = useGameAudio()
  const audio = !teacher && !readOnly && !room.teacherSpeaking && connected && sound ? find.speech : null

  useEffect(() => {
    const before = previous.current
    previous.current = { id: round.attemptId, phase, connected }
    if (audio && before?.id === round.attemptId && before.phase === 'READY' && before.connected && running) {
      hear(audio, result => {
        if (result === 'unavailable' || result === 'blocked') setFailedAudio(round.attemptId)
      })
    }
  }, [audio, phase, room.gameId, round.attemptId, connected, hear, running])

  useEffect(() => {
    if (!teacher && !readOnly) return () => cancelSpeech()
  }, [room.gameId, round.attemptId, resolved, teacher, readOnly])

  const turn = room.gameId + ':' + round.attemptId
  const interactive = !teacher && !readOnly && running && connected && !room.teacherSpeaking
  const active = interactive && visual?.turn === turn ? visual : null
  const controlled = find.revealMode === 'TEACHER_CONTROLLED'
  const awaiting = Boolean(running && self?.awaiting)
  const confirmed = Boolean(active && self?.attempts === active.step + 1 && self.selected === active.id)
  const outcome = confirmed && !awaiting && self.correct != null &&
    (self.correct === false || active.stage === 'checking' && (controlled || active.elapsed))
    ? self.correct ? 'correct' : 'wrong' : null

  useEffect(() => {
    if (!interactive || sent.current?.turn !== turn) {
      sent.current = null
      setVisual(null)
    }
  }, [turn, interactive])

  useEffect(() => {
    if (!active || active.stage !== 'selected') return
    const timer = setTimeout(() => setVisual(current => current === active ? { ...active, stage: 'checking' } : current), 140)
    return () => clearTimeout(timer)
  }, [active])

  useEffect(() => {
    if (controlled || !active || active.stage !== 'checking' || active.elapsed) return
    const timer = setTimeout(() => setVisual(current => current === active ? { ...active, elapsed: true } : current),
      Math.max(0, active.startedAt + 720 - performance.now()))
    return () => clearTimeout(timer)
  }, [active, controlled])

  useEffect(() => {
    const previous = seenAnswer.current
    seenAnswer.current = interactive && self ? { turn, attempts: self.attempts, awaiting } : null
    if (!controlled || !interactive || !self || awaiting || sent.current || previous?.turn !== turn ||
        !previous.awaiting || previous.attempts !== self.attempts) return
    const request = { turn }
    sent.current = request
    setVisual({ turn, id: self.selected, step: self.attempts - 1, request, stage: 'checking', elapsed: true,
      praise: pick(praise), encouragement: pick(encouragement) })
  }, [turn, interactive, controlled, awaiting, self?.attempts, self?.selected])

  const sounded = useRef(null)
  useEffect(() => {
    if (!outcome || !active || sounded.current === active.request) return
    sounded.current = active.request
    if (sound) playTap(outcome === 'correct' ? 780 : 370)
  }, [outcome, active, sound])

  useEffect(() => { discardDialog.current?.close() }, [turn])

  function selectObject(id) {
    if (blocked || !choose || sent.current) return
    const step = 0
    const request = { turn }
    sent.current = request
    setVisual({ turn, id, step, request, stage: 'selected', startedAt: performance.now(),
      praise: pick(praise), encouragement: pick(encouragement) })
    if (sound) playTap()
    Promise.resolve(choose(id, step)).then(response => {
      if (response?.view || sent.current !== request) return
      sent.current = null
      setVisual(null)
    })
  }

  const recentImageFailures = failedImages?.scene === scene.id ? failedImages.ids : null
  function imageFailed(id) {
    if (recentImageFailures?.includes(id)) return
    setFailedImages(before => ({ scene: scene.id, ids: before?.scene === scene.id
      ? [...new Set([...before.ids, id])] : [id] }))
    if (!teacher && !readOnly) reportImage?.(id)
  }
  const previewProgress = teacher && previewPlayerId ? find.players?.[previewPlayerId] : null
  const checking = Boolean(active && !outcome && !(controlled && awaiting && active.stage !== 'selected'))
  const selectedId = teacher ? previewProgress?.selected : active?.id ?? self?.selected
  const graded = teacher ? previewProgress : self
  const wrongId = !checking && !graded?.awaiting && graded?.correct === false ? selectedId : null
  const correctId = teacher || resolved || wrongId ? find.target : !checking && self?.correct ? self.selected : null
  const blocked = !interactive || pending || Boolean(active || self)
  const feedback = checking ? active.stage === 'selected' ? 'Got it!' : "Let's see…"
    : awaiting ? 'Answer selected! Waiting for your teacher…' : resolved ? 'Cùng xem đáp án nhé!'
    : self?.correct ? (active?.praise ?? 'Great job!') + ' Chờ cô nhé.'
    : wrongId ? (active?.encouragement ?? 'Nice try!') + ' Chờ câu tiếp theo nhé.'
    : pending ? 'Đang gửi lựa chọn…' : 'Chạm vào đồ vật con tìm được.'
  const submitted = Object.entries(find.players ?? {})
  const waitingPlayers = submitted.filter(([, state]) => state.awaiting)
  const found = submitted.filter(([, state]) => state.correct && !state.awaiting).length
  const incorrect = submitted.length - waitingPlayers.length - found
  const complete = running && room.playerCount > 0 && submitted.length === room.playerCount && !waitingPlayers.length
  const [confirmAction, setConfirmAction] = useState(null)
  function advance(action) {
    if (action === 'REVEAL' && waitingPlayers.length) return publish(waitingPlayers)
    if (action !== 'REVEAL' && !waitingPlayers.length) return command(action)
    pendingAdvance.current = { turn, action }
    setConfirmAction(action)
    discardDialog.current.showModal()
  }
  function publish(entries) {
    command('FIND_PUBLISH', { findAttempts: Object.fromEntries(entries.map(([id, state]) => [id, state.attempts])) })
  }
  return <section className={'find-round' + (teacher ? ' find-teacher' : '')} aria-label="Tìm đồ vật">
    {teacher ? <TeacherGameHeader title="Tìm đồ vật" number={round.number} total={room.totalRounds} titleRef={titleRef} />
      : <header className="find-game-header">
      <h2>Tìm đồ vật</h2>
      <span>Câu {round.number}/{room.totalRounds}</span>
    </header>}
    {teacher ? <div className="teacher-answer-bar">
      <span>Đáp án của cô</span><strong lang="en"
        data-pointer-target={resolved || running && find.mode !== 'LISTENING' ? 'find-prompt' : undefined}>{find.prompt}</strong>
      {find.meaning && <span>{find.meaning}</span>}
      <SpeakerButton text={find.prompt} label="Phát âm từ mục tiêu" pointerId={running && find.mode !== 'READING' && !board ? 'find' : undefined} />
    </div> : <div className="find-question">
      {ready ? <strong lang="en">Get ready!</strong> : find.prompt
        ? <span className="find-prompt" lang="en">{!resolved && 'Find the '}
          <strong className="find-target" data-pointer-target="find-prompt">{find.prompt}</strong>{!resolved && ''}</span>
        : <strong>Nghe và tìm đồ vật</strong>}
      {audio && <SpeakerButton text={audio} label="Nghe lại" pointerId="find" meetFallback />}
      {!readOnly && <button className="button quiet find-sound" type="button"
        aria-label="Âm thanh" aria-pressed={sound} onClick={() => {
          if (sound) cancelSpeech()
          sessionStorage.setItem('little-english-quest.find-sound', sound ? 'off' : 'on')
          setSound(!sound)
        }}><Icon name="speaker" size={18} /> {sound ? 'Bật' : 'Tắt'}</button>}
      {audio && failedAudio === round.attemptId && <small role="status">Bấm Nghe lại hoặc nghe cô đọc qua Meet.</small>}
    </div>}
    {room.teacherSpeaking && !teacher && <TeacherSpeakingCue />}
    {board ?? <PlaygroundScene scene={scene} neutralLabels disabled={blocked} readOnly={teacher || readOnly} touchStage={!teacher && !readOnly}
      imageRoot={imageRoot} selectedId={selectedId} correctId={correctId} wrongId={wrongId}
      checkingId={checking ? active.id : undefined} feedbackMotion={outcome} unavailableImages={recentImageFailures}
      onImageFailure={imageFailed} onSelect={selectObject} />}
    {(recentImageFailures?.length || (teacher && find.imageFailures?.length)) ? <p className="find-feedback" role="status">
      {teacher ? 'Có ảnh không tải được. Cô có thể bỏ qua câu này.' : 'Có ảnh chưa tải được. Con báo cô nhé.'}
    </p> : null}
    {teacher ? <TeacherRoundActions><section className="teacher-action-bar" aria-label="Điều khiển câu hiện tại" aria-busy={pending || undefined}>
      <p className="find-class-progress">{submitted.length}/{room.playerCount} đã chọn · {waitingPlayers.length} chờ công bố · {found} đúng · {incorrect} sai</p>
      <div className="find-actions">
        {running && pause}
        {ready && <button className="button primary" disabled={pending} onClick={() => command('FIND_START')}>
          <Icon name="arrow" size={18} /> Bắt đầu câu hỏi
        </button>}
        {running && !complete && <button className="button primary" disabled={pending}
          onClick={() => advance('REVEAL')}><Icon name="eye" size={18} /> Công bố đáp án</button>}
        {resolved || complete ? <button className="button primary" disabled={pending} onClick={() => command('NEXT')}>
          {round.number === room.totalRounds ? 'Kết thúc trò chơi' : 'Câu tiếp theo'} <Icon name="arrow" size={18} />
        </button> : <button className="button quiet" disabled={pending} onClick={() => advance('SKIP_ROUND')}>Bỏ qua câu</button>}
      </div>
      <dialog ref={discardDialog} className="close-room-dialog" aria-labelledby="find-discard-title">
        <form method="dialog">
          <h2 id="find-discard-title">{confirmAction === 'REVEAL' ? 'Hiện đáp án cho cả lớp?' : 'Còn bé đang chờ công bố'}</h2>
          <p>{confirmAction === 'REVEAL' ? 'Cả lớp sẽ thấy đồ vật đúng và câu hỏi sẽ kết thúc.' :
            'Nếu tiếp tục, các lượt đang chờ sẽ không được tính là bé tự tìm đúng.'}</p>
          <div className="create-actions">
            <button className="button secondary" autoFocus>Quay lại</button>
            <button type="button" className="button primary" disabled={pending} onClick={() => {
              const request = pendingAdvance.current
              discardDialog.current.close()
              if (request?.turn === turn) {
                if (request.action === 'REVEAL' && waitingPlayers.length) publish(waitingPlayers)
                else command(request.action, { discardFind: request.action !== 'REVEAL' })
              }
            }}>Tiếp tục</button>
          </div>
        </form>
      </dialog>
    </section></TeacherRoundActions> : <p className="find-feedback" role="status" data-sidekick-duplicate={Boolean(outcome || awaiting || self?.correct != null) || undefined}>{!connected ? 'Đang nối lại…' : ready ? '' : feedback}</p>}
  </section>
}

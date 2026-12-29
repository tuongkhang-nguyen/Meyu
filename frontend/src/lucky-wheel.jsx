import { base } from './base.js'
import { useReducedMotion } from './use-reduced-motion.js'
import { useSoundSettings } from './sound-settings.js'
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { TeacherRoundActions } from './teacher-controls.jsx'
import { Icon, Star } from './art.jsx'
import { playTap, SpeakerButton } from './audio.jsx'
import { wordKey } from './lesson.js'
import { Picture, TeacherGameHeader, TeacherSpeakingCue } from './play.jsx'
import './lucky-wheel.css'

const sizes = [4, 6, 8, 10, 12]
const colors = [
  ['#fff0b2', '#efba68'], ['#d6f9df', '#8ad4b8'], ['#ffe2e9', '#ef9fbc'],
  ['#efe1ff', '#bb9fe9'], ['#d8f4ff', '#8cc9ec'], ['#ffe6c8', '#f0a47f'],
]
const learningModes = {
  PICTURE_CHALLENGE: 'Nhìn hình và nói',
  WORD_CHALLENGE: 'Đọc từ hoặc nói nghĩa',
  FLASHCARD_REVIEW: 'Ôn hình và từ',
}

export function wheelSettings(input) {
  return { mode: 'WORD_CHALLENGE', permission: 'BOTH', size: 6, acceptFewer: false, repeat: false, turns: null, prompt: '', ...input }
}

export function wheelCards(cards, mode) {
  const seen = new Set()
  return cards.filter(card => {
    const word = wordKey(card.word ?? '')
    const key = JSON.stringify([word, wordKey(card.meaning ?? ''), card.picture?.kind ?? null, card.picture?.value ?? null])
    if (!word || seen.has(key) || (mode !== 'WORD_CHALLENGE' && (!card.picture || card.picture.kind === 'PLACEHOLDER'))) return false
    seen.add(key)
    return true
  })
}

export function wheelBlocked(cards, input) {
  const settings = wheelSettings(input)
  const count = wheelCards(cards, settings.mode).length
  return count < 2 || (count < settings.size && !settings.acceptFewer)
    || (settings.repeat && settings.turns != null && (!Number.isInteger(settings.turns) || settings.turns < 1 || settings.turns > 60))
}

function WheelPicture({ picture, imageRoot }) {
  return picture ? <Picture picture={picture} imageRoot={imageRoot} /> : null
}

const point = (angle, radius) => [50 + Math.sin(angle) * radius, 50 - Math.cos(angle) * radius]

export function wheelAngle(index, count) {
  return 360 * 5 - (index + .5) * 360 / count
}

function WheelFace({ segments, imageRoot, spin, timeline, phase, sparkle, readyGlow, reduceMotion }) {
  const reduced = useReducedMotion(reduceMotion)
  const disc = useRef(null)
  const paintId = useId() + '-wheel-paint'
  const count = segments.length
  const rotation = spin ? wheelAngle(spin.index, count) : 0
  useLayoutEffect(() => {
    if (!timeline || reduced
      || document.querySelector('[data-reduce-motion]') || !disc.current?.animate) return
    const elapsed = timeline.elapsed + performance.now() - timeline.receivedAt
    if (elapsed >= timeline.duration) return
    const motion = disc.current.animate([
      { transform: 'rotate(0deg)', easing: 'cubic-bezier(.42, .02, .24, 1)' },
      { transform: 'rotate(' + rotation + 'deg)', offset: 1 },
    ], { duration: timeline.duration, fill: 'none' })
    motion.currentTime = elapsed
    return () => motion.cancel()
  }, [timeline, rotation, reduced])

  const track = count > 6 ? 36 : 32
  const labelRadius = Math.min(47 - track, track * Math.sin(Math.PI / count) - .6)
  const selectedId = phase !== 'SPINNING' ? spin?.targetId : undefined

  return <div className="wheel-face" role="img" aria-label={'Vòng quay ' + count + ' ô'}
    aria-description={segments.map(segment => segment.word).filter(Boolean).join(', ') || undefined}
    data-dense={count >= 8 || undefined} data-result={Boolean(selectedId) || undefined} data-sparkle={sparkle || undefined}
    data-spinning={phase === 'SPINNING' || undefined} data-ready-glow={readyGlow || undefined}
    style={phase === 'SPINNING' ? { '--wheel-light-offset': `${-(timeline?.elapsed ?? 0)}ms` } : undefined}>
    <svg className="wheel-rim" viewBox="0 0 100 100" aria-hidden="true">
      {Array.from({ length: 24 }, (_, index) => {
        const [x, y] = point(index * Math.PI / 12, 47.6)
        return <circle key={index} cx={x} cy={y} r=".66" />
      })}
    </svg>
    {phase === 'SPINNING' && <div className="wheel-rim-animation" aria-hidden="true" />}
    <div className="wheel-pointer" aria-hidden="true" />
    <div className="wheel-viewport">
      <div ref={disc} className="wheel-disc" style={{ transform: 'rotate(' + rotation + 'deg)',
        '--wheel-text-turn': selectedId ? -rotation + 'deg' : undefined }}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <defs>{colors.map(([light, shade], index) => <radialGradient key={shade} id={paintId + index} cx="50%" cy="50%" r="50%" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={light} /><stop offset=".68" stopColor={light} /><stop offset="1" stopColor={shade} />
          </radialGradient>)}</defs>
          {segments.map((segment, index) => {
            const [x1, y1] = point(index * 2 * Math.PI / count, 49.7)
            const [x2, y2] = point((index + 1) * 2 * Math.PI / count, 49.7)
            return <path key={segment.id} d={`M 50 50 L ${x1} ${y1} A 49.7 49.7 0 0 1 ${x2} ${y2} Z`}
              fill={`url(#${paintId}${index % colors.length})`} data-used={segment.used || undefined} data-selected={selectedId === segment.id || undefined} />
          })}
        </svg>
        {segments.map((segment, index) => {
          const [x, y] = point((index + .5) * 2 * Math.PI / count, track)
          const combined = segment.word && segment.picture
          const [width, height] = combined ? [1.44, 1.36] : segment.word ? [1.7, 1] : [1.4, 1.4]
          return <div key={segment.id} className="wheel-segment" data-used={segment.used || undefined}
            data-kind={combined ? 'combined' : segment.word ? 'word' : 'picture'}
            style={{ left: x + '%', top: y + '%', width: `${labelRadius * width}%`, height: `${labelRadius * height}%` }}>
            {segment.picture && <div className="wheel-segment-picture"><WheelPicture picture={segment.picture} imageRoot={imageRoot} /></div>}
            {segment.word && <span className="wheel-segment-word" lang="en" title={segment.word}>{segment.word}</span>}
          </div>
        })}
      </div>
    </div>
    <span className="wheel-hub" aria-hidden="true"><Star /></span>
  </div>
}

export function LuckyWheelOptions({ value, onChange, cards: inputCards, disabled }) {
  const cards = inputCards ?? []
  const settings = wheelSettings(value)
  const eligible = wheelCards(cards, settings.mode)
  const count = Math.min(eligible.length, settings.size)
  const firstSize = eligible.length === settings.size + 1 ? count - 1 : count
  const segments = eligible.slice(0, firstSize).map((card, index) => ({
    id: index, word: settings.mode === 'PICTURE_CHALLENGE' ? null : card.word,
    picture: settings.mode === 'WORD_CHALLENGE' ? null : card.picture,
  }))
  const edit = fields => onChange({ ...settings, ...fields })
  return <fieldset className="wheel-configuration" disabled={disabled}>
    <legend>Vòng quay may mắn</legend>
    <div className="wheel-settings-layout" data-preview={segments.length >= 2 || undefined}>
      <div className="wheel-settings-controls">
        <div className="wheel-fields">
          <label>Chế độ học
            <select value={settings.mode} onChange={event => edit({ mode: event.target.value, acceptFewer: false })}>
              {Object.entries(learningModes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label>Ai được quay
            <select value={settings.permission} onChange={event => edit({ permission: event.target.value })}>
              <option value="TEACHER">Chỉ cô</option><option value="PUPIL">Bé được chọn</option><option value="BOTH">Cô hoặc bé được chọn</option>
            </select>
          </label>
          <label>Số ô vòng quay
            <select value={settings.size} onChange={event => edit({ size: Number(event.target.value), acceptFewer: false })}>
              {sizes.map(size => <option key={size} value={size}>{size} ô</option>)}
            </select>
          </label>
          <label>Câu hỏi gợi ý
            <input value={settings.prompt} placeholder="What's this?" maxLength={120} onChange={event => edit({ prompt: event.target.value })} />
          </label>
          <label className="wheel-check"><input type="checkbox" checked={settings.repeat}
            onChange={event => edit({ repeat: event.target.checked })} /> Cho phép lặp từ</label>
          {settings.repeat && <label>Số lượt chơi
            <input type="number" min="1" max="60" placeholder={eligible.length || '6'} value={settings.turns ?? ''}
              onChange={event => edit({ turns: event.target.value ? Number(event.target.value) : null })} />
          </label>}
        </div>
        <p role="status">{eligible.length} từ hợp lệ cho chế độ này.
          {cards.length > eligible.length && ' Bỏ qua ' + (cards.length - eligible.length) + ' thẻ thiếu dữ liệu hoặc bị trùng.'}
          {eligible.length < 2 && ' Cô cần ít nhất hai từ.'}
          {settings.repeat && settings.turns > 0 && settings.turns < eligible.length && ` Dự kiến luyện ${settings.turns}/${eligible.length} từ.`}
        </p>
        {eligible.length >= 2 && eligible.length < settings.size && <label className="wheel-check">
          <input type="checkbox" checked={settings.acceptFewer} onChange={event => edit({ acceptFewer: event.target.checked })} />
          Dùng {count} ô trên vòng quay
        </label>}
      </div>
      {segments.length >= 2 && <figure className="wheel-config-preview">
        <figcaption>Xem trước vòng quay</figcaption>
        <WheelFace segments={segments} imageRoot={base + '/api/lessons/images/'} />
      </figure>}
    </div>
  </fieldset>
}

const feedback = {
  CORRECT: ['check', 'Well done!'], INCORRECT: ['close', 'Nice try!'],
  COMPLETED: ['check', 'Great work!'], SKIPPED: ['arrow', 'Cô đã bỏ qua lượt này.'],
}

export function LuckyWheelRound({ view, imageRoot, action, command, titleRef, blocked, readOnly, pause, showRoster, connected = true, onPhaseChange }) {
  const { room, round } = view
  const wheel = round.wheel
  const { spin, mark } = wheel
  const teacher = Boolean(command)
  const feedbackMark = wheel.phase === 'REVIEWED' ? mark : null
  const [settled, setSettled] = useState(null)
  const [animatedMark, setAnimatedMark] = useState(null)
  const [pulseSpin, setPulseSpin] = useState(false)
  const { effects } = useSoundSettings()
  const [teacherMuted, setTeacherMuted] = useState(false)
  const sound = effects && !teacherMuted
  const previous = useRef(null)
  const liveSpin = useRef(null)
  // Keep the original clock sample for this spin so a newer room snapshot cannot restart its animation.
  const timeline = useMemo(() => spin && wheel.phase === 'SPINNING' && spin.endsAt > wheel.serverTime
    ? { duration: spin.endsAt - spin.startedAt, elapsed: Math.max(0, wheel.serverTime - spin.startedAt), receivedAt: performance.now() }
    : null, [spin?.id])
  const phase = wheel.phase === 'SPINNING' && settled === spin?.id ? 'CHALLENGE' : wheel.phase
  const visualPhase = phase !== 'REVIEWED' && timeline && settled !== spin.id ? 'SPINNING' : phase
  useEffect(() => { onPhaseChange?.({ id: spin?.id, phase }) }, [onPhaseChange, phase, spin?.id])
  const segment = spin && wheel.segments.find(item => item.id === spin.targetId)
  const disabled = blocked || readOnly || room.teacherSpeaking
  const pupilControl = !teacher && wheel.self && wheel.permission !== 'TEACHER'
  const wordReveal = wheel.mode === 'WORD_CHALLENGE' ? wheel.answer : null
  const sharedResult = Boolean(mark && (wheel.mode !== 'WORD_CHALLENGE' || mark === 'CORRECT' || mark === 'INCORRECT'))
  const send = (type, fields) => action?.('wheel', { gameId: room.gameId, roundId: round.roundId,
    attemptId: round.attemptId, controlId: wheel.controlId, action: type, ...fields })
  useLayoutEffect(() => {
    if (!timeline) return
    const deadline = timeline.receivedAt + timeline.duration - timeline.elapsed
    const settle = () => {
      if (document.visibilityState !== 'visible') liveSpin.current = null
      if (performance.now() >= deadline) setSettled(spin.id)
    }
    const timer = setTimeout(() => setSettled(spin.id), Math.max(0, deadline - performance.now()))
    document.addEventListener('visibilitychange', settle)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', settle)
    }
  }, [timeline])

  useEffect(() => {
    const before = previous.current
    previous.current = { spin: spin?.id, mark, attempt: round.attemptId, connected, unlocked: wheel.pupilSpinUnlocked }
    if (pupilControl) setPulseSpin(Boolean(wheel.pupilSpinUnlocked && before?.unlocked === false
      && before.attempt === round.attemptId && connected && before.connected && !readOnly))
    if (!connected) liveSpin.current = null
    if (!before || before.attempt !== round.attemptId || readOnly || !connected || !before.connected
      || document.visibilityState !== 'visible') return
    if (spin && spin.id !== before.spin && phase === 'SPINNING') {
      liveSpin.current = spin.id
      if (sound) playTap(380)
    }
    if (phase === 'CHALLENGE' && liveSpin.current === spin?.id) {
      liveSpin.current = null
      if (sound) playTap(570)
    }
    if (feedbackMark && feedbackMark !== before.mark) {
      setAnimatedMark(spin?.id)
      if (sound && mark !== 'SKIPPED') playTap(mark === 'INCORRECT' ? 330 : 740)
    }
  }, [spin?.id, phase, mark, feedbackMark, round.attemptId, readOnly, connected, wheel.pupilSpinUnlocked, pupilControl, sound])

  const spinAction = <button type="button" className="button primary wheel-spin" disabled={disabled || !wheel.canSpin}
    data-pulse={pulseSpin && !disabled && wheel.canSpin || undefined} onAnimationEnd={() => setPulseSpin(false)}
    onClick={() => send('SPIN')}>
    <Icon name={wheel.canSpin ? 'retry' : 'lock'} /> Quay vòng quay
  </button>
  return <section className="wheel-workspace" data-variant={teacher ? 'teacher' : 'student'}>
    <div className="wheel-top">
      {teacher ? <TeacherGameHeader title="Vòng quay may mắn" titleRef={titleRef} number={round.number} total={room.totalRounds} />
        : <header className="wheel-heading"><h1>Vòng quay may mắn</h1><span>Lượt {round.number}/{room.totalRounds}</span></header>}
      {teacher && wheel.progress && <div className="wheel-progress">
        <span>Đã quay {wheel.progress.selectedWords}/{wheel.progress.totalWords} từ</span>
        <span>Đã luyện tập {wheel.progress.practicedWords}/{wheel.progress.totalWords} từ</span>
        <span>Đã đánh giá {wheel.progress.assessedTurns} lượt</span>
      </div>}
      {teacher && !readOnly && effects && <button type="button" className="button quiet wheel-sound" aria-label="Âm thanh vòng quay" aria-pressed={sound}
        title={sound ? 'Tắt âm thanh vòng quay trên máy cô' : 'Bật âm thanh vòng quay trên máy cô'}
        onClick={() => setTeacherMuted(sound)}>
        <Icon name="speaker" size={20} />
      </button>}
    </div>
    {room.teacherSpeaking && !teacher && <TeacherSpeakingCue />}
    <div className="wheel-stage">
      <div className="wheel-presentation" data-pointer-board="board:wheel">
        <span className="wheel-twinkle" aria-hidden="true">✦</span>
        <WheelFace segments={wheel.segments} reduceMotion={view.room.appearance?.reduceMotion} imageRoot={imageRoot} spin={spin} phase={visualPhase} timeline={timeline}
          readyGlow={pulseSpin && !disabled && wheel.canSpin} sparkle={visualPhase === 'CHALLENGE' && settled === spin?.id} />
      </div>
      <section className="wheel-challenge" aria-label="Thử thách vòng quay"
        data-pointer-board="board:wheel-challenge" data-mark={feedbackMark ?? undefined}
        data-phase={visualPhase} data-can-spin={wheel.canSpin && !disabled || undefined}
        data-word-reveal={wheel.mode === 'WORD_CHALLENGE' && (visualPhase === 'CHALLENGE' || visualPhase === 'REVIEWED') || undefined}>
        {wheel.pupil && <p className="wheel-turn">Lượt của <strong>{wheel.pupil.name}</strong></p>}
        {phase === 'READY' ? <>
          {wheel.canSpin || !teacher ? <>
            {!teacher && <span className="wheel-state-icon" aria-hidden="true"><Icon name={wheel.canSpin ? 'unlock' : 'lock'} size={24} /></span>}
            {!teacher && wheel.canSpin && <strong lang="en">Your turn!</strong>}
            <strong lang="en" role="status">{wheel.canSpin ? 'Spin the wheel!'
              : wheel.self ? 'Wait for your teacher!' : 'Wait for your turn!'}</strong>
            {pupilControl && !wheel.canSpin && <p>Chờ cô cho phép quay nhé!</p>}
            {!teacher && spinAction}</> : <p role="status">{wheel.pupil ? 'Chờ bé được chọn quay.' : 'Cô chọn bé thực hiện lượt này.'}</p>}
        </> : visualPhase === 'SPINNING' ? <p role="status">Vòng quay đang quay…</p> : <>
          <p className="wheel-prompt" lang="en" data-pointer-target="wheel-prompt">{wheel.prompt}</p>
          <div className="wheel-selected" data-pointer-target="wheel-card"
            data-pointer-art={wordReveal?.picture || segment?.picture ? true : undefined} data-arrived={settled === spin?.id && !mark && !readOnly || undefined}>
            <WheelPicture picture={wordReveal?.picture ?? segment?.picture} imageRoot={imageRoot} />
            {segment?.word && <strong lang="en">{segment.word}</strong>}
          </div>
          {(teacher || mark) && wheel.answer && <div className="wheel-revealed" data-pointer-block={teacher && !sharedResult ? '' : undefined}>
            {!segment?.word && <strong lang="en" data-pointer-target={sharedResult ? 'wheel-result-word' : undefined}>{wheel.answer.word}</strong>}
            {wheel.answer.meaning && <p className="wheel-meaning" lang="vi"
              data-pointer-target={sharedResult ? 'wheel-meaning' : undefined}>{wheel.answer.meaning}</p>}
            {!readOnly && <SpeakerButton text={wheel.answer.word} label="Nghe từ tiếng Anh"
              pointerId={sharedResult ? 'wheel' : undefined} meetFallback={!teacher} />}
          </div>}
          {mark ? <>
            {feedbackMark && <p className="wheel-feedback" role="status" data-animate={!readOnly && animatedMark === spin?.id || undefined}
              lang={feedbackMark === 'SKIPPED' ? 'vi' : 'en'}><Icon name={feedback[feedbackMark][0]} /> {feedback[feedbackMark][1]}</p>}
          </> : <p role="status">{teacher ? 'Nghe bé trả lời qua Meet.'
            : wheel.self ? 'Trả lời qua Meet rồi chờ cô nhé!' : 'Con nghe bạn trả lời nhé!'}</p>}
        </>}
      </section>
    </div>
    {teacher && <TeacherRoundActions><section className="teacher-action-bar wheel-actions" aria-label="Điều khiển vòng quay">
      <strong className="round-control-status" role="status">{mark ? 'Đã đánh giá lượt' : phase === 'READY'
        ? wheel.canSpin ? 'Sẵn sàng quay' : 'Đang chờ quay'
        : phase === 'SPINNING' ? 'Đang quay' : 'Chờ bé trả lời'}</strong>
      {phase === 'READY' && wheel.canSpin && spinAction}
      {phase === 'READY' && room.capacity > 1 && showRoster &&
        <button type="button" className="button secondary" onClick={showRoster}>Mở danh sách để chọn bé</button>}
      {phase === 'READY' && wheel.permission !== 'TEACHER' && wheel.pupil &&
        <button type="button" className={'button ' + (wheel.pupilSpinUnlocked ? 'secondary' : 'primary')} disabled={blocked}
          onClick={() => send(wheel.pupilSpinUnlocked ? 'LOCK_SPIN' : 'UNLOCK_SPIN', { playerId: wheel.pupil.id })}>
          <Icon name={wheel.pupilSpinUnlocked ? 'lock' : 'unlock'} /> {wheel.pupilSpinUnlocked ? 'Khóa quyền quay' : `Cho phép ${wheel.pupil.name} quay`}
        </button>}
      {phase === 'CHALLENGE' && (wheel.mode === 'FLASHCARD_REVIEW'
        ? <button type="button" className="button primary" disabled={blocked} onClick={() => send('ASSESS', { mark: 'COMPLETED' })}>Hoàn thành lượt</button>
        : <><button type="button" className="button primary" disabled={blocked} onClick={() => send('ASSESS', { mark: 'CORRECT' })}>Bé trả lời đúng</button>
          <button type="button" className="button secondary" disabled={blocked} onClick={() => send('ASSESS', { mark: 'INCORRECT' })}>Bé trả lời sai</button></>)}
      {wheel.pupil && (phase === 'READY' || phase === 'CHALLENGE') && <button type="button" className="button quiet" disabled={blocked}
        onClick={() => send('ASSESS', { mark: 'SKIPPED' })}>Bỏ qua lượt</button>}
      {mark && <button type="button" className="button primary" disabled={blocked} onClick={() => command('NEXT')}>
        {round.number === room.totalRounds ? 'Kết thúc trò chơi' : 'Lượt tiếp theo'}
      </button>}
      {!mark && pause}
    </section></TeacherRoundActions>}
  </section>
}

function Counts({ counts }) {
  return <>Đúng {counts.correct} · Sai {counts.incorrect} · Hoàn thành {counts.completed} · Bỏ qua {counts.skipped}</>
}

export function LuckyWheelSummary({ summary }) {
  return <section className="panel wheel-report" aria-label="Tổng kết vòng quay">
    <h2>Tổng kết vòng quay</h2>
    <p>{summary.totalTurns} lượt · <Counts counts={summary.counts} /></p>
    {summary.pupils.map(({ pupil, counts }) => <p key={pupil.id}><strong>{pupil.name}</strong> · <Counts counts={counts} /></p>)}
    {summary.words.length > 0 && <ul>{summary.words.map((word, index) => <li key={index}>
      <strong lang="en">{word.word}</strong>{word.meaning && ' · ' + word.meaning}
    </li>)}</ul>}
  </section>
}

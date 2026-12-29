import { base } from './base.js'
import { playTone } from './audio-effects.js'
import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { TeacherRoundActions } from './teacher-controls.jsx'
import { Icon, Star } from './art.jsx'
import { SpeakerButton } from './audio.jsx'
import { Picture, TeacherGameHeader, TeacherSpeakingCue } from './play.jsx'
import { completeSentence, fetchJson } from './room.js'
import { wordKey } from './lesson.js'
import './mystery-picture.css'

const modes = {
  SPOKEN: ['Nói đáp án', 'Bé nói qua Meet, cô xác nhận.', 'speaker'],
  CHOICE: ['Chọn từ đúng', 'Bé chọn một từ sau khi bấm chuông.', 'hand'],
  HYBRID: ['Nói đáp án + Gợi ý', 'Bé nói trước, cô có thể hiện phương án.', 'lightbulb'],
}

export function mysterySettings(value) {
  const auto = value?.auto !== false
  return { auto, gridSize: value?.gridSize ?? (auto ? 8 : 3), durationSeconds: value?.durationSeconds ?? 30,
    smartGrid: true, answerMode: value?.answerMode ?? (value ? 'SPOKEN' : 'HYBRID'),
    answerCount: value?.answerCount ?? 3 }
}

function distinctWords(cards) {
  return cards ? new Set(cards.map(card => wordKey(card.word ?? '')).filter(Boolean)).size : null
}

export function mysteryOptionsInvalid(value, cards) {
  const { answerMode, answerCount } = mysterySettings(value)
  const count = distinctWords(cards)
  return answerMode !== 'SPOKEN' && count != null && answerCount > count
}

export function MysteryOptions({ value, onChange, disabled, cards }) {
  const current = mysterySettings(value)
  const { auto, gridSize, durationSeconds, smartGrid, answerMode, answerCount } = current
  const update = change => onChange({ ...current, ...change })
  const answerGroup = useId()
  const words = distinctWords(cards)
  const ids = [...new Set(cards?.filter(card => card.picture?.kind === 'UPLOAD').map(card => card.picture.value))].sort().join(',')
  const [quality, setQuality] = useState(null)
  useEffect(() => {
    if (!ids) return
    const controller = new AbortController()
    fetchJson(base + '/api/lessons/images/mystery-quality', { ids: ids.split(',') }, controller.signal)
      .then(values => { if (!controller.signal.aborted) setQuality({ ids, values: Object.values(values) }) })
      .catch(() => { if (!controller.signal.aborted) setQuality({ ids, values: [] }) })
    return () => controller.abort()
  }, [ids])
  const checked = ids && quality?.ids === ids ? quality.values : null
  const low = checked?.filter(image => image.lowResolution).length
  const whitespace = checked?.filter(image => image.whitespace).length
  return <fieldset className="room-play-options mystery-options" disabled={disabled}>
    <legend>Đoán hình bí ẩn</legend>
    <fieldset className="mystery-answer-config">
      <legend>Hình thức trả lời</legend>
      <div className="mystery-mode-cards">
        {Object.entries(modes).map(([id, [title, help, icon]]) => <label key={id}>
          <input type="radio" name={answerGroup} aria-label={title} checked={answerMode === id} onChange={() => update({ answerMode: id })} />
          <Icon name={icon} /><strong>{title}</strong><small>{help}</small>
        </label>)}
      </div>
    </fieldset>
    {answerMode !== 'SPOKEN' && <label>Số phương án trả lời
      <select value={answerCount} onChange={event => update({ answerCount: Number(event.target.value) })}>
        {[2, 3, 4].map(count => <option key={count} value={count} disabled={words != null && words < count}>{count} phương án</option>)}
      </select>
    </label>}
    {mysteryOptionsInvalid(current, cards) && <p role="alert">Có {words} từ khác nhau. Cô chọn thêm từ, giảm số phương án hoặc chọn Nói đáp án.</p>}
    <label>Chế độ mở hình
      <select value={auto ? 'auto' : 'manual'} onChange={event => {
        const nextAuto = event.target.value === 'auto'
        update({ auto: nextAuto, gridSize: nextAuto ? 8 : 3 })
      }}><option value="auto">Tự động mở</option><option value="manual">Giáo viên điều khiển</option></select>
    </label>
    <div className="mystery-grid-options" role="group" aria-label="Số ô che">
      {[3, 6, 8, 10].map(size => <button key={size} type="button" className="button quiet" aria-pressed={gridSize === size}
        onClick={() => update({ gridSize: size })}><span aria-hidden="true" style={{ '--density-step': 100 / size + '%' }} />
        {size} × {size}</button>)}
    </div>
    {auto && <label>Thời gian mở toàn bộ ảnh
      <select value={durationSeconds} onChange={event => update({ durationSeconds: Number(event.target.value) })}>
        {[[20, 'Nhanh'], [30, 'Tiêu chuẩn'], [45, 'Chậm'], [60, 'Thư giãn']].map(([seconds, label]) =>
          <option key={seconds} value={seconds}>{seconds} giây · {label}</option>)}
      </select>
    </label>}
    <p className="mystery-config-summary">{modes[answerMode][0]} · {gridSize}×{gridSize}{smartGrid ? ' thích ứng' : ''}
      {auto ? ' · ' + durationSeconds + ' giây' : ' · Mở thủ công'}{answerMode !== 'SPOKEN' && ' · ' + answerCount + ' phương án'}</p>
    {ids && <p className="mystery-quality" role="status">
      {!checked ? 'Đang kiểm tra ảnh…' : !checked.length ? 'Chưa kiểm tra được ảnh. Cô vẫn có thể mở phòng.'
        : low || whitespace ? [low ? `${low} ảnh có độ phân giải thấp` : '', whitespace ? `${whitespace} ảnh có nhiều khoảng trắng` : ''].filter(Boolean).join(' · ')
          : `${checked.length} ảnh phù hợp về kích thước`}
    </p>}
  </fieldset>
}

function useRevealTime(clock, receivedAt, active) {
  const [now, setNow] = useState(() => performance.now())
  const [visibleSince, setVisibleSince] = useState(now)
  const running = clock?.phase === 'RUNNING'
  const elapsed = Math.min(clock?.durationMs ?? 0, (clock?.elapsedMs ?? 0) +
    (running ? Math.max(0, now - receivedAt) : 0))
  const ticking = running && active && elapsed < clock.durationMs
  useEffect(() => {
    if (!ticking) return
    let timer
    function sync() {
      clearInterval(timer)
      if (document.visibilityState !== 'visible') return
      const time = performance.now()
      setVisibleSince(time)
      setNow(time)
      timer = setInterval(() => setNow(performance.now()), 65)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', sync) }
  }, [ticking, receivedAt])
  return { elapsed, animationFloor: (clock?.elapsedMs ?? 0) + Math.max(0, visibleSince - receivedAt) }
}

export function MysteryRound({ round, total, imageRoot, motion, connected = true, blocked, command, titleRef, buzz, choose, pupils, pointing, readOnly, teacherSpeaking }) {
  const [rewardPupil, setRewardPupil] = useState('')
  const stopBell = useRef(null)
  useEffect(() => () => stopBell.current?.(), [])
  const { gridSize, board, opened, retry, correct, word, meaning, prompt, clock, receivedAt, response } = round.mystery
  const answerMode = response?.mode ?? 'SPOKEN'
  const rows = board?.rows ?? gridSize
  const columns = board?.columns ?? gridSize
  const region = board?.image
  const auto = Boolean(clock?.order.length)
  const revealIndex = useMemo(() => new Map(clock?.order.map((tile, index) => [tile, index + 1])), [clock?.order])
  const localReceipt = useMemo(() => receivedAt ?? performance.now(), [receivedAt, clock])
  const revealed = correct != null
  const { elapsed, animationFloor } = useRevealTime(clock, localReceipt, !readOnly && connected && !(buzz && blocked))
  const phase = auto && clock.phase === 'RUNNING' && elapsed >= clock.durationMs ? 'FULLY_REVEALED' : clock?.phase
  const ready = phase === 'READY'
  const buzzing = phase === 'BUZZED'
  const feedback = phase === 'FEEDBACK'
  const canBuzz = phase === 'RUNNING' || phase === 'FULLY_REVEALED' || phase === 'MANUAL'
  const openTiming = auto ? Math.floor(elapsed * clock.order.length / clock.durationMs) : 0
  const tiles = Array.from({ length: rows * columns }, (_, index) => index)
  const visible = new Set([...opened, ...(auto && !revealed ? clock.order.slice(0, openTiming) : [])])
  const closed = tiles.filter(tile => !visible.has(tile))
  const live = motion?.attemptId === round.attemptId ? motion : null
  const showNumbers = !auto && rows === 3 && columns === 3
  const allowOpen = phase === 'MANUAL' || phase === 'RUNNING' || phase === 'TEACHER_PAUSED' || !clock
  const ratio = region ? region.width / region.height : 4 / 3
  const frameStyle = { '--mystery-ratio': ratio, ...(region && {
    '--mystery-natural-width': `${region.width * 1.5}px`,
  }) }
  const crop = region && (region.width !== region.sourceWidth || region.height !== region.sourceHeight) ? {
    '--crop-width': `${100 * region.sourceWidth / region.width}%`,
    '--crop-height': `${100 * region.sourceHeight / region.height}%`,
    '--crop-x': `${-100 * region.x / region.width}%`,
    '--crop-y': `${-100 * region.y / region.height}%`,
  } : null
  const showPrompt = prompt?.trim().replace(/[.!?]+$/, '').trim().toLocaleLowerCase() !== word?.trim().toLocaleLowerCase()
  const selectedPupil = !buzzing && pupils?.some(pupil => pupil.id === rewardPupil) ? rewardPupil : undefined
  function send(action, fields) {
    command(action, { mysteryVersion: clock?.version, ...fields })
  }
  function randomTile() {
    send('MYSTERY_OPEN', { tile: closed[Math.floor(Math.random() * closed.length)] })
  }
  const answer = word && (revealed || command) && (command
    ? <div className="teacher-answer-bar">
      <span>Đáp án của cô</span>
      <strong lang="en" data-pointer-target={revealed ? 'answer-word' : undefined}>{word}</strong>
      {meaning && <span className="teacher-answer-meaning">{meaning}</span>}
      <SpeakerButton text={word} label="Nghe từ tiếng Anh" pointerId={revealed ? 'answer' : undefined} />
    </div>
    : <div className="mystery-answer" data-celebrate={live?.success || undefined}>
      {live?.success && <div className="mystery-sparks" aria-hidden="true">
        {[0, 1, 2, 3].map(i => <Star key={i} />)}
      </div>}
      <div><strong lang="en" data-pointer-target="answer-word">{word}</strong> <SpeakerButton text={word} label="Nghe từ tiếng Anh" pointerId="answer" /></div>
      {meaning && <p>{meaning}</p>}
      {prompt && showPrompt && <p lang="en">{completeSentence(prompt, word)}</p>}
    </div>)
  const phaseLabel = revealed ? 'Kết quả' : ready ? 'Sẵn sàng'
    : buzzing ? 'Đang trả lời' : feedback ? 'Chờ lượt tiếp theo'
    : phase === 'TEACHER_PAUSED' ? 'Tạm dừng' : phase === 'FULLY_REVEALED' ? 'Đã mở hết' : 'Đang mở hình'
  return <section className={'mystery-round' + (titleRef ? ' mystery-teacher-layout' : !command ? ' mystery-child-layout' : '')}
    data-pointer-board="board:mystery" aria-label="Đoán hình bí ẩn">
    <header className="mystery-round-header">
      {command ? <TeacherGameHeader title="Đoán hình bí ẩn" number={round.number} total={total} titleRef={titleRef} /> : <div className="mystery-heading">
        <h2>Đoán hình bí ẩn</h2>
        <span>Câu {round.number}/{total}</span>
      </div>}
      {(auto || command) && <div className="mystery-timer">
        {auto && <span role="timer" aria-label="Thời gian mở hình"><Icon name="wait" size={17} /> {Math.ceil((clock.durationMs - elapsed) / 1000)} giây</span>}
        <progress max={tiles.length} value={visible.size} aria-label="Tiến độ mở hình" />
        <small>{command ? phaseLabel : revealed || phase === 'FULLY_REVEALED' ? 'Đã mở hết' : ready ? 'Sẵn sàng'
          : buzzing || phase === 'TEACHER_PAUSED' ? 'Tạm dừng' : 'Đang mở hình'}</small>
      </div>}
    </header>
    {teacherSpeaking && <TeacherSpeakingCue />}
    {command && answer}
    <div className={'mystery-stage' + (command ? ' teacher-game-stage' : '')}>
    <div className="mystery-board" style={titleRef ? frameStyle : undefined} data-small-tiles={!showNumbers || undefined}>
      <div className="mystery-frame" data-pointer-target="mystery-board" style={frameStyle}>
      <div className="mystery-image" aria-hidden={!revealed} data-trimmed={Boolean(crop) || undefined} style={crop ?? undefined}>
        <Picture picture={round.cluePicture} imageRoot={imageRoot} label={revealed ? word : ''} preserveGeometry />
      </div>
      <div className="mystery-grid" style={{ '--mystery-rows': rows, '--mystery-columns': columns }}>
        {tiles.map(tile => {
          const uncovered = visible.has(tile)
          const deadline = auto ? revealIndex.get(tile) * clock.durationMs / clock.order.length : 0
          const animating = !readOnly && auto && !revealed && canBuzz && connected && !(buzz && blocked) &&
            deadline > animationFloor && elapsed >= deadline && elapsed - deadline < 230
          const delay = live?.tiles?.[tile] ?? (animating ? 0 : null)
          const contents = <span className="mystery-tile-face" aria-hidden="true">
            {showNumbers ? <><span>?</span><small>{tile + 1}</small></> : tile % 9 === 3 && <Star />}
          </span>
          return <div className="mystery-cell" key={tile}>
            {!uncovered && command && allowOpen ? <button type="button" className="mystery-tile" aria-label={`Mở ô ${tile + 1}`}
              disabled={blocked} onClick={() => { if (!pointing) send('MYSTERY_OPEN', { tile }) }}>{contents}</button>
              : (!uncovered || delay != null) && <span className="mystery-tile" data-opening={uncovered || undefined}
                aria-hidden="true" style={delay == null ? undefined : { '--tile-delay': delay + 'ms' }}>
                {contents}{uncovered && (!auto || tile % 13 === 0) && <Star />}
              </span>}
          </div>
        })}
      </div>
      </div>
    </div>
    {!command && <p className="mystery-feedback" role="status" data-sidekick-duplicate={Boolean(revealed || feedback && clock?.self || retry || ready) || undefined}>
      {!connected ? 'Đang nối lại…' : correct ? 'Great job!' : revealed ? 'Cùng xem đáp án nhé!' :
        buzzing ? clock.self ? "It's your turn!" : clock.speaker ? `${clock.speaker} đang trả lời` : 'Đang chờ lượt trả lời' :
        feedback ? 'Nice try!' : retry ? 'One more clue!' : ready ? 'Get ready!' : phase === 'TEACHER_PAUSED' ? 'Cô tạm dừng' :
        'Nhìn hình và đoán qua Meet nhé!'}
    </p>}
    {!command && live?.started && !buzzing && !revealed && <span className="mystery-go" aria-hidden="true">Let's go!</span>}
    {!revealed && (buzz || readOnly) && <button type="button" className="mystery-buzzer" aria-label="I KNOW!" aria-busy={blocked || undefined}
      disabled={!buzz || !canBuzz || blocked || !connected} onClick={() => {
        stopBell.current?.()
        stopBell.current = playTone(880, .2, .075)
        buzz(clock.version)
      }}>
      <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4c-8 0-14 6-14 15v7l-5 7c-2 3 0 6 4 6h30c4 0 6-3 4-6l-5-7v-7c0-9-6-15-14-15Z"
        fill="#ffda61" stroke="#8c4c15" strokeWidth="2" /><path d="M16 18c0-4 2-7 5-8" stroke="#fff4b9" strokeWidth="4" strokeLinecap="round" />
        <path d="M19 41a5 5 0 0 0 10 0" fill="#c8601d" /></svg>
      <span lang="en">{blocked && canBuzz ? '…' : 'I KNOW!'}</span>
    </button>}
    {!command && response?.options?.length > 0 && <div className="mystery-word-options" data-pointer-block="" data-count={response.options.length}
      role="group" aria-label="Phương án trả lời">
      {response.options.map(option => {
        const selected = response.selected?.id === option.id
        return <button key={option.id} type="button" className="button secondary" lang="en"
          disabled={blocked || !connected || !buzzing || !choose || response.pending}
          data-result={selected ? (response.selectionCorrect ? 'correct' : 'wrong') : undefined}
          aria-pressed={selected} aria-description={selected && response.selectionCorrect != null ? (response.selectionCorrect ? 'Đúng rồi' : 'Chưa đúng') : undefined}
          onClick={() => choose(option.id, clock.version)}>
          <span>{option.word}</span><span className="mystery-option-result" aria-hidden="true">
            {selected && <Icon name={response.selectionCorrect ? 'check' : 'close'} size={16} />}
          </span>
        </button>
      })}
    </div>}
    {!command && response?.pending && <p role="status">Bé đã chọn. Mình chờ cô công bố đáp án nhé!</p>}
    {!command && answer}
    </div>
    {command && <TeacherRoundActions><section className="teacher-action-bar" aria-label="Điều khiển câu hiện tại" aria-busy={blocked || undefined}>
      <div className="mystery-action-status">
        {buzzing && clock?.speaker && <p className="mystery-active-speaker" role="status"><strong>{clock.speaker}</strong> {response?.pending ? 'đã chọn' : 'đang trả lời'}</p>}
        {!revealed && !buzzing && <small>{modes[answerMode][0]}</small>}
        {pupils?.length > 1 && !revealed && !buzzing && !ready && !feedback && answerMode !== 'CHOICE' &&
          <label className="mystery-reward-pupil">Bé trả lời
            <select value={rewardPupil} onChange={event => setRewardPupil(event.target.value)} disabled={blocked}>
              <option value="">Chọn bé để tính sao</option>
              {pupils.map(pupil => <option key={pupil.id} value={pupil.id}>{pupil.name}</option>)}
            </select>
          </label>}
        {revealed && <strong>{correct ? 'Bé đoán đúng' : 'Đã công bố đáp án'}</strong>}
        {response?.selected && <p className="mystery-choice-result" role="status">{response.selected.word} · {response.selectionCorrect ? 'Đúng' : 'Chưa đúng'}</p>}
        {revealed && response?.method && response.method !== 'REVEALED' && <small>{{ SPOKEN: 'Đúng bằng lời nói', CHOICE: 'Đúng khi chọn từ', HINT: 'Đúng sau khi xem gợi ý', REVEALED: null }[response.method]}</small>}
      </div>
      <div className="mystery-actions">
        <div className="mystery-actions-main">
          {revealed ? <button type="button" className="button primary" disabled={blocked} onClick={() => send('NEXT')}>
            {round.number === total ? 'Hoàn thành bài' : 'Câu tiếp theo'} <Icon name="arrow" />
          </button> : <>
            {ready && <button type="button" className="button primary" disabled={blocked} onClick={() => send('MYSTERY_START')}><Icon name="arrow" size={18} /> Bắt đầu câu hỏi</button>}
            {!ready && !feedback && !response?.pending && answerMode !== 'CHOICE' && <button type="button" className="button primary" data-verdict={buzzing ? "correct" : undefined} disabled={blocked} onClick={() => send('MYSTERY_CORRECT', { playerId: selectedPupil })}>
              <Icon name="check" /> Bé đoán đúng
            </button>}
            {phase === 'RUNNING' && <button type="button" className="button secondary" disabled={blocked}
              onClick={() => send('MYSTERY_PAUSE')}><Icon name="wait" size={18} /> Tạm dừng mở hình</button>}
            {phase === 'TEACHER_PAUSED' && <button type="button" className="button secondary" disabled={blocked}
              data-quick-active="true" onClick={() => send('MYSTERY_RESUME')}><Icon name="arrow" size={18} /> Tiếp tục mở hình</button>}
            {allowOpen && <button type="button" className="button secondary" disabled={blocked || !closed.length} onClick={randomTile}>
              {auto ? 'Mở thêm ô' : 'Mở ô ngẫu nhiên'}
            </button>}
            {(!ready && !feedback && !response?.pending && answerMode !== 'CHOICE' && (!auto || buzzing)) && <button type="button" className="button secondary" data-verdict={buzzing ? "wrong" : undefined} disabled={blocked || retry}
              onClick={() => send('MYSTERY_RETRY', { openedCount: opened.length, playerId: selectedPupil })}><Icon name={buzzing ? 'close' : 'retry'} size={18} /> {buzzing ? 'Sai · Thử lại' : 'Thử lại'}</button>}
            {buzzing && answerMode === 'HYBRID' && <button type="button" className="button secondary"
              disabled={blocked || response?.hint} onClick={() => send('MYSTERY_HINT')}><Icon name="lightbulb" /> Hiện phương án</button>}
          </>}
        </div>
        {!revealed && !ready && <div className="mystery-actions-secondary">
          {buzzing && !response?.pending && <button type="button" className="button quiet" disabled={blocked}
            onClick={() => send('MYSTERY_DISMISS')}>Bỏ lượt trả lời</button>}
          <button type="button" className="button quiet" disabled={blocked} onClick={() => send('REVEAL')}>
            <Icon name="eye" size={18} /> Công bố đáp án
          </button>
        </div>}
      </div>
    </section></TeacherRoundActions>}
  </section>
}

export function MysteryPreview({ preview }) {
  const [opened, setOpened] = useState([])
  const [retry, setRetry] = useState(false)
  const [correct, setCorrect] = useState(null)
  function command(action, fields) {
    if (action === 'NEXT') { setOpened([]); setRetry(false); setCorrect(null) }
    if (action === 'MYSTERY_OPEN') { setOpened(before => [...before, fields.tile]); setRetry(false) }
    if (action === 'MYSTERY_RETRY') setRetry(true)
    if (action === 'REVEAL' || action === 'MYSTERY_CORRECT') {
      setCorrect(action === 'MYSTERY_CORRECT')
      setOpened(Array.from({ length: preview.mysteryBoard.rows * preview.mysteryBoard.columns }, (_, index) => index))
    }
  }
  return <MysteryRound total={preview.totalRounds} imageRoot={base + '/api/lessons/images/'} command={command}
    round={{ ...preview.round, mystery: { gridSize: preview.mysteryBoard.columns, board: preview.mysteryBoard, opened, retry, correct, word: preview.answerWord,
      meaning: preview.answerMeaning, prompt: preview.answerPrompt } }} />
}

import { base } from './base.js'
import React, { memo, useRef, useState } from 'react'
import { Animal, Icon, Star, Stars } from './art.jsx'
import { SpeakerButton } from './audio.jsx'
import { Picture, TeacherSpeakingCue } from './play.jsx'
import { useRoundTiming } from './useRoundTiming.js'
import './missing-letters.css'

export function LetterOptions({ value, onChange, max, disabled }) {
  const difficulty = value?.difficulty ?? 'EASY'
  const questionCount = value?.questionCount ?? ''
  const limit = Math.max(max ?? 30, questionCount)
  function edit(fields) { onChange({ ...value, ...fields }) }
  return <fieldset className="letter-settings" disabled={disabled}>
    <legend>Điền chữ còn thiếu</legend>
    <label>Mức độ
      <select value={difficulty} onChange={event => edit({ difficulty: event.target.value })}>
        <option value="EASY">Dễ · 1 ô, 3 chữ</option>
        <option value="NORMAL">Vừa · 1–2 ô, 4–6 chữ</option>
        <option value="HARD">Khó · thêm ô và chữ gây nhiễu</option>
      </select>
    </label>
    <label>Số câu hỏi
      <select value={questionCount} onChange={event => edit({ questionCount: Number(event.target.value) || null })}>
        <option value="">Tất cả thẻ</option>
        {Array.from({ length: limit }, (_, index) => index + 1).map(count => <option key={count} value={count} disabled={count > (max ?? 30)}>
          {count} câu
        </option>)}
      </select>
    </label>
    {difficulty === 'HARD' && <label className="letter-picture-setting">
      <input type="checkbox" checked={value?.showPicture !== false}
        onChange={event => edit({ showPicture: event.target.checked })} /> Hiện hình hỗ trợ
    </label>}
  </fieldset>
}

const LetterPicture = memo(function LetterPicture({ kind, value, imageRoot }) {
  return <div className="letter-picture" data-pointer-target="clue-picture" data-pointer-art=""><Picture picture={{ kind, value }} imageRoot={imageRoot} /></div>
})

const LetterMascot = memo(function LetterMascot({ avatar }) {
  return <Animal animal={avatar} className="letter-mascot" />
})

const LetterSlot = memo(function LetterSlot({ cell, index, number, value, grade, graded, active, blocked, fly, select }) {
  const label = `Ô ${number}: ${value ?? 'chưa điền'}`
  const content = <span key={fly ? value : 'still'} className={fly ? 'letter-fly' : undefined}>{value ?? '·'}</span>
  if (select) return <button type="button" data-pointer-target={'letter:' + index} className="letter-cell letter-blank" data-active={active}
    data-filled={!!value || undefined} aria-label={label} aria-pressed={active} aria-disabled={blocked}
    onClick={() => { if (!blocked) select(index) }}>{content}</button>
  if (number == null) return <span data-pointer-target={cell === ' ' ? undefined : 'letter:' + index} className={cell === ' ' ? 'letter-gap' : 'letter-cell'}>{cell}</span>
  const outcome = !graded ? undefined : grade == null ? 'empty' : grade ? 'right' : 'wrong'
  return <span className="letter-cell" data-pointer-target={'letter:' + index} data-slot data-grade={outcome} aria-label={label + (grade == null ? '' : grade ? ', đúng' : ', chưa đúng')}>
    {content}{grade != null && <Icon name={grade ? 'check' : 'close'} size={15} />}
  </span>
})

export function LetterWord({ letters, move, active, blocked, select }) {
  const optimistic = move?.step === letters.step
  return <div className="letter-word" lang="en">
    {letters.cells.map((cell, index) => {
      const blank = letters.blanks.indexOf(index)
      const moving = select && index === move?.position && move.step + 1 >= letters.step
      return <LetterSlot key={index} cell={cell} index={index} number={blank >= 0 ? blank + 1 : undefined}
        select={blank >= 0 ? select : undefined} active={active === index} blocked={blocked}
        value={moving && optimistic ? move.letter : letters.filled[index]} grade={letters.grades?.[index]}
        graded={letters.grades != null}
        fly={!!moving && (optimistic || letters.filled[index] === move.letter)} />
    })}
  </div>
}

export function LetterResult({ letters, child = false }) {
  return <div className="letter-result" data-correct={letters.correct}>
    <strong><Icon name={letters.correct ? 'check' : child ? 'heart' : 'close'} size={18} />{' '}
      {child ? <span lang="en">{letters.correct ? 'Great job!' : 'Nice try!'}</span>
        : letters.correct ? 'Đúng rồi!' : 'Chưa đúng, mình cùng xem nhé!'}</strong>
    <p>Đáp án đúng: <strong lang="en" data-pointer-target="answer-word">{letters.answer}</strong></p>
  </div>
}

const LetterTiles = memo(function LetterTiles({ options, hints, blocked }) {
  const highlighted = hints.split(',')
  return options.map(letter => <button key={letter} className="animal-button letter-tile" type="button" data-letter={letter}
    data-pointer-target={'letter-option:' + letter} aria-disabled={blocked} aria-description={highlighted.includes(letter) ? 'Một chữ được cô gợi ý' : undefined}
    data-hint={highlighted.includes(letter) || undefined}>{letter}{highlighted.includes(letter) && <span className="student-letter-hint" aria-hidden="true"><Icon name="lightbulb" size={14} /></span>}</button>)
})

export function MissingLettersBoard({ view, connected = true, pending, choose, readOnly, liveTiming, liveReveal }) {
  const { room, round, avatar } = view
  const { letters } = round
  const imageRoot = room.code ? base + '/api/rooms/' + room.code + '/images/' : base + '/api/lessons/images/'
  const [selected, setSelected] = useState(null)
  const [move, setMove] = useState(null)
  const sending = useRef(false)
  const [timing] = useState(room.timing)
  const [options] = useState(letters.options)
  const phase = useRoundTiming(timing, readOnly && !liveTiming)
  const revealed = room.state === 'ROUND_REVEALED'
  const revealMotion = revealed && !readOnly && liveReveal?.visible && liveReveal.attemptId === round.attemptId
    ? (letters.correct ? 'right' : 'wrong') : undefined
  const active = selected ?? letters.blanks.find(position => !letters.filled[position]) ?? letters.blanks[0]
  const blocked = readOnly || !connected || pending || room.teacherSpeaking || phase !== 'choosing'
  const help = letters.hints?.[active]
  const message = revealed ? 'Cùng đọc từ với cô nhé!' : !connected ? 'Mình chờ kết nối lại nhé!' : room.teacherSpeaking ? 'Cô đang nói, con nghe nhé!' : phase !== 'choosing' ? 'Nghe cô đọc từ nhé!'
    : letters.complete ? 'Con có thể đổi chữ khi chờ cô.' : help ? 'Thử chữ có hình bóng đèn nhé!' : 'Chạm chữ để điền!'

  async function place(event) {
    const letter = event.target.closest('[data-letter]')?.dataset.letter
    if (!letter || blocked || sending.current || active == null || letters.filled[active] === letter) return
    const placement = { step: letters.step, position: active, letter }
    sending.current = true
    setMove(placement)
    try {
      const result = await choose(letter, active, letters.step)
      if (!result?.view) setMove(null)
      else if (!letters.filled[active]) {
        setSelected(current => current == null || current === active
          ? letters.blanks.find(position => position !== active && !letters.filled[position]) ?? active : current)
      }
    } finally {
      sending.current = false
    }
  }

  return <section className="child-page play-board letter-board" data-reveal-motion={revealMotion} aria-label="Điền chữ còn thiếu">
    <div className="round-progress"><span>Câu {round.number}/{room.totalRounds}</span>
      {!view.rewards && <Stars count={room.stars} total={room.totalRounds} />}</div>
    {room.teacherSpeaking && <TeacherSpeakingCue />}
    {(round.cluePicture || room.lettersSettings?.showPicture) &&
      <LetterPicture kind={round.cluePicture?.kind} value={round.cluePicture?.value} imageRoot={imageRoot} />}
    <LetterWord letters={letters} move={move} active={active} blocked={blocked} select={revealed ? undefined : setSelected} />
    {!revealed && <div className="letter-bank" data-preparing={phase !== 'choosing' || undefined}
      role="group" aria-label="Chữ cái lựa chọn" lang="en" onClick={place}>
      <LetterTiles options={options} hints={help?.join(',') ?? ''} blocked={blocked} />
    </div>}
    {revealed && <LetterResult letters={letters} child />}
    <div className="letter-feedback">
      {avatar && <span className="letter-mascot-wrap">
        <LetterMascot avatar={avatar} />
        {revealMotion === 'right' && <span className="letter-sparks" aria-hidden="true">
          <Star /><Star /><Star /><Star /><Star />
        </span>}
      </span>}
      <p className="round-instruction" role="status">{message}</p>
      {revealed && <SpeakerButton text={view.answerWord} label="Nghe từ đúng" pointerId="answer" />}
    </div>
  </section>
}

export function MissingLettersPreview({ view }) {
  const [letters, setLetters] = useState(view.round.letters)
  const [revealed, setRevealed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  function choose(letter, position) {
    const filled = { ...letters.filled, [position]: letter }
    setLetters({ ...letters, filled, step: letters.step + 1,
      complete: Object.keys(filled).length === letters.blanks.length })
    return { view: true }
  }
  function reveal() {
    const answer = view.answerWord.toUpperCase()
    const grades = Object.fromEntries(Object.entries(letters.filled).map(([position, value]) => [position, answer[position] === value]))
    setLetters({ ...letters, grades, answer, correct: letters.complete && Object.values(grades).every(Boolean) })
    setRevealed(true)
  }
  return <>
    <MissingLettersBoard key={attempt} view={{ ...view, avatar: 'rabbit',
      room: { ...view.room, state: revealed ? 'ROUND_REVEALED' : 'ROUND_OPEN' }, round: { ...view.round, letters } }} choose={choose}
      liveReveal={revealed ? { attemptId: view.round.attemptId, visible: true } : null} />
    {revealed ? <button type="button" className="button secondary" onClick={() => {
      setRevealed(false)
      setLetters(view.round.letters)
      setAttempt(value => value + 1)
    }}>Thử lại</button> : <button type="button" className="button secondary" onClick={reveal}>Hiện đáp án</button>}
  </>
}

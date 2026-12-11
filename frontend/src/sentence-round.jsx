import React, { useEffect, useState } from 'react'
import { SpeakerButton } from './audio.jsx'
import { TeacherSpeakingCue } from './play.jsx'
import { fetchJson } from './room.js'
import { useRoundTiming } from './useRoundTiming.js'
import './sentence-round.css'

export function sentenceKind(round) {
  const first = round?.options?.[0] ?? ''
  return first.startsWith('token-') ? 'ORDER' : first.startsWith('fill-') ? 'FILL' : null
}

export function useSentenceModes(path, body) {
  const key = path && body ? JSON.stringify([path, body]) : null
  const [result, setResult] = useState(null)
  useEffect(() => {
    if (!key) return
    const [url, request] = JSON.parse(key)
    const controller = new AbortController()
    fetchJson(url, request, controller.signal, undefined, { readOnly: true })
      .then(data => { if (!controller.signal.aborted) setResult({ key, data }) })
      .catch(error => { if (!controller.signal.aborted) setResult({ key, error }) })
    return () => controller.abort()
  }, [key])
  return result?.key === key ? result : null
}

export function sentenceCount(data, kind) {
  const questions = data?.[kind.toLowerCase()]
  return Array.isArray(questions) ? questions.length : questions
}

export function SentenceModeField({ kind, onChange, data, disabled }) {
  const labels = { FILL: 'Đọc nghĩa, điền từ vào câu', ORDER: 'Sắp xếp từ thành câu' }
  return <label className="teacher-name-field">Chế độ chơi
    <select value={kind} disabled={disabled} onChange={event => onChange(event.target.value)}>
      {Object.entries(labels).map(([value, label]) => {
        const count = sentenceCount(data, value)
        return <option value={value} key={value} disabled={count === 0}>
          {label}{count == null ? '' : ' (' + count + ' câu)'}
        </option>
      })}
    </select>
  </label>
}

export function useSentenceQuestions(data, kind, scope) {
  const [choices, setChoices] = useState({})
  const items = Array.isArray(data?.[kind.toLowerCase()]) ? data[kind.toLowerCase()] : []
  const key = JSON.stringify([scope, kind])
  const defaults = kind === 'ORDER' ? data?.defaultOrder : data?.defaultFill
  const include = (choices[key] ?? defaults ?? []).filter(id => items.some(item => item.id === id))
  return { items, include, setIncluded: (id, checked) => setChoices(previous => ({
    ...previous, [key]: checked ? [...include, id] : include.filter(value => value !== id),
  })) }
}

export function SentenceQuestionPicker({ questions, disabled, maximum, onChange }) {
  const { items, include, setIncluded } = questions
  return <details className="sentence-setup">
    <summary>Xem và chọn câu ({include.length}/{items.length})</summary>
    {items.map(item => {
      const checked = include.includes(item.id)
      return <label key={item.id} className="sentence-setup-row">
        <input type="checkbox" checked={checked} disabled={disabled || !checked && include.length >= maximum}
          onChange={event => { setIncluded(item.id, event.target.checked); onChange?.() }} />
        <span><strong lang="en">{item.sentence}</strong>{item.meaning && <small>{item.meaning}</small>}
          <small>{item.automatic ? 'Tạo tự động' : 'Mẫu câu giáo trình'}</small></span>
      </label>
    })}
  </details>
}

export function SentencePreview({ preview }) {
  const { round } = preview
  const [first, ...rest] = round.options
  const sample = sentenceKind(round) ? { ...round, options: [...rest, first] } : round
  return <SentenceRound view={{ round: sample, room: { state: 'ROUND_OPEN' } }} readOnly />
}

const tokensOf = value => value?.split('.') ?? []

function sentenceWords(text = '', offset = 0) {
  return Array.from(text.matchAll(/\s+|\S+/g), match => {
    const key = offset + match.index
    return /^\s/.test(match[0]) ? match[0] : <span key={key} data-pointer-target={'sentence-text:' + key}>{match[0]}</span>
  })
}

export function SentenceRound({ view, choose, readOnly = false, pending, connected, onOrderProgress }) {
  const { room, round, selection, answer, answerPrompt, answerMeaning } = view
  const ordered = sentenceKind(round) === 'ORDER'
  const [draft, setDraft] = useState(null)
  const phase = useRoundTiming(room.timing, readOnly)
  const revealed = room.state === 'ROUND_REVEALED'
  const submitted = tokensOf(selection)
  const tokens = revealed || readOnly ? submitted : draft ?? submitted
  const solution = revealed && ordered ? tokensOf(answer) : []
  const wrongFill = !ordered && revealed && selection && answer && selection !== answer
  const blankValue = revealed && !wrongFill ? answer : selection
  const [frame, meaning] = ordered ? ['', round.clue] : (round.clue ?? '').split('\n')
  const [left, right] = frame.split('___')
  const locked = readOnly || revealed || pending || !connected || room.teacherSpeaking || phase !== 'choosing'
  const sameSentence = tokens.join('.') === submitted.join('.')
  const full = tokens.length === round.options.length
  const progress = selection && sameSentence ? 'submitted' : full ? 'ready' : 'building'
  useEffect(() => {
    if (ordered && !readOnly) onOrderProgress?.({ attempt: round.attemptId, progress })
  }, [ordered, readOnly, onOrderProgress, round.attemptId, progress])
  return <section className="sentence-round" data-pointer-board="board:sentence" data-read-only={readOnly || undefined}
    data-sentence-mode={ordered ? 'order' : 'fill'} aria-label="Điền câu">
    <header className="sentence-heading">
      <h2 lang="en">{ordered ? "Let's make a sentence!" : 'Complete the sentence!'}</h2>
      {ordered && <p>Con hãy chạm vào các từ theo đúng thứ tự nhé!</p>}
      {meaning && <p className="sentence-meaning" data-pointer-target="sentence-meaning">{meaning}</p>}
    </header>
    {room.teacherSpeaking && <TeacherSpeakingCue />}
    {ordered ? <section className="sentence-build" aria-label="Câu của con">
      <div className="sentence-zone-heading"><h3>Câu của con</h3><span>{tokens.length}/{round.options.length} từ</span></div>
      <div className="sentence-slots" data-pointer-target="sentence-slots" lang="en">
        {round.options.map((_, index) => {
          const word = round.labels[tokens[index]]
          const expected = round.labels[solution[index]]
          const tone = revealed && word && expected ? word.toLowerCase() === expected.toLowerCase() ? 'right' : 'wrong' : undefined
          return <button type="button" className="sentence-slot" key={index} data-filled={Boolean(word)} data-pointer-target={'sentence-slot:' + index}
            data-tone={tone} disabled={locked || !word}
            aria-label={word && !locked ? 'Trả lại từ ' + word : 'Ô ' + (index + 1) + (word ? ': ' + word : '')}
            aria-description={tone === 'right' ? 'Đúng vị trí' : tone === 'wrong' ? 'Chưa đúng vị trí' : undefined}
            onClick={() => setDraft(tokens.filter((_, position) => position !== index))}>
            {word ? <span data-pointer-target={'sentence-word:' + tokens[index]}>{word}</span> : index + 1}
            {tone && <span className="student-slot-mark" aria-hidden="true">{tone === 'right' ? '✓' : '×'}</span>}
          </button>
        })}
      </div>
    </section> : <p className="sentence-frame" lang="en" data-pointer-target="clue-text">
      {sentenceWords(left)}<strong className="sentence-blank" data-filled={Boolean(blankValue)} data-pointer-target="sentence-blank"
        data-tone={revealed && answer ? wrongFill ? 'wrong' : 'right' : undefined}>
        {round.labels[blankValue] ?? '____'}
      </strong>{sentenceWords(right, left.length + 3)}
    </p>}
    <section className="sentence-bank" aria-label="Các phương án">
      <h3>{ordered ? 'Chạm vào từ bên dưới' : 'Chọn từ còn thiếu'}</h3>
      <div className="sentence-options" data-pointer-board="board:options" lang="en">
        {round.options.map((id, index) => {
          const selected = ordered ? tokens.includes(id) : selection === id
          const correct = !ordered && revealed && id === answer
          const wrong = !ordered && revealed && selected && !correct
          return <span key={id} data-pointer-target={'option:' + id} data-color={index % 4}>
            <button type="button" className="button secondary sentence-tile" aria-pressed={selected}
              data-tone={correct ? 'right' : wrong ? 'wrong' : undefined}
              aria-description={correct ? 'Đáp án đúng' : wrong ? 'Con chọn chưa đúng' : undefined}
              disabled={locked || ordered && selected} onClick={() => ordered ? setDraft([...tokens, id]) : choose(id)}>
              <span>{round.labels[id]}</span>
              {(correct || wrong) && <span className="sentence-tile-mark" aria-hidden="true">{correct ? '✓' : '×'}</span>}
            </button>
          </span>
        })}
      </div>
    </section>
    {ordered && !revealed && !readOnly && <div className="sentence-actions">
      <button type="button" className="button secondary" disabled={locked || !tokens.length} onClick={() => setDraft([])}>Xếp lại</button>
      <button type="button" className="button primary" disabled={locked || !full || sameSentence}
        onClick={async () => { if ((await choose(tokens.join('.')))?.view) setDraft(null) }}>Con xếp xong rồi!</button>
    </div>}
    {!revealed && (ordered || selection) && <p role="status" className="sentence-status">{
      selection ? (ordered ? (sameSentence ? 'Đã gửi câu. Cùng chờ cô kiểm tra câu nào!' : 'Câu đã gửi vẫn được giữ. Con có thể gửi câu mới.') : 'Đã chọn. Con có thể đổi trước khi cô công bố.') : ''
    }</p>}
    {revealed && <section className="answer-card sentence-answer" aria-label="Thẻ đáp án" data-pointer-target="answer-word">
      <div className="answer-card-copy"><strong className="answer-word" lang="en">{answerPrompt}</strong>
        {answerMeaning && answerMeaning !== meaning && <p data-pointer-target="answer-meaning">{answerMeaning}</p>}</div>
      <SpeakerButton text={answerPrompt} label="Nghe câu hoàn chỉnh" pointerId="answer" disabled={readOnly && !room.code} />
    </section>}
  </section>
}

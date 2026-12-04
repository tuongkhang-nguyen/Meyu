import React, { useEffect } from 'react'
import { SentenceRound } from './sentence-round.jsx'
import { SpeakerButton } from './audio.jsx'
import { LuckyWheelRound } from './lucky-wheel.jsx'
import { MissingLettersBoard } from './missing-letters.jsx'
import { MysteryRound } from './mystery-picture.jsx'
import { Picture, RoundGame } from './play.jsx'
import { PlaygroundScene } from './playground.jsx'
import { buildScene } from './playground-scene.js'
import { RelayChild, RelayTeacherControls, RelayTeacherRound } from './relay.jsx'

const cards = [
  ['apple', 'Quả táo', '🍎'], ['banana', 'Quả chuối', '🍌'], ['book', 'Quyển sách', '📘'],
  ['pencil', 'Bút chì', '✏️'], ['bag', 'Cái cặp', '🎒'], ['ball', 'Quả bóng', '⚽'],
  ['cat', 'Con mèo', '🐱'], ['dog', 'Con chó', '🐶'], ['car', 'Ô tô', '🚗'],
  ['fish', 'Con cá', '🐟'], ['rabbit', 'Con thỏ', 'a1'], ['pig', 'Con heo', 'a4'],
].map(([word, meaning, value]) => ({ word, meaning, picture: { kind: /^a\d$/.test(value) ? 'ANIMAL' : 'EMOJI', value } }))
export const demoTotal = 3
const choiceTiming = { serverTime: 0, choicesOpenAt: 0 }
const roomFor = (mode, revealed) => ({ mode, totalRounds: demoTotal, stars: 0, timing: choiceTiming, state: revealed ? 'ROUND_REVEALED' : 'ROUND_OPEN' })
const graded = correct => correct ? 'CORRECT' : 'INCORRECT'
const roundFor = index => ({ number: index + 1, roundId: 'demo-' + index, attemptId: 'demo-' + index })

function Button({ onClick, children, disabled, primary = false }) {
  return <button type="button" className={'button ' + (primary ? 'primary' : 'secondary')} disabled={disabled} onClick={onClick}>{children}</button>
}

function Next({ advance, index }) {
  return <Button primary onClick={advance}>{index + 1 === demoTotal ? 'Hoàn thành chơi thử' : 'Lượt tiếp theo'}</Button>
}

function TeacherPrompt({ prompt, children }) {
  return <div className="game-demo-grid">
    <div className="game-demo-actions"><strong lang="en">{prompt}</strong><SpeakerButton text={prompt} label="Nghe từ mẫu" /></div>
    {children}
  </div>
}

const familyWords = ['mum', 'dad', 'grandma']
const familyMeanings = ['mẹ', 'bố', 'bà']

export function SentenceDemo({ index, teacher, state, update, options, advance }) {
  const ordered = options.kind === 'ORDER'
  const word = familyWords[index]
  const meaning = 'Đây là ' + familyMeanings[index] + ' của con.'
  const sentence = 'This is my ' + word + '.'
  const words = ordered ? ['This', 'is', 'my', word] : familyWords
  const ids = words.map((_, i) => (ordered ? 'token-' : 'fill-') + i)
  const round = { ...roundFor(index), labels: Object.fromEntries(ids.map((id, i) => [id, words[i]])),
    options: ordered ? [ids[2], ids[3], ids[0], ids[1]] : ids, clue: ordered ? meaning : 'This is my ___.\n' + meaning }
  const answer = ordered ? ids.join('.') : ids[index]
  const correct = state.selection === answer
  if (teacher) return <TeacherPrompt prompt={sentence}>
    <p role="status">{state.selection ? 'Bé đã chọn ' + state.selection.split('.').map(id => round.labels[id]).join(' ') + '.' : 'Chờ bé trả lời.'}</p>
    {state.revealed ? <Next {...{ advance, index }} /> : <Button primary disabled={!state.selection}
      onClick={() => update({ revealed: true, rewardOutcome: graded(correct) })}>Công bố đáp án</Button>}
  </TeacherPrompt>
  return <SentenceRound key={index} connected choose={selection => { update({ selection }); return { view: true } }}
    view={{ room: roomFor('SENTENCE_FRAME', state.revealed), round, selection: state.selection,
      ...(state.revealed && { answer, answerPrompt: sentence, answerMeaning: meaning, correct }),
    }} />
}

export function ChoiceDemo({ mode, index, teacher, state, update, options, advance }) {
  const group = cards.slice(index * 3, index * 3 + 3)
  const target = group[index]
  const listening = mode === 'LISTEN_PICTURE'
  const list = listening && options.count === '2' ? group.filter((card, position) => position === index || position === (index + 1) % group.length) : group
  const words = list.map(card => card.word)
  const binary = mode === 'TRUE_FALSE'
  const spoken = mode === 'SAY_IT'
  const displayed = binary && index === 1 ? list[0].word : target.word
  const answer = binary ? String(displayed === target.word) : target.word
  const cluePicture = ['PICTURE_WORD', 'TRUE_FALSE', 'SAY_IT'].includes(mode) ? target.picture : null
  const prompt = listening ? `Touch the ${target.word}!` : target.word
  const round = { ...roundFor(index), options: spoken ? [] : binary ? ['true', 'false'] : words,
    labels: Object.fromEntries(words.map(word => [word, word])), cluePicture,
    pictures: listening ? Object.fromEntries(list.map(card => [card.word, card.picture])) : null,
    clue: mode === 'MEANING_WORD' ? target.meaning : cluePicture ? displayed : null,
  }
  if (teacher) return <TeacherPrompt prompt={prompt}>
    {cluePicture && <span className="game-demo-picture"><Picture picture={cluePicture} /></span>}
    <p>Đáp án <strong lang={binary ? 'vi' : 'en'}>{binary ? answer === 'true' ? 'Đúng' : 'Sai' : answer}</strong></p>
    <p role="status">{spoken ? state.selection ? 'Bé đã báo nói xong.' : 'Chờ bé luyện nói.'
      : state.selection ? `Bé đã chọn ${({ true: 'Đúng', false: 'Sai' })[state.selection] ?? state.selection}.` : 'Chờ bé chọn đáp án.'}</p>
    {state.revealed ? <Next {...{ advance, index }} /> : <div className="game-demo-actions">
      {spoken && <>
        <Button onClick={() => update({ invited: !state.invited })}>{state.invited ? 'Xong lượt' : 'Mời bé nói'}</Button>
        <Button onClick={() => update({ correct: true })}>Đã nói được</Button>
        <Button onClick={() => update({ correct: false })}>Thử thêm</Button>
      </>}
      {spoken && state.correct != null && <span role="status">{state.correct ? 'Đã ghi nhận bé nói tốt.' : 'Đã ghi nhận bé cần luyện thêm.'}</span>}
      <Button primary disabled={spoken ? state.correct == null : !state.selection}
        onClick={() => update({ revealed: true, rewardOutcome: graded(spoken ? state.correct : state.selection === answer) })}>{spoken ? 'Xong vòng này' : 'Công bố đáp án'}</Button>
    </div>}
  </TeacherPrompt>
  return <RoundGame key={index} classroom spokenFallback choose={selection => update({ selection })} onSpoken={() => update({ selection: 'ready' })}
    view={{ room: { ...roomFor(mode, state.revealed), showReadingPrompt: false }, round,
      selection: spoken ? null : state.selection, spokenReady: spoken && Boolean(state.selection), spokenPrompt: listening ? prompt : null,
      speakingTurn: spoken && state.invited ? { name: 'bé mẫu', self: true } : null,
      ...(state.revealed && { answer, answerWord: target.word, answerPicture: target.picture, answerMeaning: target.meaning,
        correct: spoken ? state.correct : state.selection === answer }),
    }} />
}

export function LettersDemo({ index, teacher, state, update, options, advance }) {
  const target = cards[index]
  const answer = target.word.toUpperCase()
  const hard = options.difficulty === 'HARD'
  const normal = options.difficulty === 'NORMAL'
  const count = hard ? Math.ceil(answer.length / 2) : normal && answer.length >= 5 ? 2 : 1
  const blanks = Array.from({ length: count }, (_, i) => i + 1)
  const optionCount = hard ? count + 4 : normal ? count * 2 + 2 : 3
  const bank = [...new Set([...blanks.map(position => answer[position]), ...'AIOEMST'])].slice(0, optionCount).sort()
  const filled = state.filled ?? {}
  const complete = blanks.every(position => filled[position])
  const correct = complete && blanks.every(position => filled[position] === answer[position])
  const letters = { cells: [...answer].map((letter, i) => blanks.includes(i) ? '' : letter), blanks, filled,
    complete, step: state.step ?? 0, options: bank,
    ...(state.revealed && { answer, correct, grades: Object.fromEntries(blanks.map(position => [position, filled[position] === answer[position]])) }),
  }
  if (teacher) return <TeacherPrompt prompt={target.word}>
    <p role="status" lang="en">{letters.cells.map((letter, i) => letter || filled[i] || '＿').join(' ')}</p>
    {state.revealed ? <><p role="status">{correct ? 'Bé điền đúng.' : 'Bé điền chưa đúng.'}</p><Next {...{ advance, index }} /></>
      : <Button primary disabled={!complete} onClick={() => update({ revealed: true, rewardOutcome: graded(correct) })}>Hiện đáp án</Button>}
  </TeacherPrompt>
  const round = { ...roundFor(index), cluePicture: target.picture, letters }
  return <MissingLettersBoard view={{ room: roomFor('MISSING_LETTERS', state.revealed), round, avatar: 'rabbit',
    answerWord: state.revealed ? target.word : null }}
    liveReveal={state.revealed ? { visible: true, attemptId: round.attemptId } : null}
    choose={(letter, position) => { update({ filled: { ...filled, [position]: letter }, step: letters.step + 1 }); return { view: true } }} />
}

const objects = buildScene([
  ['book', 'classroom/sample-book.svg'], ['folder', 'classroom/sample-folder.svg'],
  ['door', 'classroom/sample-door.svg'], ['rabbit', 'rabbit.svg'],
].map(([word, src]) => ({ vocabularyId: word, word, src: '/art/' + src })), 4, 12)

export function FindDemo({ index, teacher, state, update, options, advance }) {
  const target = ['book', 'folder', 'door'][index]
  const prompt = `Find the ${target}!`
  const controlled = options.reveal !== 'instant'
  const correct = state.selection === target
  return <div className="game-demo-grid">
    {(teacher || state.started) && <div className="game-demo-actions">
      {(teacher || options.clue !== 'listen') && <strong lang="en">{prompt}</strong>}
      {(teacher || options.clue !== 'read') && <SpeakerButton text={prompt} label="Nghe yêu cầu" meetFallback />}
    </div>}
    <PlaygroundScene scene={objects} selectedId={state.selection} disabled={!state.started || Boolean(state.selection) || teacher}
      correctId={state.revealed ? target : null} wrongId={state.revealed && !correct ? state.selection : null}
      onSelect={selection => update({ selection, revealed: !controlled, rewardOutcome: controlled ? null : graded(selection === target) })} />
    {!state.started && (teacher ? <Button primary onClick={() => update({ started: true })}>Bắt đầu câu hỏi</Button>
      : <p role="status">Chờ cô bắt đầu nhé!</p>)}
    {state.selection && !state.revealed && (teacher
      ? <Button primary onClick={() => update({ revealed: true, rewardOutcome: graded(correct) })}>Cô công bố kết quả</Button>
      : <p role="status">Chờ cô công bố nhé!</p>)}
    {state.revealed && <p role="status" lang="en">{correct ? 'Well done!' : 'Nice try!'}</p>}
    {teacher && state.revealed && <Next {...{ advance, index }} />}
  </div>
}

const segments = [...cards.slice(0, 3), cards[11]].map(card => ({ ...card, id: card.word }))
const demoPupil = { id: 'demo-pupil', name: 'bé mẫu' }

export function WheelDemo({ index, teacher, state, update, options, advance }) {
  const { pupil, unlocked, spin, mark } = state
  const mode = options.learning ?? 'WORD_CHALLENGE'
  const item = spin && segments[spin.index]
  const now = Date.now()
  const phase = mark ? 'REVIEWED' : spin ? now < spin.endsAt ? 'SPINNING' : 'CHALLENGE' : 'READY'
  const publish = mark === 'CORRECT' || mark === 'INCORRECT' || mark === 'COMPLETED'
  function action(_, fields) {
    if (fields.action === 'UNLOCK_SPIN' || fields.action === 'LOCK_SPIN') update({ unlocked: fields.action === 'UNLOCK_SPIN' })
    const skipping = fields.action === 'ASSESS' && fields.mark === 'SKIPPED'
    if (!spin && pupil && (skipping || fields.action === 'SPIN' && (teacher || unlocked))) {
      const startedAt = Date.now()
      update({ spin: { id: 'spin-' + index, index, targetId: segments[index].id, startedAt, endsAt: startedAt + (skipping ? 0 : 2400) }, unlocked: false })
    }
    if (teacher && fields.action === 'ASSESS') update({ mark: fields.mark, rewardOutcome: fields.mark })
  }
  const wheel = { mode, pupil, self: !teacher && Boolean(pupil), permission: 'BOTH', phase, spin, mark,
    serverTime: now, pupilSpinUnlocked: unlocked, canSpin: phase === 'READY' && Boolean(pupil && (teacher || unlocked)),
    prompt: mode === 'PICTURE_CHALLENGE' ? "What's this?" : mode === 'FLASHCARD_REVIEW' ? 'Can you say it?' : 'Can you read it?',
    segments: segments.map(segment => ({ id: segment.id, word: mode !== 'PICTURE_CHALLENGE' ? segment.word : null,
      picture: mode !== 'WORD_CHALLENGE' ? segment.picture : null })),
    answer: item && (teacher || publish) ? { ...item, picture: mode !== 'WORD_CHALLENGE' || publish ? item.picture : null } : null,
  }
  return <div className="game-demo-grid">
    {teacher && !pupil && <Button onClick={() => update({ pupil: demoPupil })}>Chọn bé mẫu</Button>}
    <LuckyWheelRound key={index} view={{ room: roomFor('LUCKY_WHEEL', mark), round: { ...roundFor(index), wheel } }}
      action={action} command={teacher ? advance : undefined} />
  </div>
}

const players = [{ avatar: 'rabbit', name: 'Bé tìm hình' }, { avatar: 'duck', name: 'Bé đặt hình' }]

export function RelayDemo({ index, teacher, state, update, advance }) {
  const stage = state.stage ?? 'FIND'
  const list = cards.slice(index, index + 3)
  const target = list[0]
  const slots = list.slice(0, 2).map((anchor, i) => ({ id: `slot-${i}`, anchor, placed: stage === 'PLACED' && !i ? [target] : [] }))
  const round = { ...roundFor(index), options: list.slice(0, 2).map(card => card.word), pictures: Object.fromEntries(list.map(card => [card.word, card.picture])) }
  const view = { room: roomFor('RELAY'), round, avatar: stage === 'PLACE' ? 'duck' : 'rabbit',
    prompt: stage === 'PLACE' ? `Put the picture next to the ${target.word}.` : `Find the ${target.word}!`,
    relay: { stage, slots, finder: players[0], receiver: players[1], carried: ['FIND', 'PLACED'].includes(stage) ? null : target,
      canAct: stage === 'FIND' || stage === 'PLACE' },
  }
  if (teacher) return <><RelayTeacherRound view={view} />
    {['FIND', 'PLACE'].includes(stage) && <SpeakerButton text={view.prompt} label="Nghe yêu cầu" />}
    <RelayTeacherControls view={view} command={command => command === 'RELAY_HANDOFF' ? update({ stage: 'PLACE' }) : advance()} /></>
  return <RelayChild view={view} connected choose={choice => {
    if (choice !== (stage === 'FIND' ? target.word : 'slot-0')) return { error: { code: 'RELAY_TRY_AGAIN' } }
    update({ stage: stage === 'FIND' ? 'READY' : 'PLACED', rewardOutcome: stage === 'PLACE' ? 'CORRECT' : null })
  }} />
}

export function MysteryDemo({ index, teacher, state, update, options, advance }) {
  const choices = [cards[6], cards[9], cards[10]]
  const target = choices[index]
  const auto = options.opening === 'auto'
  const mode = options.answerMode ?? 'SPOKEN'
  const size = Number(options.grid ?? 3)
  const tiles = Array.from({ length: size * size }, (_, i) => i)
  const phase = state.phase ?? (auto ? 'READY' : 'MANUAL')
  const elapsed = () => Math.min(20_000, (state.elapsed ?? 0) + (phase === 'RUNNING' ? performance.now() - state.started : 0))
  const clock = { phase, elapsedMs: state.elapsed ?? 0, durationMs: 20_000, order: auto ? tiles : [], self: !teacher && phase === 'BUZZED', speaker: 'bé mẫu' }
  const answers = choices.map(card => ({ id: card.word, word: card.word }))
  const readyAt = state.readyAt
  useEffect(() => {
    if (phase !== 'FEEDBACK') return
    const timer = setTimeout(() => update({ phase: auto ? 'RUNNING' : 'MANUAL', started: readyAt, retry: true, hint: false }),
      Math.max(0, readyAt - performance.now()))
    return () => clearTimeout(timer)
  }, [phase, readyAt, auto, update])
  const reveal = correct => update({ revealed: true, correct, rewardOutcome: correct ? 'CORRECT' : state.missed ? 'INCORRECT' : 'SKIPPED', opened: tiles, elapsed: elapsed(), phase: correct ? 'CORRECT' : 'ANSWER_REVEALED' })
  function command(name, fields) {
    switch (name) {
      case 'NEXT': return advance()
      case 'MYSTERY_OPEN': return update({ opened: [...(state.opened ?? []), fields.tile], retry: false })
      case 'MYSTERY_START': case 'MYSTERY_RESUME': return update({ phase: 'RUNNING', started: performance.now() })
      case 'MYSTERY_PAUSE': return update({ phase: 'TEACHER_PAUSED', elapsed: elapsed() })
      case 'MYSTERY_HINT': return update({ hint: true })
      case 'MYSTERY_CORRECT': return reveal(true)
      case 'REVEAL': return reveal(false)
      case 'MYSTERY_RETRY': case 'MYSTERY_DISMISS': return update({
        phase: auto ? 'RUNNING' : 'MANUAL', started: performance.now(), hint: false, retry: true, selection: null,
        missed: state.missed || name === 'MYSTERY_RETRY',
      })
    }
  }
  return <MysteryRound round={{ ...roundFor(index), cluePicture: target.picture, mystery: {
    gridSize: size, board: { rows: size, columns: size }, opened: state.opened ?? [], retry: state.retry,
    correct: state.revealed ? state.correct : null, word: teacher || state.revealed ? target.word : null,
    meaning: teacher || state.revealed ? target.meaning : null, clock, receivedAt: state.started,
    response: { mode, hint: state.hint, selected: state.selection, selectionCorrect: state.selection?.id === target.word,
      options: !state.revealed && (phase === 'BUZZED' && (mode === 'CHOICE' || state.hint) || phase === 'FEEDBACK') ? answers : null },
  } }} total={demoTotal} motion={state.revealed && state.correct ? { attemptId: roundFor(index).attemptId, success: true } : null}
    command={teacher ? command : undefined}
    buzz={!teacher ? () => update({ phase: 'BUZZED', elapsed: elapsed(), retry: false, hint: false, selection: null }) : undefined}
    choose={id => {
      update({ selection: answers.find(option => option.id === id) })
      if (id === target.word) reveal(true)
      else update({ phase: 'FEEDBACK', missed: true, readyAt: performance.now() + 750 })
    }} />
}

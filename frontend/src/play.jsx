import React, { useEffect, useMemo, useRef } from 'react'
import { Animal, animalNames, Icon, Stars } from './art.jsx'
import { SpeakerButton, useGameAudio } from './audio.jsx'
import { choiceAudioText } from './room.js'
import { cancelSpeech } from './speech.js'
import { useRoundTiming } from './useRoundTiming.js'

export const vocabularyModes = {
  LISTEN_PICTURE: {
    title: 'Nghe và chạm hình',
    help: 'Cô đọc qua Meet, bé chạm vào hình tương ứng.',
    icon: 'hand',
    color: 'mint',
    teacherPromptLabel: 'Câu cô đọc qua Meet',
  },
  RELAY: {
    title: 'Tiếp sức thắp đèn',
    help: 'Cần ít nhất 4 thẻ có hình. Hai thẻ đầu làm mốc. Mỗi lượt một bé tìm hình, một bé đặt hình cạnh mốc.',
    icon: 'users',
    color: 'honey',
    fixedChoiceCount: 2,
  },
  PICTURE_WORD: {
    title: 'Nhìn hình, chọn từ',
    help: 'Bé nhìn hình gợi ý rồi chọn từ tiếng Anh.',
    icon: 'eye',
    color: 'honey',
  },
  MEANING_WORD: {
    title: 'Đọc nghĩa, chọn từ',
    help: 'Bé đọc nghĩa tiếng Việt rồi chọn từ tiếng Anh.',
    icon: 'book',
    color: 'peach',
  },
  TRUE_FALSE: {
    title: 'Đúng/Sai nhanh',
    help: 'Bé xem hình và chọn từ có khớp với hình không.',
    icon: 'check',
    color: 'mint',
    teacherPromptLabel: 'Câu cô đọc qua Meet',
    fixedChoiceCount: 2,
  },
  SAY_IT: {
    title: 'Nói theo',
    help: 'Bé nghe mẫu và nói qua Meet. Cô đánh giá từng bé.',
    icon: 'speaker',
    color: 'honey',
    teacherPromptLabel: 'Từ mẫu',
    fixedChoiceCount: 0,
  },
  SENTENCE_FRAME: {
    title: 'Điền câu',
    help: 'Bé chọn từ tiếng Anh để điền vào chỗ trống.',
    icon: 'edit',
    color: 'peach',
    teacherPromptLabel: 'Câu hoàn chỉnh',
  },
}

const lampColors = {
  '🟥': '#ef4f52', '🟧': '#f89139', '🟨': '#ffcd3a', '🟩': '#66be62',
  '🟦': '#478fe6', '🟪': '#a575e1', '🟫': '#a57554', '⬛': '#292933', '⬜': '#fff',
}

export function Picture({ picture, imageRoot, label = '', lamp = false }) {
  if (picture.kind === 'ANIMAL') return <Animal animal={picture.value} className="vocabulary-animal" />
  if (picture.kind === 'UPLOAD') return <img className="choice-image" src={imageRoot + picture.value} alt={label} draggable="false" />
  const color = lamp && lampColors[picture.value]
  if (color) return <span className="choice-lamp" style={{ '--lamp-color': color }} aria-hidden="true" />
  return <span className="choice-picture">{picture.value}</span>
}

export function TeacherSpeakingCue() {
  return <p className="round-stage round-instruction" role="status" data-waiting="true">
    <Icon name="ear" size={22} /> Cô đang nói, các con nghe cô nhé
  </p>
}

export function IntroCard({ card, imageRoot, teacher = false, meetFallback = false, teacherSpeaking = false }) {
  const { stepId, number, total, picture, word, meaning } = card
  useEffect(() => () => cancelSpeech(), [stepId])

  return <section className="intro-card" aria-label="Thẻ giới thiệu">
    <p className="intro-count">Thẻ {number}/{total}</p>
    {picture && <div className="intro-picture"><Picture picture={picture} imageRoot={imageRoot} /></div>}
    <h2 lang="en">{word}</h2>
    {meaning && <p className="intro-meaning">{meaning}</p>}
    <SpeakerButton text={word} label="Nghe từ tiếng Anh" meetFallback={meetFallback} disabled={teacherSpeaking} />
    {teacher && <p className="intro-hint"><Icon name="users" /> Cho cả lớp đọc theo</p>}
  </section>
}

export function choiceLabel(round, choice) {
  if (choice === 'true') return 'Đúng'
  if (choice === 'false') return 'Sai'
  if (round.pictures?.[choice]) return 'Hình ' + (round.options.indexOf(choice) + 1)
  return round.labels?.[choice] ?? animalNames[choice]
}

export function ChoiceContent({ round, choice, mode, imageRoot, lamp }) {
  const picture = round.pictures?.[choice]
  if (picture) return <Picture picture={picture} imageRoot={imageRoot} lamp={lamp} />
  const label = choiceLabel(round, choice)
  if (mode === 'TRUE_FALSE') return <span className="choice-word"><Icon name={choice === 'true' ? 'check' : 'close'} /> {label}</span>
  if (!round.labels) return <><Animal animal={choice} /><span>{label}</span></>
  if (mode === 'LISTEN_PICTURE') return <span className="choice-picture">{label}</span>
  return <span className="choice-word" lang="en">{label}</span>
}

export function RoundClue({ round, mode, imageRoot }) {
  if (mode === 'SENTENCE_FRAME') {
    const [before, after] = round.clue.split('___')
    return <p className="round-clue word-clue" lang="en">
      {before}<span className="sentence-blank" aria-label="chỗ trống" lang="vi">___</span>{after}
    </p>
  }
  if (mode === 'TRUE_FALSE' || mode === 'SAY_IT') return <div className={'round-clue picture-clue ' +
    (mode === 'TRUE_FALSE' ? 'true-false-clue' : 'speaking-clue')}>
    <Picture picture={round.cluePicture} imageRoot={imageRoot} label="Hình gợi ý" />
    <strong lang="en">{round.clue}</strong>
  </div>
  if (round.cluePicture) {
    return <div className="round-clue picture-clue">
      <Picture picture={round.cluePicture} imageRoot={imageRoot} label="Hình gợi ý" />
    </div>
  }
  if (!round.clue) return null
  return <p className={'round-clue ' + (mode === 'PICTURE_WORD' ? 'picture-clue' : 'word-clue')}>{round.clue}</p>
}

const feedback = {
  right: ['check', 'Đúng rồi!'],
  wrong: ['heart', 'Cố lên, mình thử tiếp nhé!'],
  chosen: ['picked', 'Con đã chọn!'],
  sending: ['wait', 'Đang gửi…'],
  revealed: ['eye', 'Mình xem đáp án nhé!'],
}

function ClassAvatars({ readiness, waiting, speaking }) {
  const submitted = readiness.filter(player => player.submitted).length
  const readyLabel = speaking ? 'đã báo nói xong' : 'đã chọn'
  return <div className="class-ready">
    {waiting && <Animal animal="rabbit" className="waiting-rabbit" />}
    <p className="class-ready-count" role="status">{submitted}/{readiness.length} bé {readyLabel}</p>
    <ul role="list" className="class-avatars" aria-label={speaking ? 'Trạng thái luyện nói của lớp' : 'Trạng thái chọn của lớp'}>
      {readiness.map(({ id, avatar, submitted }) => <li key={id}>
        <span role="img" aria-label={animalNames[avatar] + ' ' + (submitted ? readyLabel : 'đang chờ')}
          className={'animal-disc class-avatar ' + avatar + (submitted ? ' is-ready' : '')}>
          <Animal animal={avatar} />
          {submitted && <span className="ready-mark"><Icon name="check" size={14} /></span>}
        </span>
      </li>)}
    </ul>
  </div>
}

export function RoundGame({ view, choose, onSpoken, connected = true, pendingChoice, pendingSpoken, liveReveal, readOnly = false }) {
  const { room, round, avatar, selection, spokenPrompt, answer, answerWord, answerMeaning, answerPrompt, answerPicture,
    correct, readiness, spokenReady } = view
  const { startEffects, playEffect } = useGameAudio()
  const playedResult = useRef(null)
  const revealed = room.state === 'ROUND_REVEALED'
  const attemptId = round.attemptId
  const liveResult = liveReveal?.attemptId === attemptId
  const revealAnimation = revealed && (liveResult || !room.code)
  const game = vocabularyModes[room.mode]
  const total = room.totalRounds ?? 3
  const imageRoot = room.code ? '/api/rooms/' + room.code + '/images/' : '/api/lessons/images/'
  const binary = room.mode === 'TRUE_FALSE'
  const speaking = room.mode === 'SAY_IT'
  const teacherSpeaking = room.teacherSpeaking
  const inputLocked = !connected || teacherSpeaking
  const focusPictures = !revealed && (room.mode === 'LISTEN_PICTURE' || room.mode === 'FARM')
  const meetFallback = Boolean(room.code && !readOnly && !revealed)
  const previewingQuestion = !room.code && !revealed && !speaking
  const previewTiming = useMemo(() => previewingQuestion ? { serverTime: 0, choicesOpenAt: 3000 } : null,
    [previewingQuestion])
  const phase = useRoundTiming(room.timing ?? previewTiming)
  const questionOnly = !revealed && phase === 'question'
  const answerLabel = revealed && (game && !binary && answerWord || choiceLabel(round, answer))
  const result = !revealed || correct == null ? null : correct ? 'right' : 'wrong'
  const status = revealed ? result ?? 'revealed' : selection ? 'chosen' : pendingChoice ? 'sending' : null
  const showPrompt = !revealed && room.showReadingPrompt !== false && spokenPrompt
  const longPrompt = showPrompt && spokenPrompt.length > 85
  const hasCue = Boolean(showPrompt || round.clue || round.cluePicture)
  const feedbackBar = <p className={'choice-status' + (focusPictures ? ' sr-only' : '')} role="status">{status && <span className={'choice-feedback ' + status}>
    {revealed
      ? <span className="result-medal"><Icon name={feedback[status][0]} size={26} /></span>
      : <Icon name={feedback[status][0]} size={24} />}
    <span>{feedback[status][1]}</span>
  </span>}</p>

  useEffect(() => {
    if (!readOnly) return () => cancelSpeech()
  }, [attemptId, readOnly])
  useEffect(() => {
    if (!revealed) playedResult.current = null
    if (!revealAnimation || !result || playedResult.current === attemptId) return
    playedResult.current = attemptId
    playEffect(result === 'right' ? 'ding' : 'soft')
  }, [attemptId, playEffect, result, revealed, revealAnimation])

  return <section className={'child-page play-board' + (revealed ? ' play-board-revealed' : '') +
    (game ? ' garden-round' : '')} data-picking={!revealed && !questionOnly && !speaking ? 'true' : undefined}>
    <div className="round-progress"><span>Vòng {round.number}/{total}</span>
      <Stars count={room.stars} total={total} compact={room.autoReview} animate={liveResult && liveReveal?.earnedStar} /></div>
    {round.review && <p className="review-label"><Icon name="retry" /> Ôn lại nhé!</p>}
    {revealed ? <div key={attemptId + '-result'} data-outcome={status}
      className={'round-result' + (revealAnimation ? ' answer-enter' : '')}>
      {feedbackBar}
      <h1>
        {speaking ? 'Mình luyện nói xong rồi!' : <>Đáp án là <span lang={game && !binary ? 'en' : undefined}>{answerLabel}</span>!</>}
      </h1>
      {room.code && <p className="round-stage">Mình chờ cô nhé!</p>}
      {speaking && <RoundClue round={round} mode={room.mode} imageRoot={imageRoot} />}
    </div> : <div key={attemptId} className={'round-question question-enter' + (avatar ? ' has-mascot' : '')}
      data-expanded={questionOnly ? 'true' : undefined} data-cue={hasCue ? 'true' : undefined}>
      {avatar && <span className={'question-mascot ' + avatar} aria-hidden="true"><Animal animal={avatar} /></span>}
      <div className="round-question-content">
        <h1>{game?.title ?? 'Nghe và chạm hình'}</h1>
        {spokenPrompt && <div className="round-listening">
          <SpeakerButton text={spokenPrompt} label="Nghe câu đọc" meetFallback={meetFallback} disabled={teacherSpeaking} />
          {showPrompt && <p className="child-prompt" data-long={Boolean(longPrompt)}><span>Câu cô đọc</span>{' '}
            <strong lang="en" tabIndex={longPrompt ? 0 : undefined}>{spokenPrompt}</strong></p>}
        </div>}
        <RoundClue round={round} mode={room.mode} imageRoot={imageRoot} />
      </div>
    </div>}
    {teacherSpeaking ? <TeacherSpeakingCue /> : !revealed && !speaking && (room.timing || previewTiming) && <p className="round-stage round-instruction" role="status"
      data-waiting={Boolean(!connected || selection || phase === 'entrance')}>
      <Icon name={!connected ? 'wait' : phase === 'question' ? 'ear' : selection || phase === 'entrance' ? 'wait' : 'hand'} size={22} />
      {!connected ? 'Mình chờ một chút nhé!' : phase === 'question' ? 'Nhìn câu hỏi nhé!' : phase === 'entrance' ? 'Chuẩn bị chọn…'
        : selection ? 'Chờ xem đáp án nhé!' : 'Chạm để chọn!'}
    </p>}
    {speaking && <div className="speaking-actions">
      <SpeakerButton text={round.clue} label="Nghe mẫu" meetFallback={meetFallback} />
      {!revealed && (spokenReady
        ? <p role="status">Con đã báo cô. Mình chờ cô nhé!</p>
        : <button type="button" className="button primary" disabled={inputLocked || pendingSpoken} onClick={() => {
          startEffects()
          onSpoken()
        }}>
          {pendingSpoken ? 'Đang báo cô…' : 'Con nói xong rồi!'}
        </button>)}
    </div>}
    {!speaking && !questionOnly && <div key={attemptId + (revealed ? '-shown' : '-choices')}
      className={'option-grid' + (!revealed ? ' choices-enter' : '') + (game ? ' vocabulary-options' : '') +
      (round.options.length === 2 ? ' two-options' : '') +
      (focusPictures ? ' focus-pictures' : '')}>
      {round.options.map((choice, index) => {
        const selected = choice === selection
        const isAnswer = revealed && choice === answer
        const sending = !revealed && !selection && pendingChoice === choice
        const tone = isAnswer ? 'right' : selected ? result ?? 'chosen' : sending ? 'sending' : null
        const mark = tone === 'chosen' ? 'check' : tone && feedback[tone][0]
        const content = <><ChoiceContent round={round} choice={choice} mode={room.mode} imageRoot={imageRoot} lamp />
          {mark && <span className={'tile-badge ' + tone} aria-hidden="true"><Icon name={mark} /></span>}
        </>
        const optionLabel = choiceLabel(round, choice)
        const label = optionLabel + (selected ? ', con đã chọn' : '') + (isAnswer ? ', đáp án đúng' : '')
        const cardClass = [
          'animal-button',
          tone && 'tile-' + tone,
          isAnswer && 'answer-revealed',
          isAnswer && revealAnimation && 'animate-answer',
        ].filter(Boolean).join(' ')
        return <div className="play-option" key={choice} style={{ '--choice-order': index }}>
          {revealed
            ? <div className={cardClass + ' revealed-option'} role="img" aria-label={label}>{content}</div>
            : <button className={cardClass} type="button" aria-label={label} aria-pressed={selected}
              disabled={inputLocked || phase !== 'choosing' || Boolean(pendingChoice || selection)}
              onClick={() => {
                startEffects('tap')
                choose(choice)
              }}>{content}</button>}
          {revealed && <SpeakerButton text={choiceAudioText(round, room.mode, choice)} label={'Nghe ' + optionLabel} />}
        </div>
      })}
    </div>}
    {!revealed && feedbackBar}
    {revealed && !speaking && <section className="answer-card" aria-label="Thẻ đáp án">
      {answerPicture
        ? <Picture picture={answerPicture} imageRoot={imageRoot} lamp />
        : !game && <Animal animal={answer} className="answer-animal" />}
      <div className="answer-card-copy">
        <strong className="answer-word" lang="en">{answerWord}</strong>
        {answerMeaning && <p>{answerMeaning}</p>}
        {answerPrompt && <p className="answer-example" lang="en">{answerPrompt}</p>}
      </div>
      <SpeakerButton text={answerWord} label="Nghe từ đúng" />
    </section>}
    {!revealed && !questionOnly && readiness?.length > 0 && <ClassAvatars readiness={readiness} speaking={speaking}
      waiting={Boolean(speaking ? spokenReady : selection)} />}
  </section>
}

import React, { useEffect, useRef } from 'react'
import { Animal, animalNames, Icon, Star, Stars } from './art.jsx'
import { SpeakerButton, useGameAudio } from './audio.jsx'
import { roundAudioText } from './room.js'
import { cancelSpeech } from './speech.js'

export const vocabularyModes = {
  LISTEN_PICTURE: {
    title: 'Nghe và chạm hình',
    help: 'Cô đọc qua Meet, bé chạm vào hình tương ứng.',
    icon: 'hand',
    color: 'mint',
    teacherPromptLabel: 'Câu cô đọc qua Meet',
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

export function Picture({ picture, imageRoot, label = '' }) {
  if (picture.kind === 'ANIMAL') return <Animal animal={picture.value} className="vocabulary-animal" />
  if (picture.kind === 'UPLOAD') return <img className="choice-image" src={imageRoot + picture.value} alt={label} draggable="false" />
  return <span className="choice-picture">{picture.value}</span>
}

export function IntroCard({ card, imageRoot, teacher = false }) {
  const { hear } = useGameAudio()
  const playedStep = useRef(null)
  const { stepId, number, total, picture, word, meaning } = card
  useEffect(() => () => { if (!teacher) cancelSpeech() }, [stepId, teacher])
  useEffect(() => {
    if (!teacher && playedStep.current !== stepId) {
      playedStep.current = stepId
      hear(word)
    }
  }, [stepId, word, teacher, hear])

  return <section className="intro-card" aria-label="Thẻ giới thiệu">
    <p className="intro-count">Thẻ {number}/{total}</p>
    {picture && <div className="intro-picture"><Picture picture={picture} imageRoot={imageRoot} /></div>}
    <h2 lang="en">{word}</h2>
    {meaning && <p className="intro-meaning">{meaning}</p>}
    <SpeakerButton text={word} label="Nghe từ tiếng Anh" />
    {teacher && <p className="intro-hint"><Icon name="users" /> Cho cả lớp đọc theo</p>}
  </section>
}

export function choiceLabel(round, choice) {
  if (choice === 'true') return 'Đúng'
  if (choice === 'false') return 'Sai'
  if (round.pictures?.[choice]) return 'Hình ' + (round.options.indexOf(choice) + 1)
  return round.labels?.[choice] ?? animalNames[choice]
}

export function ChoiceContent({ round, choice, mode, imageRoot }) {
  const picture = round.pictures?.[choice]
  if (picture) return <Picture picture={picture} imageRoot={imageRoot} />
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

export const choiceColors = ['garden-tile-0', 'garden-tile-1', 'garden-tile-2']

const feedback = {
  right: ['check', 'Đúng rồi!'],
  wrong: ['heart', 'Gần đúng rồi! Mình nghe lại nhé.'],
  chosen: ['picked', 'Con đã chọn! Chờ các bạn nhé.'],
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
      {readiness.map(({ avatar, submitted }) => <li key={avatar}>
        <span role="img" aria-label={animalNames[avatar] + ' ' + (submitted ? readyLabel : 'đang chờ')}
          className={'animal-disc class-avatar ' + avatar + (submitted ? ' is-ready' : '')}>
          <Animal animal={avatar} />
          {submitted && <span className="ready-mark"><Icon name="check" size={14} /></span>}
        </span>
      </li>)}
    </ul>
  </div>
}

export function RoundGame({ view, choose, onSpoken, connected = true, pendingChoice, pendingSpoken }) {
  const { room, round, selection, spokenPrompt, answer, answerWord, answerMeaning, answerPrompt, answerPicture,
    correct, readiness, spokenReady } = view
  const { hear, sound } = useGameAudio()
  const previousStars = useRef(room.stars)
  const heardAttempt = useRef(null)
  const revealed = room.state === 'ROUND_REVEALED'
  const attemptId = round.attemptId
  const game = vocabularyModes[room.mode]
  const total = room.totalRounds ?? 3
  const imageRoot = room.code ? '/api/rooms/' + room.code + '/images/' : '/api/lessons/images/'
  const binary = room.mode === 'TRUE_FALSE'
  const speaking = room.mode === 'SAY_IT'
  const answerLabel = revealed && (game && !binary && answerWord || choiceLabel(round, answer))
  const status = revealed
    ? correct === true ? 'right' : correct === false ? 'wrong' : 'revealed'
    : !speaking && (selection ? 'chosen' : pendingChoice ? 'sending' : null)
  const showPrompt = !revealed && room.mode === 'LISTEN_PICTURE' && room.showReadingPrompt !== false && spokenPrompt

  useEffect(() => () => cancelSpeech(), [attemptId])
  useEffect(() => {
    const earned = room.stars > previousStars.current
    previousStars.current = room.stars
    if (!revealed) {
      heardAttempt.current = null
      return
    }
    if (heardAttempt.current === attemptId) return
    heardAttempt.current = attemptId
    hear(answerWord, () => {
      if (correct === true) sound('ding')
      if (correct === false) sound('soft')
      if (earned && correct !== false) sound('star', correct === true ? 0.36 : 0)
    })
  }, [revealed, attemptId, room.stars, correct, answerWord, hear, sound])

  return <section className={'child-page play-board' + (revealed ? ' play-board-revealed' : '') +
    (game ? ' garden-round' : '')}>
    <div className="round-progress"><span>Vòng {round.number}/{total}</span>
      <Stars count={room.stars} total={total} compact={room.autoReview} animate /></div>
    {round.review && <p className="review-label"><Icon name="retry" /> Ôn lại nhé!</p>}
    <h1>{revealed
      ? speaking ? 'Mình luyện nói xong rồi!' : <>Đáp án là <span lang={game && !binary ? 'en' : undefined}>{answerLabel}</span>!</>
      : game?.title ?? 'Nghe và chạm hình'}</h1>
    {!revealed && <div className="round-listening">
      <SpeakerButton text={roundAudioText(view)} label={spokenPrompt ? 'Nghe câu đọc' : 'Nghe các từ để chọn'} />
      {showPrompt && <p className="child-prompt"><span>Câu cô đọc</span> <strong lang="en">{spokenPrompt}</strong></p>}
    </div>}
    {(!revealed || speaking) && <RoundClue round={round} mode={room.mode} imageRoot={imageRoot} />}
    {speaking && <div className="speaking-actions">
      <SpeakerButton text={round.clue} label="Nghe mẫu" />
      {!revealed && (spokenReady
        ? <p role="status">Con đã báo cô. Mình chờ cô nhé!</p>
        : <button type="button" className="button primary" onClick={onSpoken} disabled={!connected || pendingSpoken}>
          {pendingSpoken ? 'Đang báo cô…' : 'Con nói xong rồi!'}
        </button>)}
    </div>}
    {!speaking && <div className={'option-grid' + (game ? ' vocabulary-options' : '') + (round.options.length === 2 ? ' two-options' : '')}>
      {round.options.map((choice, index) => {
        const selected = choice === selection
        const isAnswer = revealed && choice === answer
        const tone = isAnswer ? 'right' : selected ? revealed ? 'wrong' : 'chosen' : null
        const mark = tone && feedback[tone][0]
        const content = <><ChoiceContent round={round} choice={choice} mode={room.mode} imageRoot={imageRoot} />
          {mark && <span className={'tile-badge ' + tone}><Icon name={mark} /></span>}
          {isAnswer && <span className="answer-sparkles" aria-hidden="true">
            <Star /><Star /><Star />
          </span>}
        </>
        const label = choiceLabel(round, choice) + (selected ? ', con đã chọn' : '') + (isAnswer ? ', đáp án đúng' : '')
        const cardClass = [
          'animal-button',
          game ? choiceColors[index] : choice,
          tone && 'tile-' + tone,
          isAnswer && 'answer-revealed',
          revealed && tone === 'wrong' && 'choice-revealed',
          !selection && pendingChoice === choice && 'tile-sending',
        ].filter(Boolean).join(' ')
        return revealed
          ? <div className={cardClass + ' revealed-option'} key={choice} role="img" aria-label={label}>{content}</div>
          : <button className={cardClass} key={choice} type="button" aria-label={label} aria-pressed={selected}
              disabled={!connected || Boolean(pendingChoice || selection)} onClick={() => {
                sound('tap')
                choose(choice)
              }}>{content}</button>
      })}
    </div>}
    <p className="choice-status" role="status">{status && <span className={'choice-feedback ' + status}>
      <Icon name={feedback[status][0]} size={24} /> {feedback[status][1]}
    </span>}</p>
    {revealed && !speaking && <section className="answer-card" aria-label="Thẻ đáp án">
      {answerPicture
        ? <Picture picture={answerPicture} imageRoot={imageRoot} />
        : !game && <Animal animal={answer} className="answer-animal" />}
      <div className="answer-card-copy">
        <strong className="answer-word" lang="en">{answerWord}</strong>
        {answerMeaning && <p>{answerMeaning}</p>}
        {answerPrompt && <p className="answer-example" lang="en">{answerPrompt}</p>}
      </div>
      <SpeakerButton text={answerWord} label="Nghe từ đúng" />
    </section>}
    {!revealed && readiness?.length > 0 && <ClassAvatars readiness={readiness} speaking={speaking}
      waiting={Boolean(speaking ? spokenReady : selection)} />}
  </section>
}

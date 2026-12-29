import { base } from './base.js'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Animal, animalNames, avatarName, Icon, Stars } from './art.jsx'
import { SpeakerButton } from './audio.jsx'
import { mascotExpressionByState, mascotMessages } from './mascot.js'
import { MascotReaction } from './mascot.jsx'
import { choiceAudioText, completeSentence } from './room.js'
import { cancelSpeech } from './speech.js'
import { useRoundTiming } from './useRoundTiming.js'
import { ToyCard, ToyDesk } from './toy-desk.jsx'
import { CardImage } from './card-image.jsx'

export const vocabularyModes = {
  LUCKY_WHEEL: {
    title: 'Vòng quay may mắn', help: 'Quay để chọn thử thách, rồi đọc hoặc nói qua Meet.',
    skill: 'Đọc và nói', icon: 'wheel', color: 'peach', fixedChoiceCount: 2,
  },
  FIND_OBJECTS: {
    title: 'Tìm đồ vật', help: 'Nghe hoặc đọc rồi chạm vào đồ vật trong sân chơi.', skill: 'Nghe và đọc',
    icon: 'eye', color: 'mint', fixedChoiceCount: 2,
  },
  GUESS_PICTURE: {
    title: 'Đoán hình bí ẩn',
    help: 'Cô mở ô, bé nhìn hình và đoán từ qua Meet.',
    skill: 'Nhận diện hình · Nhớ từ',
    icon: 'eye',
    color: 'peach',
    fixedChoiceCount: 0,
  },
  MISSING_LETTERS: {
    title: 'Điền chữ còn thiếu',
    help: 'Chạm khối chữ để hoàn thành từ.',
    skill: 'Đánh vần · Mới làm quen chữ cái',
    icon: 'book',
    color: 'honey',
  },
  LISTEN_PICTURE: {
    title: 'Nghe và chạm hình',
    help: 'Nghe cô rồi chạm hình.',
    skill: 'Nghe · Nhận diện hình',
    icon: 'hand',
    color: 'mint',
    teacherPromptLabel: 'Câu cô đọc qua Meet',
  },
  PICTURE_WORD: {
    title: 'Nhìn hình, chọn từ',
    help: 'Nhìn hình để tìm từ.',
    skill: 'Đọc từ · Nhận diện hình',
    icon: 'eye',
    color: 'honey',
  },
  WORD_RACE: {
    title: 'Word Race – Đường đua tiếng Anh',
    help: 'Nhìn hình, chọn từ và lái kart qua Green Valley.',
    skill: 'Đọc từ · Nhận diện hình · 1–1',
    icon: 'arrow',
    color: 'mint',
    fixedChoiceCount: 4,
  },
  MEANING_WORD: {
    title: 'Đọc nghĩa, chọn từ',
    help: 'Đọc nghĩa để tìm từ.',
    skill: 'Đọc hiểu · Từ vựng',
    icon: 'book',
    color: 'peach',
  },
  TRUE_FALSE: {
    title: 'Đúng/Sai nhanh',
    help: 'Xem từ có khớp với hình.',
    skill: 'Đọc từ · Đối chiếu',
    icon: 'check',
    color: 'mint',
    teacherPromptLabel: 'Câu cô đọc qua Meet',
    fixedChoiceCount: 2,
  },
  SAY_IT: {
    title: 'Nói theo',
    help: 'Nghe mẫu rồi nói qua Meet.',
    skill: 'Nghe · Giao tiếp',
    icon: 'speaker',
    color: 'honey',
    teacherPromptLabel: 'Từ mẫu',
    fixedChoiceCount: 0,
  },
  SENTENCE_FRAME: {
    title: 'Điền câu',
    help: 'Chọn từ điền chỗ trống.',
    skill: 'Đọc hiểu · Dùng từ trong câu',
    icon: 'edit',
    color: 'peach',
    teacherPromptLabel: 'Câu hoàn chỉnh',
  },
}

export const farmGame = { title: 'Nông trại', icon: 'users', fixedChoiceCount: 3 }

export function UpcomingGame({ mode }) {
  const game = mode === 'FARM' ? farmGame : vocabularyModes[mode]
  if (!game) return null
  return <div className="upcoming-game">
    <Icon name={game.icon} size={23} />
    <div><small>Trò chơi sắp bắt đầu</small><strong>{game.title}</strong></div>
  </div>
}

const lampColors = {
  '🟥': '#ef4f52', '🟧': '#f89139', '🟨': '#ffcd3a', '🟩': '#66be62',
  '🟦': '#478fe6', '🟪': '#a575e1', '🟫': '#a57554', '⬛': '#292933', '⬜': '#fff',
}

export function Picture({ picture, imageRoot, label = '', lamp = false, limitUpscale = false, preserveGeometry = false }) {
  if (!picture?.kind || picture.kind === 'PLACEHOLDER') {
    const image = <CardImage className="choice-image" alt={label} />
    return picture?.value ? <span className="default-card-art">{image}<span aria-hidden="true">{picture.value}</span></span> : image
  }
  if (picture.kind === 'ANIMAL') return <Animal animal={picture.value} className="vocabulary-animal" />
  if (picture.kind === 'UPLOAD') return <CardImage className="choice-image" src={imageRoot + picture.value} alt={label} limitUpscale={limitUpscale}
    renderPolicy={preserveGeometry ? 'geometry' : 'balanced'} />
  const color = lamp && lampColors[picture.value]
  if (color) return <span className="choice-lamp" style={{ '--lamp-color': color }} aria-hidden="true" />
  return <span className="choice-picture">{picture.value}</span>
}

export function TeacherSpeakingCue() {
  return <p className="round-stage round-instruction" role="status" data-waiting="true">
    <Icon name="ear" size={22} /> Cô đang nói, các con nghe cô nhé
  </p>
}

export function TeacherGameHeader({ title, number, total, titleRef, children }) {
  return <div className="teacher-game-header">
    <h2 id={titleRef ? 'teacher-stage-title' : undefined} ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</h2>
    <span className="game-question-index">Câu {number}/{total}</span>
    {children}
  </div>
}

export function IntroCard({ card, imageRoot, teacher = false, solo = false, meetFallback = false, teacherSpeaking = false,
  desk = false, avatar, liveDesk, readOnly = false, prefer3d = true }) {
  const { stepId, number, total, picture, word, meaning } = card
  useEffect(() => { if (!readOnly) return () => cancelSpeech() }, [stepId, readOnly])
  const motion = liveDesk?.stepId === stepId ? liveDesk : null
  const art = <Picture picture={picture} imageRoot={imageRoot} limitUpscale />

  return <section className={'intro-card' + (desk ? ' toy-intro' : '')} aria-label="Thẻ giới thiệu">
    <p className="intro-count">Thẻ {number}/{total}</p>
    {desk
      ? <ToyDesk avatar={avatar} render3d={!readOnly && prefer3d} welcomeAt={motion?.welcomeAt}>
        <div className="intro-picture" data-pointer-target="intro-picture" data-pointer-art="">
          <ToyCard picture={picture} placeAt={motion?.placeAt}>{art}</ToyCard>
        </div>
      </ToyDesk>
      : <div className="intro-picture" data-pointer-target="intro-picture" data-pointer-art="">{art}</div>}
    <h2 lang="en" data-pointer-target="intro-word">{word}</h2>
    {meaning && <p className="intro-meaning" data-pointer-target="intro-meaning">{meaning}</p>}
    <SpeakerButton text={word} label="Nghe từ tiếng Anh" pointerId="intro" meetFallback={meetFallback} disabled={teacherSpeaking} />
    {teacher && <p className="intro-hint"><Icon name="users" /> {solo ? 'Cho bé đọc theo' : 'Cho cả lớp đọc theo'}</p>}
  </section>
}

export function choiceLabel(round, choice) {
  if (choice?.startsWith('token-')) return choice.split('.').map(id => round.labels?.[id]).filter(Boolean).join(' ')
  if (choice === 'true') return 'Đúng'
  if (choice === 'false') return 'Sai'
  if (round.pictures?.[choice]) return 'Hình ' + (round.options.indexOf(choice) + 1)
  return round.labels?.[choice] ?? animalNames[choice]
}

// Every answer of a round gets the same size, so the size does not hint at the answer.
const letterWidth = letter => /[MW]/.test(letter) ? 1.05 : /[mw]/.test(letter) ? .9 : /[ijltfrI'’.,!-]/.test(letter) ? .42 : /[A-Z]/.test(letter) ? .86 : .61
const wordWidth = word => [...word].reduce((width, letter) => width + letterWidth(letter), 0)
const longestWord = round => Math.max(1, ...(round.options ?? []).flatMap(choice => String(choiceLabel(round, choice)).split(/\s+/).map(wordWidth))).toFixed(2)

export function ChoiceContent({ round, choice, mode, imageRoot, lamp }) {
  const picture = round.pictures?.[choice]
  if (picture) return <Picture picture={picture} imageRoot={imageRoot} lamp={lamp} />
  const label = choiceLabel(round, choice)
  if (mode === 'TRUE_FALSE') return <span className="choice-word"><Icon name={choice === 'true' ? 'check' : 'close'} /> {label}</span>
  if (!round.labels) return <><Animal animal={choice} /><span>{label}</span></>
  if (mode === 'LISTEN_PICTURE') return <span className="choice-picture">{label}</span>
  return <span className="choice-word" lang="en" style={{ '--longest-word': longestWord(round) }}><span>{label}</span></span>
}

export const centeredChoiceModes = ['PICTURE_WORD', 'MEANING_WORD', 'TRUE_FALSE']

export function RoundClue({ round, mode, imageRoot }) {
  if (mode === 'SENTENCE_FRAME') {
    if (round.options?.[0]?.startsWith('token-')) return null
    const [before, after] = round.clue.split('\n')[0].split('___')
    return <p className="round-clue word-clue" lang="en" data-pointer-target="clue-text">
      {before}<span className="sentence-blank" aria-label="chỗ trống" lang="vi">___</span>{after}
    </p>
  }
  if (mode === 'TRUE_FALSE' || mode === 'SAY_IT') return <div className={'round-clue picture-clue ' +
    (mode === 'TRUE_FALSE' ? 'true-false-clue' : 'speaking-clue')} data-pointer-target="clue-picture" data-pointer-art="">
    <Picture picture={round.cluePicture} imageRoot={imageRoot} label="Hình gợi ý" limitUpscale={mode === 'TRUE_FALSE'} />
    <strong lang="en" data-pointer-target="clue-text">{round.clue}</strong>
  </div>
  if (round.cluePicture) {
    return <div className="round-clue picture-clue" data-pointer-target="clue-picture" data-pointer-art="">
      <Picture picture={round.cluePicture} imageRoot={imageRoot} label="Hình gợi ý" limitUpscale={mode === 'PICTURE_WORD'} />
    </div>
  }
  if (!round.clue) return null
  return <p className={'round-clue ' + (mode === 'PICTURE_WORD' ? 'picture-clue' : 'word-clue')} data-pointer-target="clue-text">{round.clue}</p>
}

const feedback = {
  right: ['check', 'Đúng rồi!'],
  wrong: ['heart', 'Cố lên, mình thử tiếp nhé!'],
  chosen: ['picked', 'Con đã chọn!'],
  sending: ['wait', 'Đang gửi…'],
  revealed: ['eye', 'Mình xem đáp án nhé!'],
}

function ClassAvatars({ readiness, speaking }) {
  const submitted = readiness.filter(player => player.submitted).length
  const readyLabel = speaking ? 'đã báo nói xong' : 'đã chọn'
  return <div className="class-ready">
    <p className="class-ready-count" role="status">{submitted}/{readiness.length} bé {readyLabel}</p>
    <ul role="list" className="class-avatars" aria-label={speaking ? 'Trạng thái luyện nói của lớp' : 'Trạng thái chọn của lớp'}>
      {readiness.map(({ id, avatar, submitted }) => <li key={id}>
        <span role="img" aria-label={avatarName(avatar) + ' ' + (submitted ? readyLabel : 'đang chờ')}
          className={'animal-disc class-avatar ' + avatar + (submitted ? ' is-ready' : '')}>
          <Animal animal={avatar} />
          {submitted && <span className="ready-mark"><Icon name="check" size={14} /></span>}
        </span>
      </li>)}
    </ul>
  </div>
}

export function RoundGame({ view, choose, onSpoken, connected = true, pendingChoice, pendingSpoken, liveReveal,
  liveDesk, readOnly = false, liveTiming = false, spokenFallback = false, classroom = false }) {
  const { room, round, selection, spokenPrompt, answer, answerWord, answerMeaning, answerPicture,
    correct, readiness, spokenReady, speakingTurn } = view
  const [tapped, setTapped] = useState(null)
  const revealed = room.state === 'ROUND_REVEALED'
  const answerPrompt = revealed ? completeSentence(view.answerPrompt, answerWord) : view.answerPrompt
  const attemptId = round.attemptId
  const liveResult = liveReveal?.attemptId === attemptId
  const revealAnimation = revealed && (liveResult || !room.code)
  const game = vocabularyModes[room.mode]
  const total = room.totalRounds ?? 3
  const imageRoot = room.code ? base + '/api/rooms/' + room.code + '/images/' : base + '/api/lessons/images/'
  const binary = room.mode === 'TRUE_FALSE'
  const speaking = room.mode === 'SAY_IT'
  const desk = Boolean(room.code && room.mode === 'LISTEN_PICTURE' && room.playerCount === 1)
  const motion = liveDesk?.stepId === attemptId ? liveDesk : null
  const Desk = desk ? ToyDesk : React.Fragment
  const deskProps = desk ? { avatar: view.avatar, render3d: !readOnly && room.prefer3d !== false, welcomeAt: motion?.welcomeAt } : {}
  const teacherSpeaking = room.teacherSpeaking
  const inputLocked = readOnly || !connected || teacherSpeaking
  const listenPicture = room.mode === 'LISTEN_PICTURE'
  const focusPictures = listenPicture || room.mode === 'FARM'
  const picturePractice = focusPictures || room.mode === 'PICTURE_WORD'
  const previousPrompt = useRef(null)
  useEffect(() => { if (spokenPrompt) previousPrompt.current = { attemptId, text: spokenPrompt } }, [attemptId, spokenPrompt])
  const questionPrompt = spokenPrompt ?? ((focusPictures || !classroom && picturePractice) && revealed
    ? (previousPrompt.current?.attemptId === attemptId ? previousPrompt.current.text : answerPrompt ?? answerWord) : null)
  const prompt = revealed ? completeSentence(questionPrompt, answerWord) : questionPrompt
  const meetFallback = Boolean((room.code || spokenFallback) && !readOnly && !revealed)
  const previewingQuestion = !room.code && !revealed && !speaking
  const previewTiming = useMemo(() => previewingQuestion ? { serverTime: 0, choicesOpenAt: 3000 } : null,
    [previewingQuestion])
  const phase = useRoundTiming(room.timing ?? previewTiming, readOnly && !liveTiming)
  const questionOnly = !revealed && phase === 'question'
  const reserveResult = classroom && centeredChoiceModes.includes(room.mode)
  const answerLabel = revealed && (game && !binary && answerWord || choiceLabel(round, answer))
  const result = !revealed || correct == null ? null : correct ? 'right' : 'wrong'
  const mascotFeedback = result && room.code && !readOnly && !desk && !speaking && liveResult && liveReveal.visible
    ? correct ? 'CORRECT' : 'INCORRECT' : null
  const status = revealed ? result ?? 'revealed' : selection ? 'chosen' : pendingChoice ? 'sending' : null
  const showPrompt = (!revealed || picturePractice) && room.showReadingPrompt !== false && prompt
  const longPrompt = showPrompt && prompt.length > 85
  // In a listening-only round, show the new pictures while the pupil listens. Input still follows the server clock.
  const audioOnly = classroom && !revealed && Boolean(prompt && !showPrompt && !round.clue && !round.cluePicture)
  const showOptions = !speaking && (revealed || audioOnly || !questionOnly)
  const feedbackBar = <p className="choice-status" role="status">{status && <span className={'choice-feedback ' + status}>
    {revealed
      ? <span className="result-medal"><Icon name={feedback[status][0]} size={26} /></span>
      : <Icon name={feedback[status][0]} size={24} />}
    <span>{picturePractice && status === 'wrong' ? 'Chưa đúng rồi!' : feedback[status][1]}</span>
  </span>}</p>
  const instruction = status ? feedback[status] : phase === 'question' ? ['ear', 'Nhìn câu hỏi nhé!']
    : phase === 'entrance' ? ['wait', 'Chuẩn bị chọn…'] : ['hand', 'Chạm để chọn!']

  useEffect(() => {
    if (!readOnly) return () => cancelSpeech()
  }, [attemptId, readOnly])
  return <section className={'child-page play-board' + (revealed ? ' play-board-revealed' : '') +
    (game ? ' garden-round' : '')} data-reserved-result={reserveResult || undefined} data-listen-picture={listenPicture || undefined} data-picture-practice={picturePractice || undefined} data-picking={!reserveResult && !revealed && !questionOnly && !speaking ? 'true' : undefined}>
    <div className="round-progress"><span>Câu {round.number}/{total}</span>
      {!view.rewards && <Stars count={room.stars} total={total} animate={!desk && liveResult && liveReveal?.earnedStar} />}</div>
    {(!revealed || picturePractice || classroom && !speaking) && <div key={attemptId + '-question'} className={'round-question' + (desk ? '' : ' question-enter')}
      data-expanded={questionOnly && (showPrompt || round.clue || round.cluePicture) ? 'true' : undefined}>
      <div className="round-question-content">
        {!room.code && <h1>{game?.title ?? 'Nghe và chạm hình'}</h1>}
        {prompt && <div className="round-listening">
          <SpeakerButton text={prompt} label="Nghe câu đọc" pointerId="prompt" meetFallback={meetFallback} disabled={teacherSpeaking} />
          {showPrompt && <p className="child-prompt" data-long={Boolean(longPrompt)}>
            <strong lang="en" data-pointer-target="prompt" tabIndex={longPrompt ? 0 : undefined}>{prompt}</strong></p>}
        </div>}
        <RoundClue round={round} mode={room.mode} imageRoot={imageRoot} />
      </div>
    </div>}
    {revealed ? <div key={attemptId + '-result'} data-reserved={reserveResult || undefined} data-outcome={status} data-mascot-result={Boolean(mascotFeedback) || undefined}
      className={'round-result' + (!desk && revealAnimation ? ' answer-enter' : '')}>
      {!classroom && mascotFeedback && <MascotReaction className="round-mascot" expression={mascotExpressionByState[mascotFeedback]}
        animation={correct ? 'celebrate' : 'pop'} message={mascotMessages[mascotFeedback][0]} />}
      {!classroom && feedbackBar}
      <h1 className={(listenPicture && classroom || desk) && answerWord ? 'toy-answer-heading' : undefined}>
        {speaking ? 'Mình luyện nói xong rồi!' : <>Đáp án là <span lang={game && !binary ? 'en' : undefined}>{answerLabel}</span>!</>}
      </h1>
      {!classroom && picturePractice && result && <p className="round-stage">
        {correct ? 'Giỏi quá! Bé nghe lại từ nhé!' : 'Bé nghe lại từ rồi thử lại cùng cô nhé!'}
      </p>}
      {speaking && <RoundClue round={round} mode={room.mode} imageRoot={imageRoot} />}
    </div> : reserveResult ? <div className="round-result" data-reserved aria-hidden="true" /> : null}
    {!classroom && (teacherSpeaking ? <TeacherSpeakingCue /> : !revealed && !speaking && connected && <p
      className="round-stage round-instruction choice-status" role="status"
      data-waiting={Boolean(status || phase === 'entrance')}>
      <Icon name={instruction[0]} size={22} /> {instruction[1]}
    </p>)}
    {speaking && <div className="speaking-actions">
      {!revealed && speakingTurn && <p className="round-instruction" role="status">
        <Icon name={speakingTurn.self ? 'speaker' : 'ear'} size={22} />
        {speakingTurn.self ? 'Đến lượt con nói!' : `Mình nghe bạn ${speakingTurn.name} nhé`}
      </p>}
      <SpeakerButton text={round.clue} label="Nghe mẫu" pointerId="prompt" meetFallback={meetFallback} />
      {!revealed && (spokenReady
        ? <p role="status">Con đã báo cô. Mình chờ cô nhé!</p>
        : <button type="button" className="button primary" disabled={inputLocked || pendingSpoken} onClick={() => {
          onSpoken()
        }}>
          {pendingSpoken ? 'Đang báo cô…' : 'Con nói xong rồi!'}
        </button>)}
    </div>}
    {!speaking && (desk || showOptions) && <Desk {...deskProps}>{showOptions && <div key={attemptId + '-choices'}
      data-pointer-board="board:options"
      data-preparing={(!revealed && !audioOnly && phase === 'entrance') || undefined}
      data-answer-count={!desk ? round.options.length : undefined}
      data-text-answers={!desk && centeredChoiceModes.includes(room.mode) && round.labels &&
        round.options.every(choice => !round.pictures?.[choice]) || undefined}
      className={'option-grid' + (!revealed && !desk ? ' choices-enter' : '') + (game ? ' vocabulary-options' : '') +
      (!desk ? ' shared-answer-grid' : '') +
      (round.options.length === 2 ? ' two-options' : '') +
      (focusPictures ? ' focus-pictures' : '')}>
      {round.options.map(choice => {
        const selected = choice === selection
        const isAnswer = revealed && choice === answer
        const sending = !revealed && !selection && pendingChoice === choice
        const tone = isAnswer ? 'right' : selected ? result ?? 'chosen' : sending ? 'sending' : null
        const mark = tone === 'chosen' ? 'check' : tone && feedback[tone][0]
        const art = <ChoiceContent round={round} choice={choice} mode={room.mode} imageRoot={imageRoot} lamp />
        const confirmed = desk && !revealed && selected && tapped?.attemptId === attemptId && tapped.choice === choice
        const textAnswer = !desk && !round.pictures?.[choice] && (room.mode === 'TRUE_FALSE' ||
          Boolean(round.labels) && room.mode !== 'LISTEN_PICTURE')
        const content = <>{(mark || !textAnswer) && <span className={'tile-badge ' + (tone ?? '')} data-mark={mark || undefined} aria-hidden="true">
          {mark && <Icon name={mark} />}
        </span>}{desk ? <ToyCard picture={round.pictures?.[choice]} word={isAnswer ? answerWord : null}>{art}</ToyCard> : art}</>
        const optionLabel = choiceLabel(round, choice)
        const label = optionLabel + (selected ? ', con đã chọn' : '') + (isAnswer ? ', đáp án đúng' : '')
        const cardClass = [
          'animal-button answer-option-card',
          tone && 'tile-' + tone,
          isAnswer && 'answer-revealed',
          isAnswer && revealAnimation && 'animate-answer',
          tone === 'wrong' && revealAnimation && 'animate-wrong',
        ].filter(Boolean).join(' ')
        return <div className="play-option" key={choice} data-pointer-target={'option:' + choice}
          data-pointer-art={round.pictures?.[choice] || !game ? true : undefined} data-muted={picturePractice && revealed && !selected && !isAnswer || undefined}>
          <button className={cardClass + (revealed ? ' revealed-option' : '')} role={revealed ? 'img' : undefined}
            type="button" aria-label={label} aria-pressed={revealed ? undefined : selected}
              data-pointer-anchor=""
              data-text-answer={textAnswer || undefined}
              data-confirmed={confirmed || undefined}
              disabled={revealed || readOnly || inputLocked || phase !== 'choosing' || Boolean(pendingChoice || selection)}
              onClick={() => {
                if (desk) setTapped({ attemptId, choice })
                choose(choice)
              }}>{content}</button>
          {revealed && <SpeakerButton text={choiceAudioText(round, room.mode, choice)}
            label={'Nghe ' + optionLabel} pointerId={'option:' + choice} />}
        </div>
      })}
    </div>}</Desk>}
    {revealed && !speaking && <section className="answer-card" aria-label="Thẻ đáp án" data-pointer-target="answer-word"
      data-pointer-art={answerPicture || !game ? true : undefined}>
      {listenPicture && classroom && <span className="answer-card-art" aria-hidden="true">
        <Picture picture={answerPicture} imageRoot={imageRoot} />
      </span>}
      {!desk && (!listenPicture || !classroom) && (answerPicture
        ? <Picture picture={answerPicture} imageRoot={imageRoot} lamp limitUpscale={reserveResult} />
        : !game && <Animal animal={answer} className="answer-animal" />)}
      <div className="answer-card-copy">
        {(!desk || listenPicture && classroom) && <strong className="answer-word" lang="en">{answerWord}</strong>}
        {answerMeaning && <p data-pointer-target="answer-meaning">{answerMeaning}</p>}
        {answerPrompt && (!(listenPicture && classroom && showPrompt) || answerPrompt !== prompt) && <p className="answer-example" lang="en" data-pointer-target="answer-example">{answerPrompt}</p>}
      </div>
      <SpeakerButton text={answerWord} label="Nghe từ đúng" pointerId="answer" />
    </section>}
    {!revealed && !questionOnly && readiness?.length > 0 && <ClassAvatars readiness={readiness} speaking={speaking} />}
  </section>
}

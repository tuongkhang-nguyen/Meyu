import React, { useEffect, useRef, useState } from 'react'
import { Icon } from '../art.jsx'
import { useGameAudio } from '../audio.jsx'
import { Picture } from '../play.jsx'
import { cancelSpeech } from '../speech.js'
import { answerCue } from '../student-accessibility.js'

export const raceInstructions = {
  PICTURE_WORD: 'Con nhìn hình và chọn từ nhé!',
  LISTEN_PICTURE: 'Lắng nghe thật kỹ nào!',
  MEANING_WORD: 'Con tìm từ tiếng Anh tương ứng nhé!',
  MISSING_LETTERS: 'Chữ cái nào còn thiếu nhỉ?',
  TRUE_FALSE: 'Câu này đúng hay sai?',
  SENTENCE_FRAME: 'Con chọn từ còn thiếu nhé!',
}

export function RaceQuestion({ type, round, imageRoot, listeningUrl, teacherPrompt, selected, answer, revealed, revealedText, choose, blocked, choiceLocked, chosenMark = true, onListeningChange }) {
  const { hear, muted } = useGameAudio()
  const audio = useRef(null)
  const speaking = useRef(false)
  const listeningRequest = useRef(0)
  const [audioFailed, setAudioFailed] = useState(false)
  const [frame, meaning] = (round.clue ?? '').split('\n', 2)
  const listening = type === 'LISTEN_PICTURE'
  const spelling = type === 'MISSING_LETTERS'
  const showClue = !listening && (round.clue || round.cluePicture)
  const [beforeBlank, afterBlank] = spelling ? frame.split('_') : []
  const letter = revealed ? answer : selected
  const letterResult = revealed ? selected === answer ? 'correct' : 'corrected' : undefined

  useEffect(() => () => {
    if (speaking.current) cancelSpeech()
    if (audio.current) {
      const current = audio.current
      audio.current = null
      current.pause()
      current.removeAttribute('src')
      current.load()
      onListeningChange?.(false)
    }
  }, [onListeningChange])

  function playPrompt() {
    if (!audio.current) {
      const prompt = new Audio(listeningUrl)
      function settled() {
        if (audio.current === prompt && (prompt.paused || prompt.ended || prompt.error)) onListeningChange?.(false)
      }
      for (const event of ['pause', 'ended', 'error']) prompt.addEventListener(event, settled)
      audio.current = prompt
    }
    const current = audio.current
    const request = ++listeningRequest.current
    onListeningChange?.(true)
    if (speaking.current) {
      cancelSpeech()
      speaking.current = false
    }
    if (current.error) current.load()
    if (current.readyState) current.currentTime = 0
    setAudioFailed(false)
    void current.play().catch(error => {
      if (audio.current !== current || request !== listeningRequest.current) return
      onListeningChange?.(false)
      if (error.name !== 'AbortError') setAudioFailed(true)
    })
  }

  function playAnswer() {
    speaking.current = true
    hear(revealedText, () => { speaking.current = false })
    audio.current?.pause()
  }

  return <div className="wr-race-panel-content" data-kind={type}>
    {listening && <div className="wr-audio-clue" data-pointer-target="race-audio">
      {listeningUrl && !muted ? <button type="button" className="button secondary" disabled={blocked && !revealed} onClick={playPrompt}>
        <Icon name="speaker" size={27} /> Nghe từ
      </button> : <span><Icon name="speaker" size={24} /> Nghe từ</span>}
      {teacherPrompt && <details data-pointer-block=""><summary>Từ cô đọc</summary><strong lang="en">{teacherPrompt}</strong></details>}
      {audioFailed && <span role="status">Nghe cô đọc qua Meet.</span>}
    </div>}
    {showClue && <div className="wr-race-clue">
      {round.cluePicture && <div className="wr-clue-picture" data-pointer-target="clue-picture" data-pointer-art="">
        <Picture picture={round.cluePicture} imageRoot={imageRoot} label="Hình gợi ý" />
      </div>}
      {round.clue && <div className="wr-clue-copy" data-pointer-target="clue-text">
        {type === 'SENTENCE_FRAME' && <p>{meaning}</p>}
        {spelling ? <strong className="wr-spelling-word" lang="en">
          <span>{beforeBlank}</span><span className="wr-spelling-slot" data-result={letterResult}
            role={letter ? undefined : 'img'} aria-label={letter ? undefined : 'Chữ cái còn thiếu'}>{letter}</span><span>{afterBlank}</span>
        </strong> : <strong lang={type === 'MEANING_WORD' ? 'vi' : 'en'}>{type === 'TRUE_FALSE' ? `The word is “${frame}”.` : frame}</strong>}
      </div>}
    </div>}
    <div className="wr-answers" data-pointer-board="board:options" role="group" aria-label="Phương án trả lời" style={{ '--wr-option-count': round.options.length }}>
      {round.options.map((option, index) => {
      const cue = answerCue(revealed, selected === option, answer === option)
      const mark = cue?.kind === 'chosen' && !chosenMark ? null : cue
      return <button key={option} type="button" lang={listening ? 'vi' : 'en'}
        data-pointer-target={'option:' + option} data-pointer-art={listening || undefined} aria-pressed={selected === option}
        aria-label={listening ? 'Hình ' + (index + 1) : undefined} aria-description={cue?.description}
        aria-disabled={!choose || blocked || choiceLocked || revealed} data-wrong={revealed && selected === option && answer !== option || undefined}
        data-correct={revealed && answer === option || undefined}
        onClick={() => { if (choose && !blocked && !choiceLocked && !revealed) choose(option) }}>
        {listening ? <Picture picture={round.pictures[option]} imageRoot={imageRoot} label={'Hình ' + (index + 1)} />
          : <><span aria-hidden="true" data-student-answer-cue={mark?.kind}>{mark ? <Icon name={mark.icon} size={16} /> : 'ABCD'[index]}</span>{round.labels?.[option] ?? (type === 'TRUE_FALSE' ? option === 'true' ? 'True' : 'False' : option)}</>}
        {listening && mark && <span className="student-answer-mark" data-cue={mark.kind} aria-hidden="true"><Icon name={mark.icon} size={18} /></span>}
      </button>})}
    </div>
    {revealed && revealedText && <div className="wr-race-reveal" data-pointer-target="answer-word">
      <strong lang="en">{revealedText}</strong>
      {choose && !muted && <button type="button" className="button quiet" onClick={playAnswer} aria-label="Nghe đáp án">
        <Icon name="speaker" size={21} />
      </button>}
    </div>}
  </div>
}

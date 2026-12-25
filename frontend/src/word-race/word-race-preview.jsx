import React, { useEffect, useState } from 'react'
import { avatarCategories, avatarName, Icon } from '../art.jsx'
import { useGameAudio } from '../audio.jsx'
import { BrandIdentity } from '../brand.jsx'
import { gamesPath, studyPath } from '../curriculum-data.js'
import { QuestMascot } from '../mascot.jsx'
import { RewardMedal } from '../reward-art.jsx'
import { cancelSpeech, isSpeechSupported } from '../speech.js'
import { useWebsiteBranding } from '../website.jsx'
import { raceMusicPhase, useRaceMusic } from './race-audio.js'
import { useSoundSettings } from '../sound-settings.js'
import { RaceScene } from './race-scene.jsx'
import './word-race.css'

const demoQuestions = [
  { clue: 'đám mây', options: ['Sun', 'Cloud', 'Tree'], answer: 'Cloud' },
  { clue: 'cái cây', options: ['Tree', 'Flower', 'Grass'], answer: 'Tree' },
  { clue: 'bông hoa', options: ['Cloud', 'Grass', 'Flower'], answer: 'Flower' },
  { clue: 'mặt trời', options: ['Tree', 'Sun', 'Cloud'], answer: 'Sun' },
]
const coachLines = {
  waiting: ['happy', 'Ready to race?'],
  countdown: ['excited', 'Here we go!'],
  playing: ['happy', 'Pick a word!'],
  correct: ['thumbs-up', 'Great job!'],
  effort: ['encouraging', 'Try again!'],
  complete: ['celebrating', 'You did it!'],
}
const countdownSteps = [3, 2, 1, 'go']

function RaceCoach({ feedback }) {
  const [expression, message] = coachLines[feedback]
  return <QuestMascot variant="inline" className="wr-coach" expression={expression} animation="none" speechBubble={false} alt="">
    <span className="wr-coach-role" lang="en">Race Coach</span>
    <strong role="status" lang="en">{message}</strong>
  </QuestMascot>
}

function RaceHud({ progress, combo, finished }) {
  const percent = Math.round(progress * 100)
  return <div className="wr-hud" role="group" aria-label="Tiến độ và phần thưởng">
    <div className="wr-progress-block">
      <span><span>Đường đua</span><strong>{percent}%</strong></span>
      <div className="wr-progress" role="progressbar" aria-label="Tiến độ đường đua" aria-valuenow={percent}>
        <span style={{ inlineSize: `${percent}%` }} />
      </div>
    </div>
    {combo >= 3 && !finished && <span className="wr-hud-combo" aria-label={`Combo ${combo}`}>×{combo}</span>}
    <span className="wr-stars" role="img" aria-label="0 sao chơi thử">
      <RewardMedal kind={finished ? 'trophy' : 'star'} /><strong>0</strong>
    </span>
  </div>
}

export function WordRacePreview({ musicSource }) {
  const { reduceMotion, name, logoUrl } = useWebsiteBranding()
  const { hear, muted } = useGameAudio()
  const { music: musicEnabled } = useSoundSettings()
  const [avatar, setAvatar] = useState('rabbit')
  const [resetKey, setResetKey] = useState(0)
  const [progress, setProgress] = useState(0)
  const [combo, setCombo] = useState(0)
  const [countdown, setCountdown] = useState(null)
  const [started, setStarted] = useState(false)
  const [moving, setMoving] = useState(false)
  const [finished, setFinished] = useState(false)
  const [questionIndex, setQuestionIndex] = useState(0)
  const [feedback, setFeedback] = useState('waiting')
  const [wrongChoice, setWrongChoice] = useState(null)
  const [learningAudioActive, setLearningAudioActive] = useState(false)
  const [motionPhase, setMotionPhase] = useState()
  const music = useRaceMusic({
    enabled: !muted && musicEnabled, manual: true, source: musicSource,
    phase: raceMusicPhase(motionPhase, countdown, finished),
  })
  const question = demoQuestions[questionIndex % demoQuestions.length]
  const canDrive = started && countdown == null && !moving && !finished

  useEffect(() => {
    if (countdown == null) return
    const timer = setTimeout(() => {
      if (countdown === 'go') {
        setCountdown(null)
        setFeedback('playing')
        return
      }
      const next = countdownSteps[countdownSteps.indexOf(countdown) + 1]
      setCountdown(next)
      if (next === 'go') {
        setStarted(true)
      }
    }, countdown === 'go' ? 740 : 770)
    return () => clearTimeout(timer)
  }, [countdown])

  useEffect(() => () => cancelSpeech(), [])

  function reset() {
    cancelSpeech()
    setLearningAudioActive(false)
    setResetKey(value => value + 1)
    setProgress(0)
    setCombo(0)
    setCountdown(null)
    setStarted(false)
    setMoving(false)
    setFinished(false)
    setQuestionIndex(0)
    setFeedback('waiting')
    setWrongChoice(null)
  }

  function drive(nextProgress, nextCombo) {
    if (!canDrive) return
    setWrongChoice(null)
    setFeedback('correct')
    setCombo(nextCombo)
    setMoving(true)
    setProgress(nextProgress)
  }

  function advance(tier = 0) {
    drive(Math.min(1, (Math.round(progress * 100) + 17) / 100), tier)
  }

  function wrong(choice = null) {
    setWrongChoice(choice)
    setCombo(0)
    setFeedback('effort')
  }

  function onSettled(target) {
    setMoving(false)
    if (target > 0) {
      cancelSpeech()
      setLearningAudioActive(false)
    }
    if (target === 1) {
      setFinished(true)
      setFeedback('complete')
    } else if (target > 0) {
      setQuestionIndex(index => index + 1)
    }
  }

  return <main className="wr-preview">
    <div className="wr-preview-inner">
      <header className="wr-header">
        <div className="wr-brand">
          <a href={gamesPath} data-restore-scroll className="wr-back" aria-label="Quay lại danh sách trò chơi" title="Quay lại danh sách trò chơi"><Icon name="arrow" /></a>
          <div className="brand wr-preview-brand"><BrandIdentity name={name} logoUrl={logoUrl} /></div>
          <div><p>Bản chơi thử</p><h1 lang="en">Word Race</h1></div>
        </div>
        <div className="wr-header-actions">
          <a className="button primary" href={studyPath({ game: 'WORD_RACE', source: 'curriculum' })}>Chọn giáo trình / Unit</a>
          <RaceHud progress={progress} combo={combo} finished={finished} />
        </div>
      </header>

      <div className="wr-student">
        <RaceScene {...{ avatar, progress, combo, countdown, resetKey, reduceMotion, onSettled }} onPhaseChange={setMotionPhase} ready={countdown != null} />
        <section className="wr-question" aria-labelledby="wr-question-title">
          <div className="wr-question-top">
            <div>
              <p className="wr-question-label">Câu hỏi mẫu</p>
              <h2 id="wr-question-title">{finished ? 'Về đích rồi!' : <>Từ nào có nghĩa là <em>“{question.clue}”</em>?</>}</h2>
            </div>
            <RaceCoach feedback={feedback} />
          </div>
          {finished ? <p className="wr-question-finish">Chọn <strong>Chơi lại</strong> để trở về vạch xuất phát.</p> :
            <div className="wr-answers" role="group" aria-label="Chọn từ tiếng Anh">
              {question.options.map((option, index) => <button key={option} type="button" lang="en"
                disabled={moving || countdown != null || !started} data-wrong={wrongChoice === option || undefined}
                onClick={() => option === question.answer ? advance() : wrong(option)}>
                <span aria-hidden="true">{'ABC'[index]}</span>{option}
              </button>)}
            </div>}
        </section>
      </div>

      <section className="wr-controls" aria-labelledby="wr-controls-title">
        <div className="wr-controls-top">
          <h2 id="wr-controls-title">Điều khiển chơi thử</h2>
          <label className="wr-avatar"><span>Nhân vật</span>
            <select value={avatar} onChange={event => setAvatar(event.target.value)}>
              {avatarCategories.map(({ name, ids, characters }) => <optgroup key={name} label={name}>
                {(ids ?? Object.keys(characters)).map(id => <option key={id} value={id}>{avatarName(id)}</option>)}
              </optgroup>)}
            </select>
          </label>
        </div>
        <div className="wr-control-actions">
          <button type="button" className="wr-start-button" disabled={started || countdown != null} onClick={() => {
            setFeedback('countdown')
            setCountdown(3)
          }}><Icon name="arrow" size={16} /> Xuất phát</button>
          <button type="button" disabled={!canDrive} onClick={() => advance()}>Tiến lên</button>
          <button type="button" disabled={!canDrive} onClick={() => wrong()}>Trả lời sai</button>
          {[3, 5, 10].map(tier => <button type="button" key={tier} data-boost={tier} disabled={!canDrive}
            onClick={() => advance(tier)}>Nitro ×{tier}</button>)}
          <button type="button" disabled={!canDrive} onClick={() => drive(1, 0)}>Về đích</button>
          <button type="button" onClick={reset}><Icon name="retry" size={15} /> Chơi lại</button>
          {!muted && !finished && isSpeechSupported() && <button type="button" disabled={learningAudioActive} onClick={() => {
            setLearningAudioActive(true)
            hear(question.answer, () => setLearningAudioActive(false))
          }}><Icon name="speaker" size={15} /> Nghe từ mẫu</button>}
          {music.allowed && <button type="button" aria-pressed={music.requested} onClick={music.toggle}>Nghe thử nhạc nền</button>}
        </div>
        {music.unavailable && <p role="status">Chưa phát được nhạc nền Green Valley.</p>}
      </section>
    </div>
  </main>
}

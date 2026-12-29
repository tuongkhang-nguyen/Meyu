import { base } from '../base.js'
import React, { useEffect, useId, useState } from 'react'
import { QuestMascot } from '../mascot.jsx'
import { RewardMedal } from '../reward-art.jsx'
import { RaceQuestion, raceInstructions } from './race-question.jsx'
import { raceTypes } from './race-options.jsx'
import { createFeedbackLines } from '../mascot-dialogue.js'
import { RaceScene } from './race-scene.jsx'
import { raceMusicPhase, useRaceMusic } from './race-audio.js'
import { useSoundSettings } from '../sound-settings.js'
import { useGameAudio } from '../audio.jsx'
import './word-race.css'

export function useRaceCountdown(timing) {
  const [cue, setCue] = useState({ timing: null, value: null })
  useEffect(() => {
    if (!timing) return
    const started = performance.now()
    const remaining = timing.choicesOpenAt - timing.serverTime
    let timer
    function tick() {
      const left = remaining - (performance.now() - started)
      const value = left > 1540 ? 3 : left > 770 ? 2 : left > 0 ? 1 : left > -740 && remaining > 0 ? 'go' : null
      setCue({ timing, value })
      if (value != null) {
        const boundary = value === 3 ? 1540 : value === 2 ? 770 : value === 1 ? 0 : -740
        timer = setTimeout(tick, Math.max(1, left - boundary))
      }
    }
    tick()
    return () => clearTimeout(timer)
  }, [timing])
  if (!timing) return null
  if (cue.timing === timing) return cue.value
  const left = timing.choicesOpenAt - timing.serverTime
  return left > 1540 ? 3 : left > 770 ? 2 : left > 0 ? 1 : null
}

const feedbackLine = createFeedbackLines()

const messages = {
  start: ['excited', 'Ready, set, go!'],
  answering: ['happy', 'Con tìm nhiên liệu cho xe nhé!'],
  correct: ['thumbs-up', 'Great job! Xe chạy tiếp nào!'],
  incorrect: ['encouraging', 'Cùng cô xem lại đáp án nhé!'],
  nitro: ['excited', 'Wow! Nitro Boost!'],
  near: ['happy', 'Almost there!'],
  complete: ['celebrating', 'You did it!'],
  partial: ['thumbs-up', 'Con đã đi được một đoạn đường rồi!'],
}

export function RaceGameplay({ view, connected, choose, pendingChoice, liveReveal, countdown: teacherCue, titleRef }) {
  const { room, round } = view
  const { race } = room
  const titleId = useId()
  const teacher = view.role === 'teacher'
  const { muted } = useGameAudio()
  const { music: musicEnabled } = useSoundSettings()
  const [motionPhase, setMotionPhase] = useState('idle')
  const [listening, setListening] = useState(false)
  const pupil = teacher ? (view.players.find(player => player.id === race.pupilId) ?? view.players[0]) : view
  const rewards = pupil?.rewards
  const finished = room.state === 'FINISHED'
  const revealed = room.state === 'ROUND_REVEALED'
  const progress = race.progress
  const combo = rewards?.combo ?? 0
  const live = connected && revealed && liveReveal?.visible && liveReveal.attemptId === round.attemptId
  const [snapshot, setSnapshot] = useState(() => ({ progress, connected, reset: 0 }))
  if (snapshot.progress !== progress || snapshot.connected !== connected) {
    const sync = snapshot.connected !== connected || (snapshot.progress !== progress && (!live || progress < snapshot.progress))
    setSnapshot({ progress, connected, reset: snapshot.reset + Number(sync) })
  }
  const childCue = useRaceCountdown(!teacher && choose && round?.number === 1 ? room.timing : null)
  const countdown = teacher ? teacherCue : childCue
  useRaceMusic({
    enabled: !teacher && Boolean(choose) && !muted && musicEnabled,
    phase: raceMusicPhase(motionPhase, countdown, finished || motionPhase === 'finished'),
    teacherSpeaking: room.teacherSpeaking,
    listening,
  })
  const selected = pendingChoice ?? pupil?.selection
  const percent = Math.round(progress * 100)
  const mood = finished ? race.complete ? 'complete' : 'partial' : countdown ? 'start'
    : revealed ? pupil?.correct ? combo >= 3 ? 'nitro' : 'correct' : 'incorrect'
      : progress >= .8 ? 'near' : 'answering'
  const [expression, reaction] = messages[mood]
  const type = race.questionType
  const dialogue = !connected ? 'Mình chờ kết nối lại nhé!' : room.teacherSpeaking ? 'Cô đang nói, con nghe nhé!'
    : mood === 'answering' ? raceInstructions[type] ?? reaction : reaction
  const line = connected && !room.teacherSpeaking
    ? feedbackLine('race-' + mood, finished ? room.gameId : round?.attemptId, { name: pupil?.name }) : null
  const coachAnimation = { start: 'bounce', correct: 'bounce', incorrect: 'fade', nitro: 'bounce', complete: 'celebrate' }[mood]
  const heading = teacher ? 'teacher-stage-title' : titleId

  return <div className="wr-live" data-race-finished={finished || undefined} data-race-teacher={teacher || undefined}>
    <div className="wr-live-top">
      <span>{finished ? 'Kết quả' : `Câu ${round.number} / ${room.totalRounds}`}</span>
      <div className="wr-hud" role="group" aria-label="Tiến độ và phần thưởng">
        <div className="wr-progress-block">
          <span><span>Đường đua</span><strong>{percent}%</strong></span>
          <div className="wr-progress" role="progressbar" aria-label="Quãng đường đã đi" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <span style={{ inlineSize: `${percent}%` }} />
          </div>
        </div>
        {combo >= 2 && <span className="wr-hud-combo">Combo ×{combo}</span>}
        {rewards && <span className="wr-stars"><RewardMedal /><strong>{rewards.gameStars}</strong> sao</span>}
        {rewards && <span className="wr-stars wr-session-stars"><strong>{rewards.sessionStars}</strong> sao buổi học</span>}
      </div>
    </div>
    <div className="wr-student">
      <RaceScene avatar={pupil?.avatar} progress={progress} combo={live ? combo : 0}
        resetKey={snapshot.reset} countdown={countdown} ready={Boolean(countdown && countdown !== 'go')}
        onPhaseChange={choose ? setMotionPhase : undefined}
        reduceMotion={room.appearance?.reduceMotion} />
      <section className="wr-question wr-live-question" aria-labelledby={heading} data-pointer-board={finished ? undefined : 'board'}>
        <div className="wr-question-top">
          <h2 id={heading} ref={titleRef} tabIndex={teacher ? -1 : undefined}>
            {finished ? race.complete ? 'Race Complete!' : 'Con đã hoàn thành lượt đua!' : raceTypes[type]}
          </h2>
        </div>
        {!teacher && <QuestMascot variant="inline" className="wr-race-coach" expression={expression} animation={coachAnimation}
          animationKey={coachAnimation && (countdown ?? round?.attemptId ?? room.state)} speechBubble={false} alt="">
          <strong role="status">{line ? <><span lang="en">{line.cheer}</span> {line.text}</> : dialogue}</strong>
        </QuestMascot>}
        {finished ? <dl className="wr-summary">
          <div><dt>Quãng đường</dt><dd>{percent}%</dd></div>
          <div><dt>Câu đúng</dt><dd>{race.masteredQuestions.length}/{room.totalRounds}</dd></div>
          <div><dt>Câu cần ôn</dt><dd>{race.reviewQuestions.length + race.unfinishedQuestions.length}</dd></div>
          <div><dt>Sao game</dt><dd>{rewards?.gameStars ?? 0}</dd></div>
          <div><dt>Combo cao nhất</dt><dd>×{rewards?.highestCombo ?? 0}</dd></div>
        </dl> : <RaceQuestion key={round.attemptId} {...{ type, round, selected, revealed, choose }}
          imageRoot={`${base}/api/rooms/${room.code}/images/`} answer={view.answer} revealedText={race.revealedText}
          teacherPrompt={teacher && type === 'LISTEN_PICTURE' ? view.prompt : undefined}
          listeningUrl={choose && type === 'LISTEN_PICTURE' ? `${base}/api/rooms/${room.code}/word-race/audio/${room.gameId}/${round.attemptId}` : undefined}
          onListeningChange={setListening}
          blocked={!connected || Boolean(countdown && countdown !== 'go') || room.teacherSpeaking || Boolean(pendingChoice)} />}
      </section>
    </div>
  </div>
}

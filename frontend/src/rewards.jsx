import React, { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { playRewardChime } from './audio-effects.js'
import { speechBusy } from './speech.js'
import { findSoundEnabled, rewardMotion, wheelSoundEnabled } from './website-preferences.js'
import { ClassroomSidekick } from './teaching-classroom.jsx'
import { counterPoint, RewardMedal } from './reward-art.jsx'
import { rewardMotionTiming, rewardTiming } from './reward-timing.js'
import './rewards.css'

const loadCelebration = () => import('./reward-celebration.jsx').catch(() => ({ default: () => null }))
const RewardParticles = lazy(loadCelebration)

function GameplayProgress({ progress }) {
  if (!progress) return null
  const { label, number, total, completed } = progress
  if (!(total > 0 && number > 0 && number <= total)) return null
  return <div className="gameplay-progress">
    <strong>{label} {number}/{total}</strong>
    <div className="reward-progress" role="progressbar"
      aria-label={label === 'Thẻ' ? 'Tiến độ giới thiệu từ' : 'Tiến độ trò chơi'}
      aria-valuemin={0} aria-valuemax={total} aria-valuenow={completed}
      style={{ '--current-progress': number / total * 100 + '%' }}>
      <span style={{ inlineSize: completed / total * 100 + '%' }} />
    </div>
  </div>
}

export function RewardStrip({ rewards, event, waiting = false, finished = false, mode: gameMode,
  quiet = false, reduceMotion = false, reaction, warm = false, step, dialogue, progress }) {
  const gameCounter = useRef(null)
  const sessionCounter = useRef(null)
  const rewardAnchor = useRef(null)
  const seen = useRef(null)
  const [roll, setRoll] = useState(null)
  const combo = rewards?.combo ?? 0
  const [lastCombo, setLastCombo] = useState(0)
  if (combo >= 2 && lastCombo !== combo) setLastCombo(combo)
  const [visual, setVisual] = useState(null)

  useEffect(() => {
    if (reaction && !quiet && rewardMotion() === 'full') void loadCelebration()
  }, [Boolean(reaction), quiet])

  useLayoutEffect(() => {
    if (!event || !reaction || seen.current === event.id) return
    const motion = rewardMotion()
    const reduced = reduceMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const count = !reduced && motion !== 'off'
    const full = !reduced && motion === 'full'
    const timers = []
    const animations = new Map()
    const plannedFlights = full ? Math.min(4, event.stars) : 0
    const timing = rewardTiming(count ? Math.min(4, event.stars) : 0, Boolean(event.milestone) || event.kind === 'complete')
    let stopChime
    let anchored = false
    const schedule = (task, delay) => timers.push(setTimeout(task, delay))
    const settle = () => {
      timers.forEach(clearTimeout)
      animations.forEach(animation => animation.cancel())
      stopChime?.()
      setRoll(null)
      setVisual(null)
    }
    const frame = requestAnimationFrame(() => {
      seen.current = event.id
      if (document.hidden) { setRoll({ id: event.id, ...event.to }); return }
      const gameAward = !waiting && event.to.gameStars > event.before.gameStars
      const target = gameAward ? gameCounter.current : sessionCounter.current
      setVisual({ id: event.id, full })
      if (count) setRoll({ id: event.id, ...event.before })
      if (full) schedule(() => {
        const origin = counterPoint(rewardAnchor.current)
        const destination = counterPoint(target)
        if (!origin) return
        anchored = true
        setVisual({ id: event.id, full, origin, destination, flights: destination ? plannedFlights : 0,
          confetti: event.kind === 'effort' ? 3 : event.combo >= 10 ? 12 : event.combo >= 5 ? 9 : event.combo >= 3 ? 7 : 6 })
      }, rewardMotionTiming.burst)
      if (count) {
        const steps = Math.min(4, event.stars)
        for (let step = 1; step <= steps; step++) schedule(() => {
          setRoll({ id: event.id,
            gameStars: event.before.gameStars + Math.floor((event.to.gameStars - event.before.gameStars) * step / steps),
            sessionStars: event.before.sessionStars + Math.floor((event.to.sessionStars - event.before.sessionStars) * step / steps),
          })
          for (const medal of [gameAward && gameCounter.current, sessionCounter.current]) {
            const counter = medal?.closest?.('.reward-counter')
            if (!counter?.animate) continue
            animations.get(counter)?.cancel()
            animations.set(counter, counter.animate([
              { transform: 'scale(1)' },
              { transform: 'scale(1.1)', boxShadow: '0 0 15px var(--reward-glow)' },
              { transform: 'scale(1)' },
            ], { duration: rewardMotionTiming.bounce, easing: 'ease-out' }))
          }
        }, timing.arrival + (step - 1) * rewardMotionTiming.stagger)
      }
      schedule(() => {
        const nativeFeedback = ['FIND_OBJECTS', 'LUCKY_WHEEL'].includes(gameMode) && !['teacher', 'complete'].includes(event.kind)
        if (!quiet && !nativeFeedback && (gameMode !== 'FIND_OBJECTS' || findSoundEnabled()) &&
            wheelSoundEnabled() && !document.hidden && !speechBusy()) stopChime = playRewardChime(event.kind, event.milestone)
      }, timing.arrival)
      schedule(settle, timing.duration)
    })
    const onVisibility = () => { if (document.hidden) { seen.current = event.id; cancelAnimationFrame(frame); settle() } }
    const onMove = () => { if (anchored) { anchored = false; settle() } }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      cancelAnimationFrame(frame)
      settle()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [event, waiting, quiet, reduceMotion, gameMode, Boolean(reaction)])

  if (!rewards && !progress) return reaction ? <ClassroomSidekick reaction={reaction} warm={warm} step={step} dialogue={dialogue} /> : null
  const shown = field => {
    if (!event || !reaction || rewards[field] !== event.to[field]) return rewards[field]
    if (roll?.id === event.id) return roll[field]
    return seen.current !== event.id && rewardMotion() !== 'off' && !reduceMotion &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? event.before[field] : rewards[field]
  }
  const active = visual?.id === event?.id && visual ? event : null
  const displayCombo = combo >= 2 ? combo : lastCombo
  const comboTier = displayCombo >= 10 ? 'super' : displayCombo >= 5 ? 'flaming' : displayCombo >= 3 ? 'warm' : 'spark'
  return <>
    <div className="reward-hud" data-finished={finished || undefined}>
      <div className="reward-strip" role="group" aria-label="Sao của con" data-waiting={waiting || undefined}>
        <GameplayProgress progress={progress} />
        {rewards && !waiting && <span className="reward-counter reward-game" role="img" aria-label={rewards.gameStars + ' sao trò chơi'}>
          <span ref={gameCounter} className="reward-counter-medal"><RewardMedal kind={finished ? 'trophy' : 'star'} /></span>
          <span aria-hidden="true"><strong>{shown('gameStars')}</strong> sao trò chơi</span>
        </span>}
        {rewards && <span className="reward-counter reward-session" role="img" aria-label={rewards.sessionStars + ' sao buổi học'}>
          <span ref={sessionCounter} className="reward-counter-medal"><RewardMedal /></span>
          <span aria-hidden="true"><strong>{shown('sessionStars')}</strong> sao buổi học</span>
        </span>}
        {rewards && !waiting && !finished && <span className="reward-combo-slot" aria-hidden={combo < 2 || undefined}>
          <span key={displayCombo} className="reward-combo" data-tier={comboTier} data-visible={combo >= 2 || undefined}
            data-live={visual?.full && active?.combo === combo || undefined}>
            {displayCombo >= 3 && <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M13 2c1 5-3 6-2 9 2-1 3-2 4-4 5 5 6 10 2 13-3 3-10 2-12-2-2-4 0-7 3-10 0 3 1 4 2 4 0-4 3-6 3-10Z" />
              <path d="M13 13c4 3 2 7-1 7-3 0-4-2 1-7Z" />
            </svg>}
            <span>{displayCombo >= 10 ? 'Super Combo' : 'Combo'}</span>{' '}
            <strong className="reward-combo-count">×{displayCombo}</strong>
            <span className="reward-combo-sparks" aria-hidden="true"><i /><i /><i /><i /></span>
          </span>
        </span>}
      </div>
    </div>
    {reaction && <ClassroomSidekick reaction={reaction} event={active} rewardAnchor={rewardAnchor} animate={visual?.full} warm={warm} step={step} dialogue={dialogue} />}
    {active && visual.origin && <Suspense fallback={null}><RewardParticles event={active} visual={visual} /></Suspense>}
  </>
}

export function RewardSummary({ rewards, detailsOnly = false, completed }) {
  if (!rewards) return null
  return <dl className="reward-summary">
    {!detailsOnly && <><div><dt>Sao trò chơi</dt><dd>{rewards.gameStars}</dd></div>
      <div><dt>Điểm học tập</dt><dd>{rewards.score}</dd></div></>}
    <div><dt>Câu đúng</dt><dd>{rewards.correct}/{rewards.evaluated}</dd></div>
    {completed != null && <div><dt>Câu đã hoàn thành</dt><dd>{completed}</dd></div>}
    <div><dt>Combo cao nhất</dt><dd>{rewards.highestCombo}</dd></div>
    {!detailsOnly && <><div><dt>Sao buổi học</dt><dd>{rewards.sessionStars}</dd></div>
      <div><dt>Sao cô thưởng</dt><dd>{rewards.manualStars}</dd></div></>}
  </dl>
}

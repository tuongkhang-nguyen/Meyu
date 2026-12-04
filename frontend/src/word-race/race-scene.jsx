import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CourseMarkers, ParallaxLayers, parallaxLayers } from './race-landscape.jsx'
import { RaceKart } from './race-kart.jsx'
import { RaceCountdown } from './race-countdown.jsx'
import { clampProgress, createRaceMotion } from './race-motion.js'

const motionPreference = '(prefers-reduced-motion: reduce)'

export function RaceScene({ avatar = 'rabbit', progress = 0, combo = 0, ready = false, countdown = null,
  resetKey = 0, reduceMotion = false, onSettled, onPhaseChange }) {
  const scene = useRef(null)
  const motion = useRef(null)
  const settled = useRef(onSettled)
  const [systemReduction, setSystemReduction] = useState(() => window.matchMedia(motionPreference).matches)
  const reduced = reduceMotion || systemReduction
  const target = clampProgress(progress)

  useEffect(() => {
    const preference = window.matchMedia(motionPreference)
    const change = () => setSystemReduction(preference.matches)
    change()
    preference.addEventListener('change', change)
    return () => preference.removeEventListener('change', change)
  }, [])

  useLayoutEffect(() => { settled.current = onSettled }, [onSettled])
  useLayoutEffect(() => {
    const controller = createRaceMotion(scene.current, parallaxLayers, target, result => settled.current?.(result), onPhaseChange)
    motion.current = controller
    return () => controller.dispose()
  }, [resetKey, onPhaseChange])
  useLayoutEffect(() => { motion.current.update(target, combo, ready, reduced) }, [resetKey, target, combo, ready, reduced])

  return <section ref={scene} className="wr-scene" data-pointer-board="board:classic-road" aria-label="Đường đua Green Valley" data-static={reduced || undefined}
    data-start-cue={countdown ?? undefined}>
    <div className="wr-world" aria-hidden="true">
      <ParallaxLayers />
      <CourseMarkers countdown={countdown} />
      <RaceKart avatar={avatar} />
      <div className="wr-speed-lines"><i /><i /><i /><i /><i /><i /></div>
    </div>
    <div className="wr-course-label">
      <svg viewBox="0 0 30 30" aria-hidden="true">
        <path d="M2 25 11 8l6 10 4-7 7 14Z" fill="currentColor" opacity=".28" />
        <path d="m2 25 9-17 6 10 4-7 7 14M8 14l3 2 3-2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="21" cy="6" r="2.4" fill="currentColor" />
      </svg>
      <span lang="en">Green Valley</span>
    </div>
    <RaceCountdown cue={countdown} />
    <div className="wr-scene-status" role="status">
      <div className="wr-finish-status" lang="en"><span>Great race!</span><strong>Finish!</strong></div>
    </div>
  </section>
}

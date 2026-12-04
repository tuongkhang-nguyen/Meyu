import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { connectMusic } from '../audio-effects.js'
import { watchSpeechActivity } from '../speech.js'
import { gameMusicEnabled } from '../website-preferences.js'

export const greenValleyMusic = '/audio/word-race/green-valley.mp3'
const levels = { countdown: .35, answering: .12, driving: .30, nitro: .40, finish: .35, summary: .10 }
const mixLevel = .25
const transition = .32

export function raceMusicPhase(motion, countdown, finished) {
  if (countdown) return 'countdown'
  if (motion === 'finishing') return 'finish'
  if (motion === 'nitro') return 'nitro'
  if (['accelerating', 'driving', 'decelerating'].includes(motion)) return 'driving'
  return finished ? 'summary' : 'answering'
}

export function startRaceMusic(source, initial, unavailable) {
  const player = new Audio()
  player.loop = true
  player.preload = 'none'
  let graph
  try { graph = connectMusic(player) } catch { return null }
  if (!graph) return null
  const { audio, gain, disconnect } = graph
  let settings = initial
  let speaking = false
  let failed = false
  let pending = null
  let ramp = { start: 0, end: 0, at: audio.currentTime }

  function update(next = settings, immediate = false) {
    settings = next
    const level = levels[settings.phase] ?? levels.answering
    const target = document.hidden ? 0 : Math.min(level, settings.teacherSpeaking ? .01 : 1,
      speaking || settings.listening ? 0 : 1) * mixLevel
    if (!immediate && target === ramp.end) return
    const at = audio.currentTime
    const fraction = Math.min(1, (at - ramp.at) / transition)
    const start = immediate ? target : ramp.start + (ramp.end - ramp.start) * fraction
    gain.cancelScheduledValues(at)
    gain.setValueAtTime(start, at)
    if (!immediate) gain.linearRampToValueAtTime(target, at + transition)
    ramp = { start, end: target, at }
  }

  function fail() {
    if (failed) return
    failed = true
    player.pause()
    unavailable()
  }

  function play(gesture = false) {
    if (failed || document.hidden) return
    if (gesture && audio.state !== 'running') void audio.resume().catch(() => {})
    if (!player.paused || pending) return
    const attempt = pending = player.play()
    void attempt.catch(error => {
      if (pending === attempt && (error.name === 'NotSupportedError' || player.error)) fail()
    }).finally(() => { if (pending === attempt) pending = null })
  }

  function retry(event) {
    if (!event.isTrusted || event.repeat || !event.target.closest?.('button, a, input, select, [role=button]')) return
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return
    play(true)
  }
  function visibility() {
    update(settings, document.hidden)
    if (document.hidden) {
      pending = null
      player.pause()
    } else play()
  }
  const unwatch = watchSpeechActivity(value => {
    speaking = value
    update()
  })
  player.addEventListener('error', fail)
  player.src = source
  document.addEventListener('visibilitychange', visibility)
  document.addEventListener('click', retry, true)
  document.addEventListener('keydown', retry, true)
  return {
    update, play,
    dispose() {
      failed = true
      pending = null
      unwatch()
      document.removeEventListener('visibilitychange', visibility)
      document.removeEventListener('click', retry, true)
      document.removeEventListener('keydown', retry, true)
      player.removeEventListener('error', fail)
      player.pause()
      disconnect()
      player.removeAttribute('src')
      player.load()
    },
  }
}

export function useRaceMusic({ enabled, phase, teacherSpeaking, listening, source = greenValleyMusic, manual = false }) {
  const track = useRef(null)
  const settings = useRef({ phase, teacherSpeaking, listening })
  const [requested, setRequested] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const allowed = enabled && gameMusicEnabled()

  useLayoutEffect(() => {
    settings.current = { phase, teacherSpeaking, listening }
    track.current?.update(settings.current)
  }, [phase, teacherSpeaking, listening])

  useEffect(() => {
    if (allowed && !manual) {
      track.current = startRaceMusic(source, settings.current, () => {})
      track.current?.play()
    }
    return () => {
      track.current?.dispose()
      track.current = null
    }
  }, [allowed, manual, source])

  function toggle() {
    if (!allowed) return
    if (track.current) {
      track.current.dispose()
      track.current = null
      setRequested(false)
    } else {
      setUnavailable(false)
      track.current = startRaceMusic(source, settings.current, () => {
        setUnavailable(true)
        setRequested(false)
      })
      if (!track.current) setUnavailable(true)
      else {
        track.current.play(true)
        setRequested(true)
      }
    }
  }

  return { allowed, requested, unavailable, toggle }
}

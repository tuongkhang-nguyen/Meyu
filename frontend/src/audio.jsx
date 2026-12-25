import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Icon } from './art.jsx'
import { playTone, restoreEffects, unlockEffects, watchEffects } from './audio-effects.js'
import { messageFor } from './room.js'
import { cancelSpeech, isSpeechSupported, prepareSpeechVoices, speak } from './speech.js'

const GameAudio = createContext(null)

export function AudioProvider({ children, muted = false }) {
  const [effects, setEffects] = useState(null)
  useEffect(prepareSpeechVoices, [])
  useEffect(() => watchEffects(setEffects), [])
  useEffect(() => {
    const restore = () => { if (!document.hidden) restoreEffects() }
    document.addEventListener('visibilitychange', restore)
    window.addEventListener('focus', restore)
    window.addEventListener('pagehide', cancelSpeech)
    return () => {
      document.removeEventListener('visibilitychange', restore)
      window.removeEventListener('focus', restore)
      window.removeEventListener('pagehide', cancelSpeech)
    }
  }, [])
  useEffect(() => {
    if (muted) return
    function arm(event) {
      if (event.isTrusted && event.target.closest?.('button, a, input, select, [role=button]')) void unlockEffects()
    }
    document.addEventListener('click', arm, true)
    return () => document.removeEventListener('click', arm, true)
  }, [muted])

  const hear = useCallback((text, onFinish) => {
    speak(text, { onFinish })
  }, [])

  return <GameAudio.Provider value={{ hear, muted }}>
    {!muted && effects === 'blocked' && <button type="button" className="button quiet" onClick={() => void unlockEffects()}>Bấm để bật âm thanh</button>}
    {children}
  </GameAudio.Provider>
}

export function useGameAudio() {
  return useContext(GameAudio)
}

export function SpeakerButton({ text, label, pointerId, meetFallback = false, disabled = false, quickLabel }) {
  const { hear, muted } = useGameAudio()
  const [outcome, setOutcome] = useState(null)
  if (!text || muted) return null
  const supported = isSpeechSupported()
  const result = outcome?.text === text ? outcome.result : null
  const speechFailed = !disabled && ['unavailable', 'blocked'].includes(result)
  const fallback = meetFallback && !disabled && (!supported || speechFailed)
  if (!supported && !fallback) return null
  return <div className={quickLabel ? "speaker-control teacher-quick-audio" : "speaker-control"}>
    {supported && <button type="button" className={quickLabel ? "button secondary teacher-quick-speech" : "speaker-button"} disabled={disabled}
      data-pointer-target={pointerId && 'speaker:' + pointerId}
      aria-label={label} title={label} onClick={event => {
        event.stopPropagation()
        setOutcome(null)
        hear(text, result => setOutcome({ text, result }))
      }}>
      <Icon name="speaker" size={quickLabel ? 18 : 28} />{quickLabel && <span>{quickLabel}</span>}
    </button>}
    {fallback ? <span className="speech-status" role="status">Nghe cô đọc qua Meet</span>
      : (speechFailed || !supported) && <span className="speech-status" role="status">
        {result === 'blocked' ? 'Bấm để bật âm thanh' : messageFor('SPEECH_UNAVAILABLE')}
      </span>}
  </div>
}

export function playTap(frequency = 540, onResult) {
  return playTone(frequency, .1, .055, onResult)
}

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Icon } from './art.jsx'
import { playTone, unlockEffects, watchEffects } from './audio-effects.js'
import { messageFor } from './room.js'
import { isSpeechSupported, speak, watchEnglishVoice } from './speech.js'

const GameAudio = createContext(null)

export function AudioProvider({ children, muted = false }) {
  const [effects, setEffects] = useState(null)
  const [englishVoice, setEnglishVoice] = useState(null)
  useEffect(() => watchEnglishVoice(setEnglishVoice), [])

  useEffect(() => watchEffects(setEffects), [])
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

  return <GameAudio.Provider value={{ englishVoice, hear, muted }}>
    {!muted && effects === 'blocked' && <button type="button" className="button quiet" onClick={() => void unlockEffects()}>Bấm để bật âm thanh</button>}
    {children}
  </GameAudio.Provider>
}

export function useGameAudio() {
  return useContext(GameAudio)
}

export function SpeakerButton({ text, label, pointerId, meetFallback = false, disabled = false }) {
  const { englishVoice, hear, muted } = useGameAudio()
  const [outcome, setOutcome] = useState(null)
  if (!text || muted) return null
  const supported = isSpeechSupported()
  const result = outcome?.text === text ? outcome.result : null
  const speechFailed = !disabled && ['unavailable', 'blocked'].includes(result)
  const fallback = meetFallback && !disabled && (!supported || (englishVoice === false && result !== 'ended') || speechFailed)
  if (!supported && !fallback) return null
  return <div className="speaker-control">
    {supported && <button type="button" className="speaker-button" disabled={disabled}
      data-pointer-target={pointerId && 'speaker:' + pointerId}
      aria-label={label} title={label} onClick={event => {
        event.stopPropagation()
        setOutcome(null)
        hear(text, result => setOutcome({ text, result }))
      }}>
      <Icon name="speaker" size={28} />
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

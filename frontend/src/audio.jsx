import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Icon } from './art.jsx'
import { audioPreference, messageFor, saveAudioPreference } from './room.js'
import { isSfxSupported, playSfx, setSfxEnabled, unlockSfx } from './sfx.js'
import { cancelSpeech, isSpeechSupported, prepareSpeech, speak } from './speech.js'

const GameAudio = createContext(null)

export function AudioProvider({ children }) {
  const [enabled, setEnabled] = useState(audioPreference)
  const activated = useRef(false)

  const activate = useCallback(() => {
    if (!activated.current) prepareSpeech()
    activated.current = true
    unlockSfx()
  }, [])

  useEffect(() => {
    if (!enabled) return
    function onGesture(event) {
      if (event.isTrusted && navigator.userActivation?.hasBeenActive !== false) activate()
    }
    document.addEventListener('click', onGesture, true)
    document.addEventListener('keydown', onGesture, true)
    return () => {
      document.removeEventListener('click', onGesture, true)
      document.removeEventListener('keydown', onGesture, true)
    }
  }, [activate, enabled])

  const hear = useCallback((text, onFinish) => {
    if (enabled && activated.current) speak(text, { onFinish })
  }, [enabled])

  const sound = useCallback((effect, delay) => {
    if (enabled && activated.current) playSfx(effect, delay)
  }, [enabled])

  function toggle() {
    const next = !enabled
    setEnabled(next)
    saveAudioPreference(next)
    setSfxEnabled(next)
    if (next) activate()
    else cancelSpeech()
  }

  return <GameAudio.Provider value={{ enabled, hear, sound, toggle }}>{children}</GameAudio.Provider>
}

export function useGameAudio() {
  return useContext(GameAudio)
}

export function AudioToggle() {
  const { enabled, toggle } = useGameAudio()
  if (!isSpeechSupported() && !isSfxSupported()) return null
  return <button type="button" className="audio-toggle" aria-label="Âm thanh" aria-pressed={enabled}
    title={enabled ? 'Tắt âm thanh' : 'Bật âm thanh'} onClick={toggle}>
    <Icon name={enabled ? 'speaker' : 'muted'} size={26} />
  </button>
}

export function SpeakerButton({ text, label }) {
  const { enabled, hear } = useGameAudio()
  const [failedText, setFailedText] = useState(null)
  if (!text || !isSpeechSupported()) return null
  return <div className="speaker-control">
    <button type="button" className="speaker-button" disabled={!enabled}
      aria-label={label} title={label} onClick={() => {
        setFailedText(null)
        hear(text, result => {
          if (result === 'unavailable') setFailedText(text)
        })
      }}>
      <Icon name="speaker" size={28} />
    </button>
    {enabled && failedText === text && <span className="speech-status" role="status">{messageFor('SPEECH_UNAVAILABLE')}</span>}
  </div>
}

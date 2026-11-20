import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Icon } from './art.jsx'
import { audioPreference, messageFor, saveAudioPreference } from './room.js'
import { cancelSpeech, isSpeechSupported, speak, watchEnglishVoice } from './speech.js'
import { isSfxSupported, playSfx, setSfxEnabled, unlockSfx } from './sfx.js'

const GameAudio = createContext(null)

export function AudioProvider({ children }) {
  const [enabled, setEnabled] = useState(() => {
    const preference = audioPreference()
    setSfxEnabled(preference)
    return preference
  })
  const [englishVoice, setEnglishVoice] = useState(null)
  useEffect(() => watchEnglishVoice(setEnglishVoice), [])

  const hear = useCallback((text, onFinish) => {
    if (enabled) speak(text, { onFinish })
  }, [enabled])

  const startEffects = useCallback(async sound => {
    if (!enabled) return
    await unlockSfx()
    if (sound) playSfx(sound)
  }, [enabled])

  const playEffect = useCallback(sound => {
    if (enabled) playSfx(sound)
  }, [enabled])

  function toggle() {
    const next = !enabled
    setEnabled(next)
    saveAudioPreference(next)
    setSfxEnabled(next)
    if (next) unlockSfx()
    else cancelSpeech()
  }

  return <GameAudio.Provider value={{ enabled, englishVoice, hear, startEffects, playEffect, toggle }}>
    {children}
  </GameAudio.Provider>
}

export function useGameAudio() {
  return useContext(GameAudio)
}

export function AudioToggle({ showText = false, labelWhenMuted = 'Đã tắt' }) {
  const { enabled, toggle } = useGameAudio()
  if (!isSpeechSupported() && !isSfxSupported()) return null
  return <button type="button" className="audio-toggle" aria-label="Âm thanh" aria-pressed={enabled}
    title={enabled ? 'Tắt âm thanh' : 'Bật âm thanh'} onClick={toggle}>
    <Icon name={enabled ? 'speaker' : 'muted'} size={showText ? 23 : 26} />
    {showText && <span aria-hidden="true">{enabled ? 'Âm thanh' : labelWhenMuted}</span>}
  </button>
}

export function SpeakerButton({ text, label, meetFallback = false, disabled = false }) {
  const { enabled, englishVoice, hear } = useGameAudio()
  const [failedText, setFailedText] = useState(null)
  if (!text) return null
  const supported = isSpeechSupported()
  const speechFailed = enabled && !disabled && failedText === text
  const fallback = meetFallback && !disabled && (!supported || englishVoice === false || speechFailed)
  if (!supported && !fallback) return null
  return <div className="speaker-control">
    {supported && <button type="button" className="speaker-button" disabled={!enabled || disabled}
      aria-label={label} title={label} onClick={() => {
        setFailedText(null)
        hear(text, result => {
          if (result === 'unavailable') setFailedText(text)
        })
      }}>
      <Icon name="speaker" size={28} />
    </button>}
    {fallback ? <span className="speech-status" role="status">Nghe cô đọc qua Meet</span>
      : speechFailed && <span className="speech-status" role="status">{messageFor('SPEECH_UNAVAILABLE')}</span>}
  </div>
}

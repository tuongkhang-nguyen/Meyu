import { stopRewardChime } from './audio-effects.js'

const voiceWaitMs = 1200
const maxSpeechAttempts = 3
const voiceErrors = new Set(['voice-unavailable', 'language-unavailable', 'synthesis-unavailable', 'network'])
let activeSpeech
const activityListeners = new Set()

export function watchSpeechActivity(listener) {
  activityListeners.add(listener)
  listener(Boolean(activeSpeech))
  return () => activityListeners.delete(listener)
}

function notifyActivity() {
  activityListeners.forEach(listener => listener(Boolean(activeSpeech)))
}

export const speechBusy = () => Boolean(activeSpeech || globalThis.speechSynthesis?.speaking)

export function isSpeechSupported() {
  return typeof globalThis.speechSynthesis?.speak === 'function' &&
    typeof globalThis.SpeechSynthesisUtterance === 'function'
}

export function prepareSpeechVoices() {
  if (isSpeechSupported()) globalThis.speechSynthesis.getVoices?.()
}

export function cancelSpeech() {
  if (!activeSpeech) return
  finishSpeech(activeSpeech, null, true)
}

function finishSpeech(request, result, stop = false) {
  if (activeSpeech !== request) return
  activeSpeech = null
  clearTimeout(request.timer)
  request.stopWatching?.()
  if (stop) request.synth.cancel?.()
  notifyActivity()
  if (result) request.onFinish?.(result)
}

const normalizeLocale = (locale = '') => locale.toLowerCase().replaceAll('_', '-')
const languageOf = locale => normalizeLocale(locale).split('-')[0]

function voiceKey(voice) {
  return voice && (voice.voiceURI || [voice.name, voice.lang, voice.localService].join('|'))
}

export function speak(text, { lang = 'en-US', rate = .85, voiceURI, onFinish } = {}) {
  if (!isSpeechSupported() || !text?.trim()) {
    onFinish?.('unavailable')
    return
  }
  stopRewardChime()
  cancelSpeech()
  const synth = globalThis.speechSynthesis
  const request = { synth, onFinish, utterance: null }
  const tried = new Set()
  activeSpeech = request
  notifyActivity()

  function nextVoice() {
    const matching = (synth.getVoices?.() ?? []).filter(voice =>
      languageOf(voice.lang) === languageOf(lang) && !tried.has(voiceKey(voice)))
    const local = matching.filter(voice => voice.localService)
    const exact = voices => voices.find(voice => normalizeLocale(voice.lang) === normalizeLocale(lang))
    return matching.find(voice => voiceURI && voice.voiceURI === voiceURI) ??
      exact(local) ?? local[0] ?? exact(matching) ?? matching[0]
  }

  function retry(waitForVoices = true) {
    if (activeSpeech !== request) return
    clearTimeout(request.timer)
    request.stopWatching?.()
    try {
      if (tried.size < maxSpeechAttempts) {
        const voice = nextVoice()
        if (voice || !tried.has(undefined)) {
          start(voice)
          return
        }
        if (waitForVoices && synth.addEventListener) {
          const onVoices = () => { if (activeSpeech === request && nextVoice()) retry(false) }
          synth.addEventListener('voiceschanged', onVoices)
          request.stopWatching = () => synth.removeEventListener?.('voiceschanged', onVoices)
          request.timer = setTimeout(() => retry(false), voiceWaitMs)
          return
        }
      }
    } catch {
      finishSpeech(request, 'unavailable', true)
      return
    }
    finishSpeech(request, 'unavailable')
  }

  function start(voice) {
    tried.add(voiceKey(voice))
    const utterance = new globalThis.SpeechSynthesisUtterance(text.trim())
    const current = () => activeSpeech === request && request.utterance === utterance
    let started = false
    request.utterance = utterance
    if (voice) utterance.voice = voice
    utterance.lang = (voice?.lang || lang).replaceAll('_', '-')
    utterance.rate = Number.isFinite(rate) ? Math.max(.1, Math.min(10, rate)) : .85
    utterance.pitch = 1
    utterance.volume = 1
    utterance.onstart = () => {
      if (!current()) return
      started = true
      clearTimeout(request.timer)
      request.timer = setTimeout(() => finishSpeech(request, 'unavailable', true), Math.max(15000, text.length * 350))
    }
    utterance.onend = () => { if (current()) finishSpeech(request, 'ended') }
    utterance.onerror = event => {
      if (!current()) return
      request.utterance = null
      if (!started && voiceErrors.has(event?.error)) retry()
      else finishSpeech(request, event?.error === 'not-allowed' ? 'blocked' : 'unavailable')
    }
    request.timer = setTimeout(() => {
      if (!current()) return
      request.utterance = null
      synth.cancel?.()
      retry(false)
    }, 6000)
    synth.speak(utterance)
  }

  try {
    if (synth.pending || synth.speaking) synth.cancel?.()
    if (synth.paused) synth.resume?.()
    start(nextVoice())
  } catch {
    finishSpeech(request, 'unavailable', true)
  }
}

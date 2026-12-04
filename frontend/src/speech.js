import { stopRewardChime } from './audio-effects.js'

const voiceWaitMs = 1200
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

export function cancelSpeech() {
  if (!activeSpeech) return
  const { synth, timer } = activeSpeech
  activeSpeech = null
  clearTimeout(timer)
  synth.cancel?.()
  notifyActivity()
}

function finishSpeech(request, result, stop = false) {
  if (activeSpeech !== request) return
  clearTimeout(request.timer)
  activeSpeech = null
  if (stop) request.synth.cancel?.()
  notifyActivity()
  request.onFinish?.(result)
}

const normalizeLocale = (locale = '') => locale.toLowerCase().replaceAll('_', '-')
const languageOf = locale => normalizeLocale(locale).split('-')[0]

export function watchEnglishVoice(onChange) {
  if (!isSpeechSupported()) {
    onChange(false)
    return
  }
  const synth = globalThis.speechSynthesis
  let settled = false
  function check() {
    const available = (synth.getVoices?.() ?? []).some(voice => languageOf(voice.lang) === 'en')
    if (available || settled) onChange(available)
  }
  const timer = setTimeout(() => { settled = true; check() }, voiceWaitMs)
  synth.addEventListener?.('voiceschanged', check)
  check()
  return () => {
    clearTimeout(timer)
    synth.removeEventListener?.('voiceschanged', check)
  }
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
  activeSpeech = request
  notifyActivity()
  function start(voice) {
    const utterance = new globalThis.SpeechSynthesisUtterance(text.trim())
    const current = () => activeSpeech === request && request.utterance === utterance
    request.utterance = utterance
    if (voice) utterance.voice = voice
    utterance.lang = (voice?.lang || lang).replaceAll('_', '-')
    utterance.rate = Number.isFinite(rate) ? Math.max(.1, Math.min(10, rate)) : .85
    utterance.pitch = 1
    utterance.volume = 1
    utterance.onstart = () => {
      if (!current()) return
      clearTimeout(request.timer)
      request.timer = setTimeout(() => finishSpeech(request, 'unavailable', true), Math.max(15000, text.length * 350))
    }
    utterance.onend = () => { if (current()) finishSpeech(request, 'ended') }
    utterance.onerror = event => {
      if (!current()) return
      if (voice && ['voice-unavailable', 'language-unavailable', 'synthesis-unavailable', 'network'].includes(event?.error)) {
        try { start() } catch { finishSpeech(request, 'unavailable') }
      } else finishSpeech(request, event?.error === 'not-allowed' ? 'blocked' : 'unavailable')
    }
    clearTimeout(request.timer)
    request.timer = setTimeout(() => finishSpeech(request, 'unavailable', true), 6000)
    synth.speak(utterance)
  }

  try {
    if (synth.paused) synth.resume?.()
    const matching = (synth.getVoices?.() ?? []).filter(voice => languageOf(voice.lang) === languageOf(lang))
    const exact = matching.filter(voice => normalizeLocale(voice.lang) === normalizeLocale(lang))
    const voice = matching.find(candidate => voiceURI && candidate.voiceURI === voiceURI) ??
      exact.find(candidate => candidate.localService) ?? exact[0] ??
      matching.find(candidate => candidate.localService) ?? matching[0]
    start(voice)
  } catch {
    finishSpeech(request, 'unavailable')
  }
}

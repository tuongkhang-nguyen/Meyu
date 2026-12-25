import { stopRewardChime } from './audio-effects.js'

const voiceWaitMs = 1200
const maxSpeechAttempts = 3
const voiceErrors = new Set(['voice-unavailable', 'language-unavailable', 'synthesis-unavailable', 'network'])
// Safari stops the native voice asynchronously; speaking again at once can drop or cut off the new word.
const safariStopGapMs = 150
const safariGlitchMs = 250
const isSafariEngine = () => /apple/i.test(globalThis.navigator?.vendor ?? '')
// macOS lists sound-effect and robotic voices (Albert, Bad News, Bubbles...) as ordinary en-US voices.
const unsuitableNames = new Set(['albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos', 'deranged', 'eddy',
  'flo', 'fred', 'good news', 'grandma', 'grandpa', 'hysterical', 'jester', 'junior', 'kathy', 'organ', 'pipe organ',
  'ralph', 'reed', 'rocko', 'sandy', 'shelley', 'superstar', 'trinoids', 'whisper', 'wobble', 'zarvox'])
let stoppedAt = -Infinity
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
  if (stop) stopEngine(request.synth)
  notifyActivity()
  if (result) request.onFinish?.(result)
}

function stopEngine(synth) {
  stoppedAt = performance.now()
  synth.cancel?.()
}

const normalizeLocale = (locale = '') => locale.toLowerCase().replaceAll('_', '-')
const languageOf = locale => normalizeLocale(locale).split('-')[0]

function voiceKey(voice) {
  return voice && (voice.voiceURI || [voice.name, voice.lang, voice.localService].join('|'))
}

function isUnsuitable(voice) {
  const name = (voice.name ?? '').replace(/\s*\(.*$/, '').trim().toLowerCase()
  return unsuitableNames.has(name) || /eloquence/i.test(voice.voiceURI ?? '')
}

function voiceQuality(voice) {
  if (/premium|enhanced/i.test(voice.name + ' ' + voice.voiceURI)) return 3
  if (/^samantha\b/i.test(voice.name ?? '')) return 2
  return voice.default ? 1 : 0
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
    const available = (synth.getVoices?.() ?? []).filter(voice =>
      languageOf(voice.lang) === languageOf(lang) && !tried.has(voiceKey(voice)))
    const suitable = available.filter(voice => !isUnsuitable(voice))
    const matching = (suitable.length ? suitable : available).sort((a, b) => voiceQuality(b) - voiceQuality(a))
    const local = matching.filter(voice => voice.localService)
    const exact = voices => voices.find(voice => normalizeLocale(voice.lang) === normalizeLocale(lang))
    return available.find(voice => voiceURI && voice.voiceURI === voiceURI) ??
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
    const wait = isSafariEngine() ? stoppedAt + safariStopGapMs - performance.now() : 0
    if (wait <= 0) {
      utter(voice)
      return
    }
    request.timer = setTimeout(() => {
      if (activeSpeech !== request) return
      try { utter(voice) } catch { finishSpeech(request, 'unavailable', true) }
    }, wait)
  }

  function utter(voice) {
    const spokenAt = performance.now()
    const utterance = new globalThis.SpeechSynthesisUtterance(text.trim())
    const current = () => activeSpeech === request && request.utterance === utterance
    let started = false
    // A late stop from the previous word can reach this utterance before it starts. Say it again once.
    const recovered = () => {
      if (started || request.recovered || !isSafariEngine() || performance.now() - spokenAt > safariGlitchMs) return false
      request.recovered = true
      request.utterance = null
      clearTimeout(request.timer)
      stoppedAt = performance.now()
      start(voice)
      return true
    }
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
    utterance.onend = () => { if (current() && !recovered()) finishSpeech(request, 'ended') }
    utterance.onerror = event => {
      if (!current()) return
      if (['canceled', 'interrupted'].includes(event?.error) && recovered()) return
      request.utterance = null
      if (!started && voiceErrors.has(event?.error)) retry()
      else finishSpeech(request, event?.error === 'not-allowed' ? 'blocked' : 'unavailable')
    }
    request.timer = setTimeout(() => {
      if (!current()) return
      request.utterance = null
      stopEngine(synth)
      retry(false)
    }, 6000)
    synth.speak(utterance)
  }

  try {
    if (synth.pending || synth.speaking) stopEngine(synth)
    if (synth.paused) synth.resume?.()
    start(nextVoice())
  } catch {
    finishSpeech(request, 'unavailable', true)
  }
}

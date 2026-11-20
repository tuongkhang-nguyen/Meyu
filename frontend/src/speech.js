const voiceWaitMs = 1200
let voiceSource
let voices = []
let activeSpeech

export function isSpeechSupported() {
  return typeof globalThis.speechSynthesis?.speak === 'function' &&
    typeof globalThis.SpeechSynthesisUtterance === 'function'
}

function refreshVoices() {
  voices = voiceSource?.getVoices?.() ?? []
  if (activeSpeech && !activeSpeech.utterance) startSpeech(activeSpeech)
}

export function prepareSpeech() {
  if (!isSpeechSupported()) return
  const synth = globalThis.speechSynthesis
  if (voiceSource !== synth) {
    voiceSource?.removeEventListener?.('voiceschanged', refreshVoices)
    voiceSource = synth
    synth.addEventListener?.('voiceschanged', refreshVoices)
  }
  refreshVoices()
}

export function cancelSpeech() {
  clearTimeout(activeSpeech?.timer)
  activeSpeech = null
  globalThis.speechSynthesis?.cancel?.()
}

function finishSpeech(request, result) {
  if (activeSpeech !== request) return
  clearTimeout(request.timer)
  activeSpeech = null
  request.onFinish?.(result)
}

function normalizeLocale(locale) {
  return locale.toLowerCase().replaceAll('_', '-')
}

export function watchEnglishVoice(onChange) {
  if (!isSpeechSupported()) {
    onChange(false)
    return
  }
  const synth = globalThis.speechSynthesis
  let settled = false
  function check() {
    const available = (synth.getVoices?.() ?? []).some(voice => normalizeLocale(voice.lang).split('-')[0] === 'en')
    if (available || settled) onChange(available)
  }
  const timer = setTimeout(() => {
    settled = true
    check()
  }, voiceWaitMs)
  synth.addEventListener?.('voiceschanged', check)
  check()
  return () => {
    clearTimeout(timer)
    synth.removeEventListener?.('voiceschanged', check)
  }
}

function startSpeech(request) {
  const locale = normalizeLocale(request.lang)
  const language = locale.split('-')[0]
  const matches = voices.filter(voice => normalizeLocale(voice.lang).split('-')[0] === language)
  const exact = matches.filter(voice => normalizeLocale(voice.lang) === locale)
  const voice = exact.find(candidate => candidate.localService) ?? exact[0] ??
    matches.find(candidate => candidate.localService) ?? matches[0]
  if (!voice) return

  clearTimeout(request.timer)
  const utterance = new globalThis.SpeechSynthesisUtterance(request.text)
  utterance.voice = voice
  utterance.lang = voice.lang.replaceAll('_', '-')
  utterance.rate = request.rate
  utterance.onend = () => finishSpeech(request, 'ended')
  utterance.onerror = () => finishSpeech(request, 'unavailable')
  request.utterance = utterance
  try {
    voiceSource.speak(utterance)
  } catch {
    finishSpeech(request, 'unavailable')
  }
}

export function speak(text, { lang = 'en-US', rate = 0.85, onFinish } = {}) {
  if (!isSpeechSupported() || !text?.trim()) {
    onFinish?.('unavailable')
    return
  }
  cancelSpeech()
  prepareSpeech()
  const request = { text: text.trim(), lang, rate, onFinish }
  activeSpeech = request
  startSpeech(request)
  if (activeSpeech === request && !request.utterance) {
    request.timer = setTimeout(() => finishSpeech(request, 'unavailable'), voiceWaitMs)
  }
}

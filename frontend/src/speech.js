let voiceSource
let voices = []

export function isSpeechSupported() {
  return typeof globalThis.speechSynthesis?.speak === 'function' &&
    typeof globalThis.SpeechSynthesisUtterance === 'function'
}

function refreshVoices() {
  voices = voiceSource?.getVoices?.() ?? []
}

export function prepareSpeech() {
  if (!isSpeechSupported()) return
  const synth = globalThis.speechSynthesis
  if (voiceSource !== synth) {
    voiceSource?.removeEventListener?.('voiceschanged', refreshVoices)
    voiceSource = synth
    synth.addEventListener?.('voiceschanged', refreshVoices)
    refreshVoices()
  } else if (!voices.length) {
    refreshVoices()
  }
}

export function cancelSpeech() {
  globalThis.speechSynthesis?.cancel?.()
}

export function speak(text, { lang = 'en-US', rate = 0.85 } = {}) {
  if (!isSpeechSupported() || !text?.trim()) return
  prepareSpeech()
  const utterance = new globalThis.SpeechSynthesisUtterance(text)
  utterance.lang = lang
  utterance.rate = rate
  const locale = lang.toLowerCase()
  const language = locale.split('-')[0]
  const matches = voices.filter(voice => voice.lang.toLowerCase().split('-')[0] === language)
  const exact = matches.filter(voice => voice.lang.toLowerCase() === locale)
  const voice = exact.find(candidate => candidate.localService) ?? exact[0] ??
    matches.find(candidate => candidate.localService) ?? matches[0]
  if (voice) utterance.voice = voice
  cancelSpeech()
  voiceSource.speak(utterance)
}

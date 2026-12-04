import assert from 'node:assert/strict'
import { test } from 'node:test'
import { choiceAudioText } from '../src/room.js'
import { cancelSpeech, isSpeechSupported, speak, speechBusy } from '../src/speech.js'

test('option audio reads only the word for the requested choice', () => {
  const words = { 1: 'sunny', 2: 'rainy', 3: 'light blue' }
  const round = { options: ['3', '1', '2'], labels: words }
  assert.equal(choiceAudioText(round, 'PICTURE_WORD', '2'), 'rainy')
  assert.equal(choiceAudioText(round, 'MEANING_WORD', '3'), 'light blue')
  const pictures = { ...round, labels: { 1: '☀️' }, choiceWords: words }
  assert.equal(choiceAudioText(pictures, 'LISTEN_PICTURE', '1'), 'sunny')
  assert.equal(choiceAudioText(pictures, 'LISTEN_PICTURE', '2'), 'rainy')
  assert.equal(choiceAudioText({ ...pictures, choiceWords: null }, 'LISTEN_PICTURE', '1'), undefined)
  assert.equal(choiceAudioText({}, 'FARM', 'cow'), 'cow')
})

function mockSpeech(t, initialVoices = []) {
  const synth = new EventTarget()
  const utterances = []
  let voices = initialVoices
  synth.getVoices = () => voices
  synth.cancel = () => {}
  synth.speak = utterance => utterances.push(utterance)
  globalThis.speechSynthesis = synth
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) { this.text = text }
  }
  t.after(() => {
    delete globalThis.speechSynthesis
    delete globalThis.SpeechSynthesisUtterance
  })
  return {
    utterances,
    loadVoices(next) {
      voices = next
      synth.dispatchEvent(new Event('voiceschanged'))
    },
  }
}

test('speech uses browser fallback in the click and reads newly loaded voices on replay', t => {
  const { utterances, loadVoices } = mockSpeech(t)
  speak('sunny')
  assert.equal(utterances[0].voice, undefined)
  assert.equal(utterances[0].lang, 'en-US')
  const local = { lang: 'en-GB', voiceURI: 'gb', localService: true }
  const exact = { lang: 'en-US', localService: true }
  loadVoices([local, exact])
  assert.equal(utterances.length, 1)
  speak('sunny', { voiceURI: 'missing' })
  assert.equal(utterances[1].voice, exact)
  speak('bright', { voiceURI: 'gb' })
  assert.equal(utterances[2].voice, local)
  cancelSpeech()
})

test('speech ignores cancelled requests and reports browser refusal', t => {
  const { utterances } = mockSpeech(t, [{ lang: 'vi-VN' }])
  const results = []
  const onFinish = result => results.push(result)
  speak('duck', { onFinish })
  speak('goose', { onFinish })
  utterances[0].onend()
  assert.equal(utterances[1].voice, undefined)
  utterances[1].onerror({ error: 'not-allowed' })
  speak('duck', { onFinish })
  utterances[2].onerror({ error: 'language-unavailable' })
  assert.deepEqual(results, ['blocked', 'unavailable'])
})

test('manual speech resumes a paused engine and retries a failed selected voice only once', t => {
  const { utterances } = mockSpeech(t, [{ lang: 'en-US', localService: true }])
  const synth = globalThis.speechSynthesis
  synth.paused = true
  synth.resume = () => { synth.paused = false }
  const results = []
  speak('This is a square.', { onFinish: result => results.push(result) })
  assert.equal(synth.paused, false)
  utterances[0].onerror({ error: 'voice-unavailable' })
  assert.equal(utterances[1].text, 'This is a square.')
  assert.equal(utterances[1].voice, undefined)
  utterances[0].onend()
  assert.equal(speechBusy(), true)
  utterances[1].onend()
  assert.deepEqual(results, ['ended'])
})

test('suspended effects recover from a refused resume and share the context', async t => {
  const { unlockEffects, playTone, playRewardChime } = await import('../src/audio-effects.js')
  const notes = []
  let created = 0
  let stops = 0
  let allowed = false
  globalThis.AudioContext = class {
    state = 'suspended'
    constructor() { created++ }
    async resume() {
      if (!allowed) throw new Error('Audio is blocked')
      this.state = 'running'
    }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} } }
    createOscillator() { return { frequency: {}, connect() {}, disconnect() {}, stop() { stops++ }, start() { notes.push(this.frequency.value) } } }
  }
  t.after(() => { delete globalThis.AudioContext })
  assert.equal(await unlockEffects(), 'blocked')
  allowed = true
  assert.equal(await unlockEffects(), 'ready')
  mockSpeech(t)
  const reward = playRewardChime('correct')
  assert.equal(typeof reward, 'function')
  const before = stops
  speak('listen first')
  assert.equal(speechBusy(), true)
  assert.equal(stops, before + 1)
  cancelSpeech()
  assert.equal(speechBusy(), false)
  playTone(740)
  assert.equal(playRewardChime('teacher'), undefined)
  playTone(330)
  assert.equal(created, 1)
  assert.deepEqual(notes, [660, 740, 330])
})

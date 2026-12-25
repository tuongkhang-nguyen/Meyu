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
  t.mock.timers.enable({ apis: ['setTimeout'] })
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
  t.mock.timers.tick(1200)
  assert.deepEqual(results, ['blocked', 'unavailable'])
})

test('an initial browser-default failure can recover with late English voices without another click', t => {
  const { utterances, loadVoices } = mockSpeech(t)
  const result = []
  const local = { lang: 'en-GB', voiceURI: 'local', localService: true }
  const remote = { lang: 'en-US', voiceURI: 'remote' }
  speak('Open your book.', { voiceURI: 'saved-on-another-browser', onFinish: outcome => result.push(outcome) })
  utterances[0].onerror({ error: 'language-unavailable' })
  loadVoices([remote, local])
  assert.equal(utterances[1].text, utterances[0].text)
  assert.equal(utterances[1].voice, local)
  utterances[1].onend()
  assert.deepEqual(result, ['ended'])
})

test('a stalled engine tries a fresh voice but never replays cancelled or already-started speech', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { utterances, loadVoices } = mockSpeech(t)
  const voice = { lang: 'en-US', voiceURI: 'local', localService: true }
  speak('Old question')
  utterances[0].onerror({ error: 'language-unavailable' })
  cancelSpeech()
  loadVoices([])
  t.mock.timers.tick(1200)
  assert.equal(utterances.length, 1)
  speak('New question')
  loadVoices([voice])
  t.mock.timers.tick(6000)
  assert.equal(utterances[2].voice, voice)
  utterances[2].onstart()
  utterances[2].onerror({ error: 'network' })
  assert.equal(utterances.length, 3)
  assert.equal(speechBusy(), false)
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

test('macOS novelty voices are skipped in favour of a natural English voice', t => {
  const voice = (name, lang = 'en-US', extra) => ({ name, lang, voiceURI: 'com.apple.' + name, localService: true, ...extra })
  const novelty = [voice('Albert'), voice('Bad News'), voice('Eddy (English (US))', 'en-US', { default: true })]
  const samantha = voice('Samantha')
  const { utterances, loadVoices } = mockSpeech(t, [...novelty, voice('Daniel', 'en-GB'), samantha])
  speak('cat')
  assert.equal(utterances[0].voice, samantha)
  const enhanced = voice('Ava (Enhanced)')
  loadVoices([...novelty, samantha, enhanced])
  speak('cat')
  assert.equal(utterances[1].voice, enhanced)
  loadVoices(novelty)
  speak('cat')
  assert.equal(utterances[2].voice, novelty[2])
  cancelSpeech()
})

let safariClock = performance.now()
function mockSafari(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { vendor: 'Apple Computer, Inc.' } })
  let now = safariClock += 60000
  t.mock.method(performance, 'now', () => now)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.after(() => original ? Object.defineProperty(globalThis, 'navigator', original) : delete globalThis.navigator)
  return ms => { now += ms; t.mock.timers.tick(ms) }
}

test('Safari finishes stopping one word before the latest word starts', t => {
  const advance = mockSafari(t)
  const { utterances } = mockSpeech(t)
  speak('cat')
  assert.equal(utterances.length, 1)
  speak('dog')
  speak('bird')
  assert.equal(utterances.length, 1)
  advance(150)
  assert.deepEqual(utterances.map(item => item.text), ['cat', 'bird'])
  speak('fish')
  cancelSpeech()
  advance(200)
  assert.equal(utterances.length, 2)
})

test('Safari repeats a word once when a stale stop ends it before it starts', t => {
  const advance = mockSafari(t)
  const { utterances } = mockSpeech(t)
  const results = []
  speak('cat', { onFinish: result => results.push(result) })
  utterances[0].onerror({ error: 'interrupted' })
  advance(150)
  assert.equal(utterances.length, 2)
  utterances[1].onstart()
  utterances[1].onend()
  assert.equal(utterances.length, 2)
  assert.deepEqual(results, ['ended'])
})

test('countdown clips play through the unlocked context without a media element', async t => {
  const { playLocalEffect, restoreEffects, unlockEffects } = await import('../src/audio-effects.js?clip')
  let started = 0
  let instance
  globalThis.AudioContext = class {
    state = 'suspended'
    constructor() { instance = this }
    async resume() { this.state = 'running' }
    decodeAudioData(bytes, resolve) { resolve({ bytes }) }
    createGain() { return { gain: {}, connect() {}, disconnect() {} } }
    createBufferSource() { return { connect() {}, disconnect() {}, start() { started++ }, stop() {} } }
  }
  t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array(4)))
  t.after(() => { delete globalThis.AudioContext })
  assert.equal(playLocalEffect('/clip.mp3', .1), undefined)
  await unlockEffects()
  playLocalEffect('/clip.mp3', .1)
  playLocalEffect('/clip.mp3', .1)()
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(started, 1)
  assert.equal(globalThis.fetch.mock.callCount(), 1)
  instance.state = 'interrupted'
  restoreEffects()
  assert.equal(instance.state, 'running')
})

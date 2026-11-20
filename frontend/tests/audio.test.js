import assert from 'node:assert/strict'
import { test } from 'node:test'
import { audioPreference, choiceAudioText, saveAudioPreference } from '../src/room.js'
import { cancelSpeech, isSpeechSupported, speak } from '../src/speech.js'
import { playSfx, setSfxEnabled, unlockSfx } from '../src/sfx.js'

test('sound preferences default on, persist when available and tolerate blocked storage', t => {
  const values = new Map()
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage)
    else delete globalThis.localStorage
  })
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
  })
  assert.equal(audioPreference(), true)
  saveAudioPreference(false)
  assert.equal(audioPreference(), false)
  saveAudioPreference(true)
  assert.equal(audioPreference(), true)
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('blocked') },
  })
  assert.equal(audioPreference(), true)
  assert.doesNotThrow(() => saveAudioPreference(false))
})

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

test('speech waits for a voice in the requested language and prefers the exact locale', t => {
  assert.equal(isSpeechSupported(), false)
  assert.doesNotThrow(() => speak('sunny'))
  const { utterances, loadVoices } = mockSpeech(t)
  const result = []
  speak('sunny', { onFinish: outcome => result.push(outcome) })
  assert.equal(utterances.length, 0)
  const vietnamese = { lang: 'vi-VN', default: true, localService: true }
  loadVoices([vietnamese])
  assert.equal(utterances.length, 0)
  const local = { lang: 'en-GB', localService: true }
  loadVoices([vietnamese, local])
  assert.equal(utterances[0].text, 'sunny')
  assert.equal(utterances[0].voice, local)
  assert.equal(utterances[0].lang, 'en-GB')
  assert.equal(utterances[0].rate, 0.85)
  assert.deepEqual(result, [])
  utterances[0].onend()
  assert.deepEqual(result, ['ended'])
  const exact = { lang: 'en-US', localService: true }
  loadVoices([vietnamese, local, exact])
  speak('cloudy', { lang: 'en-US', rate: 0.7 })
  assert.equal(utterances[1].voice, exact)
  assert.equal(utterances[1].rate, 0.7)
  cancelSpeech()
})

test('late voice events and interrupted speech cannot play old rounds', t => {
  const { utterances, loadVoices } = mockSpeech(t)
  const result = []
  const onFinish = outcome => result.push(outcome)
  speak('duck', { onFinish })
  cancelSpeech()
  loadVoices([{ lang: 'en-US', localService: true }])
  assert.equal(utterances.length, 0)
  speak('cow', { onFinish })
  speak('pig', { onFinish })
  utterances[0].onerror()
  assert.deepEqual(result, [])
  utterances[1].onend()
  assert.deepEqual(result, ['ended'])
})

test('speech reports unavailable when the only voice is in another language', async t => {
  const { utterances } = mockSpeech(t, [{ lang: 'vi-VN', default: true }])
  const result = await new Promise(onFinish => speak('duck', { onFinish }))
  assert.equal(result, 'unavailable')
  assert.equal(utterances.length, 0)
})

test('sound effects use a quiet shared gain and respect mute', t => {
  const gains = []
  const oscillators = []
  const connect = node => node
  globalThis.AudioContext = class {
    state = 'running'
    currentTime = 0
    createGain() {
      const node = {
        connect, disconnect() {},
        gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} },
      }
      gains.push(node)
      return node
    }
    createOscillator() {
      const node = { connect, disconnect() {}, start() {}, stop() {}, frequency: {} }
      oscillators.push(node)
      return node
    }
  }
  t.after(() => { delete globalThis.AudioContext })
  playSfx('ding')
  assert.equal(oscillators.length, 0)
  unlockSfx()
  assert.ok(gains[0].gain.value > 0 && gains[0].gain.value < 0.1)
  playSfx('ding')
  assert.equal(oscillators.length, 2)
  setSfxEnabled(false)
  assert.equal(gains[0].gain.value, 0)
  playSfx('fanfare')
  assert.equal(oscillators.length, 2)
  setSfxEnabled(true)
  playSfx('tap')
  assert.equal(oscillators.length, 3)
})

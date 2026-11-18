import assert from 'node:assert/strict'
import { test } from 'node:test'
import { audioPreference, roundAudioText, saveAudioPreference } from '../src/room.js'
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

test('audio uses the listening cue or reads all visible words before reveal', () => {
  const view = {
    room: { mode: 'LISTEN_PICTURE', state: 'ROUND_OPEN', showReadingPrompt: false },
    spokenPrompt: 'It is sunny today.',
    answerWord: 'sunny',
    round: { options: ['2', '1'], labels: { 1: 'sunny', 2: 'rainy' } },
  }
  assert.equal(roundAudioText(view), 'It is sunny today.')
  assert.equal(roundAudioText({ ...view, room: { ...view.room, mode: 'PICTURE_WORD' } }), 'rainy. sunny')
  assert.equal(roundAudioText({ ...view, room: { ...view.room, state: 'ROUND_REVEALED' } }), 'sunny')
})

test('speech falls back to the requested locale until English voices arrive', t => {
  assert.equal(isSpeechSupported(), false)
  assert.doesNotThrow(() => speak('sunny'))
  const synth = new EventTarget()
  const utterances = []
  let voices = []
  let cancellations = 0
  synth.getVoices = () => voices
  synth.cancel = () => { cancellations += 1 }
  synth.speak = utterance => utterances.push(utterance)
  globalThis.speechSynthesis = synth
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) { this.text = text }
  }
  t.after(() => {
    delete globalThis.speechSynthesis
    delete globalThis.SpeechSynthesisUtterance
  })
  speak('sunny')
  assert.equal(utterances[0].lang, 'en-US')
  assert.equal(utterances[0].rate, 0.85)
  assert.equal(utterances[0].voice, undefined)
  const local = { lang: 'en-GB', localService: true }
  voices = [{ lang: 'vi-VN', localService: true }, local]
  synth.dispatchEvent(new Event('voiceschanged'))
  speak('rainy')
  assert.equal(utterances[1].voice, local)
  const exact = { lang: 'en-US', localService: true }
  voices = [...voices, exact]
  synth.dispatchEvent(new Event('voiceschanged'))
  speak('cloudy', { lang: 'en-US', rate: 0.7 })
  assert.equal(utterances[2].voice, exact)
  assert.equal(utterances[2].rate, 0.7)
  cancelSpeech()
  assert.equal(cancellations, 4)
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

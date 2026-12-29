import { test } from 'node:test'
import assert from 'node:assert/strict'
import { teacherQuickActions } from '../src/teacher-quick-actions.js'
const base = { room: { code: 'TEST', gameId: 'g', state: 'ROUND_OPEN', mode: 'LISTEN_PICTURE' }, round: { attemptId: 'a' }, prompt: 'Touch the duck!' }
function quick(overrides = {}, room = {}, step = 'a', connection = 'connected') {
  return teacherQuickActions({ ...base, ...overrides, room: { ...base.room, ...room } }, step, connection)
}
test('quick actions follow the authoritative round and hide unsupported pause', () => {
  const active = quick()
  assert.equal(active.canSpeak, true)
  assert.equal(active.canPoint, true)
  assert.equal(active.speechText, 'Touch the duck!')
  assert.equal(quick({}, { state: 'ROUND_REVEALED' }).canSpeak, false)
  assert.equal(quick({}, { mode: 'SAY_IT' }).canSpeak, false)
  assert.equal(quick({ round: null }, { mode: 'WORD_RACE', race: { adventure: { telemetry: { phase: 'DRIVING' } } } }).canSpeak, false)
})
test('lobby and summary hide round-specific tools, intro uses current word', () => {
  for (const state of ['LOBBY', 'FINISHED']) {
    const result = quick({}, { state })
    assert.equal(result.canPoint, false)
    assert.equal(result.canSpeak, false)
    assert.equal(result.speechText, '')
  }
  const intro = quick({ round: null, intro: { stepId: 'i', word: ' cat ' } }, { state: 'INTRO' })
  assert.equal(intro.speechText, 'cat')
  assert.equal(intro.canSpeak, true)
})
test('the pointer also works while the children are in their own spaces', () => {
  for (const state of ['LOBBY', 'FINISHED']) {
    assert.equal(quick({}, { state, spaceOpen: true }, 'child').canPoint, true)
    assert.equal(quick({}, { state, spaceOpen: true }, null).canPoint, false)
    assert.notEqual(quick({}, { state, spaceOpen: true }).scope, quick({}, { state }).scope)
  }
})
test('quick pronunciation does not read hidden answers for mystery or spinning wheel', () => {
  assert.equal(quick({ round: { mystery: { word: 'secret' } } }).speechText, '')
  assert.equal(quick({ round: { mystery: { word: 'secret', correct: false } } }, { state: 'ROUND_REVEALED' }).speechText, 'secret')
  assert.equal(quick({ round: { wheel: { phase: 'SPINNING', answer: { word: 'secret' } } } }).speechText, '')
  assert.equal(quick({ round: { wheel: { phase: 'REVIEWED', mark: 'CORRECT', answer: { word: 'duck' } } } }).speechText, 'duck')
  assert.equal(quick({ round: { findObjects: { prompt: 'chair' } } }).speechText, 'chair')
})
test('connection and attempt changes invalidate open menus without reacting to revisions', () => {
  assert.equal(quick({}, {}, 'a', 'fallback').pointerConnected, false)
  assert.notEqual(quick({}, {}, 'a', 'fallback').scope, quick().scope)
  assert.notEqual(quick({ round: { attemptId: 'b' } }).scope, quick().scope)
  assert.equal(quick({}, { revision: 4 }).scope, quick({}, { revision: 8 }).scope)
})

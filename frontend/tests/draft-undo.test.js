import test from 'node:test'
import assert from 'node:assert/strict'
import { createDraftHistory, draftHistoryReducer as reduce, undoLimit } from '../src/draft-undo.js'
const card = (key, word = String(key), picture = null) => ({ key, word, picture, meaning: '', readPrompt: '' })
const record = (state, action) => reduce(state, { type: 'record', action, label: 'test' })
const undo = state => reduce(state, { type: 'undo' })
const redo = state => reduce(state, { type: 'redo' })
const keys = state => state.cards.map(c => c.key)

test('delete restores the exact card at its original position and redo removes it', () => {
  const original = [card(0), { ...card(1), meaning: 'nghĩa', readPrompt: 'A ___.' }, card(2)]
  let s = record(createDraftHistory(original), { type: 'remove', keys: [1] })
  assert.deepEqual(keys(s), [0, 2])
  s = undo(s)
  assert.deepEqual(s.cards, original)
  assert.deepEqual(keys(redo(s)), [0, 2])
})

test('moves undo and redo without overwriting intervening text changes', () => {
  let s = record(createDraftHistory([card(0), card(1), card(2)]), { type: 'shift', key: 1, offset: -1 })
  s = reduce(s, { type: 'text', key: 1, field: 'word', value: 'updated' })
  s = undo(s)
  assert.deepEqual(keys(s), [0, 1, 2])
  assert.equal(s.cards[1].word, 'updated')
  assert.deepEqual(keys(redo(s)), [1, 0, 2])
})

test('picture history changes only the picture; removal and no-op are safe', () => {
  const a = { kind: 'EMOJI', value: '🍎' }, b = { kind: 'UPLOAD', value: 'new' }
  let s = createDraftHistory([card(0, 'apple', a)])
  assert.equal(record(s, { type: 'picture', key: 0, value: { ...a } }), s)
  s = record(s, { type: 'picture', key: 0, value: b })
  s = record(s, { type: 'picture', key: 0, value: null })
  s = reduce(s, { type: 'text', key: 0, field: 'word', value: 'red apple' })
  s = undo(undo(s))
  assert.deepEqual(s.cards[0].picture, a)
  assert.equal(s.cards[0].word, 'red apple')
  assert.equal(redo(redo(s)).cards[0].picture, null)
})

test('bulk additions are one action and redo retains their current content', () => {
  let s = record(createDraftHistory([card(0)]), { type: 'append', cards: [card(1), card(2)] })
  s = reduce(s, { type: 'text', key: 2, field: 'word', value: 'edited' })
  assert.equal(s.past.length, 1)
  s = undo(s)
  assert.deepEqual(keys(s), [0])
  s = redo(s)
  assert.deepEqual(keys(s), [0, 1, 2])
  assert.equal(s.cards[2].word, 'edited')
})

test('new edits discard redo, reset discards both stacks but preserves cards', () => {
  let s = undo(record(createDraftHistory([card(0)]), { type: 'append', cards: [card(1)] }))
  s = reduce(s, { type: 'text', key: 0, field: 'word', value: 'new' })
  assert.equal(s.future.length, 0)
  s = record(s, { type: 'append', cards: [card(2)] })
  s = undo(s)
  const reset = reduce(s, { type: 'reset' })
  assert.equal(reset.cards, s.cards)
  assert.equal(reset.past.length + reset.future.length, 0)
  assert.equal(reset.notice, null)
})

test('history is bounded; invalid operations do not add entries', () => {
  let s = createDraftHistory([card(0)])
  for (let i = 0; i < undoLimit + 10; i++) s = record(s, { type: 'append', cards: [card(i + 1)] })
  assert.equal(s.past.length, undoLimit)
  assert.equal(record(s, { type: 'shift', key: 0, offset: -1 }), s)
  assert.equal(record(s, { type: 'remove', keys: [999] }), s)
  for (let i = 0; i < undoLimit; i++) s = undo(s)
  assert.equal(s.cards.length, 11)
  assert.equal(s.future.length, undoLimit)
})

test('new structural action invalidates redo and does not reuse removed keys', () => {
  let s = undo(record(createDraftHistory([card(0)]), { type: 'append', cards: [card(1)] }))
  s = record(s, { type: 'append', cards: [card(2)] })
  assert.equal(s.future.length, 0)
  assert.deepEqual(keys(redo(s)), [0, 2])
})

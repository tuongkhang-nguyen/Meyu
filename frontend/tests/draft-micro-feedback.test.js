import test from 'node:test'
import assert from 'node:assert/strict'
import { draftFeedbackKeys } from '../src/draft-micro-feedback.js'

const card = (key, word = String(key), picture = null) => ({ key, word, picture })

test('draft micro-feedback highlights structural changes but never typing', () => {
  const a = card(1), b = card(2)
  assert.deepEqual(draftFeedbackKeys([a, b], [{ ...a, word: 'apple' }, b]), [])
  assert.deepEqual(draftFeedbackKeys([a, b], [a, b, card(3)]), [3])
  assert.deepEqual(draftFeedbackKeys([a, b], [b, a]), [2, 1])
  assert.deepEqual(draftFeedbackKeys([a, b], [a, { ...b, picture: { kind: 'EMOJI', value: '🍎' } }]), [2])
})

test('bulk operations animate at most three existing cards', () => {
  const before = [card(1), card(2), card(3), card(4), card(5)]
  assert.deepEqual(draftFeedbackKeys(before, before.slice(1)), [2, 3, 4])
  assert.deepEqual(draftFeedbackKeys([], before), [1, 2, 3])
  assert.deepEqual(draftFeedbackKeys(before, []), [])
})

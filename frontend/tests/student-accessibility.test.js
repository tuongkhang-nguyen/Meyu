import test from 'node:test'
import assert from 'node:assert/strict'
import { answerCue } from '../src/student-accessibility.js'

test('choice marker does not disclose correctness before the reveal', () => {
  assert.equal(answerCue(false, false, true), null)
  assert.equal(answerCue(false, false, false), null)
  assert.deepEqual(answerCue(false, true, true), answerCue(false, true, false))
  assert.equal(answerCue(false, true, true).kind, 'chosen')
})
test('revealed correct option gets a check regardless of selection', () => {
  for (const selected of [true, false]) {
    assert.deepEqual(answerCue(true, selected, true), { kind: 'right', icon: 'check', description: 'Đáp án đúng' })
  }
})
test('only a selected incorrect option gets a wrong marker', () => {
  assert.deepEqual(answerCue(true, true, false), { kind: 'wrong', icon: 'close', description: 'Con chọn chưa đúng' })
  assert.equal(answerCue(true, false, false), null)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { draftChecklist, gameReadiness } from '../src/lesson.js'

test('readiness applies only the requirements of the selected game', () => {
  const apple = { word: 'apple', meaning: 'Quả táo', readPrompt: 'I see an ___.' }
  const pear = { word: 'pear', picture: { kind: 'EMOJI', value: '🍐' }, readPrompt: 'I see a ____.' }
  const draft = draftChecklist([apple, pear])
  assert.deepEqual(draft.pictures, [apple])
  assert.deepEqual(draft.meanings, [pear])
  assert.deepEqual(draft.blanks, [pear])
  assert.deepEqual(gameReadiness('LISTEN_PICTURE', 3, draft).missing, ['Thiếu 1 thẻ', '1 thẻ thiếu hình'])
  assert.deepEqual(gameReadiness('MEANING_WORD', 2, draft).missing, ['1 thẻ thiếu nghĩa'])
  assert.deepEqual(gameReadiness('SENTENCE_FRAME', 2, draft).missing, ['1 câu cần đúng một chỗ trống'])
  assert.deepEqual(gameReadiness('RELAY', 2, draft).missing, ['Thiếu 2 thẻ', '1 thẻ thiếu hình'])
})

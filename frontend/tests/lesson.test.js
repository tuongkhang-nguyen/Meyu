import test from 'node:test'
import assert from 'node:assert/strict'
import { lessonRoomDefaults, maxLessonCards, quickWords } from '../src/lesson.js'

test('library rooms suggest an introduction starting at three cards', () => {
  assert.equal(lessonRoomDefaults(2).introduceWords, false)
  assert.equal(lessonRoomDefaults(3).introduceWords, true)
})

test('pasting vocabulary preserves phrases and reports repeated words', () => {
  const result = quickWords(' red\r\n\r\nlight blue\nLIGHT   BLUE\ryellow\n', ['Red'])
  assert.deepEqual(result.words, ['light blue', 'yellow'])
  assert.deepEqual(result.duplicates, ['red', 'LIGHT   BLUE'])
})

test('pasting vocabulary reports long lines and the card limit', () => {
  const existing = Array.from({ length: maxLessonCards - 1 }, (_, index) => 'word ' + index)
  const result = quickWords('blue\n' + 'a'.repeat(101) + '\norange', existing)
  assert.deepEqual(result.words, ['blue'])
  assert.equal(result.tooLong, 1)
  assert.equal(result.overCapacity, 1)
})

test('pasting lesson vocabulary keeps all 31, 50 or 100 cards', () => {
  for (const count of [31, 50, 100]) {
    const words = Array.from({ length: count }, (_, index) => 'word ' + index)
    const result = quickWords(words.slice(1).join('\n'), [words[0]])
    assert.deepEqual(result.words, words.slice(1))
    assert.equal(result.overCapacity, 0)
  }
})

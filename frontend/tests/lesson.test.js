import test from 'node:test'
import assert from 'node:assert/strict'
import { maxLessonCards, quickWords, roomDefaults, roomSeating } from '../src/lesson.js'

test('rooms introduce the words and reveal answers by themselves unless the teacher changes it', () => {
  assert.deepEqual(roomDefaults, { introduceWords: true, autoReveal: true })
})

test('only a 1–1 room has a chosen child, and Word Race is always 1–1', () => {
  assert.deepEqual(roomSeating('LISTEN_PICTURE', ['a', 'b'], true), { oneToOne: true, chosen: ['a'] })
  assert.deepEqual(roomSeating('LISTEN_PICTURE', ['a'], false), { oneToOne: false, chosen: [] })
  assert.deepEqual(roomSeating('WORD_RACE', ['a'], false), { oneToOne: true, chosen: ['a'] })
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

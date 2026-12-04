import assert from 'node:assert/strict'
import { test } from 'node:test'
import { selectedRows, selectContent, selectLesson, selectionForRoom, teachingContent } from '../src/curriculum-data.js'

const row = (fields, lessons = []) => ({ fields, lessons })
const book = {
  info: row({ curriculum_code: 'demo' }),
  tables: {
    Lessons: [row({ unit_code: 'unit', lesson_code: 'intro', sort_order: '1' }),
      row({ unit_code: 'unit', lesson_code: 'practice', sort_order: '2' })],
    Vocabulary: [row({ vocabulary_code: 'apple' }, ['intro']),
      row({ vocabulary_code: 'pear' }, ['intro', 'practice']), row({ vocabulary_code: 'plum' }, ['practice'])],
    Phonics: [row({ phonics_code: 'sun' }, ['practice'])],
  },
}
const all = { unit: 'unit', lessons: null, items: null, table: 'Vocabulary' }

test('lesson changes preserve explicit content within the remaining lessons and deduplicate shared words', () => {
  assert.equal(selectedRows(book, all).length, 3)
  const skipShared = selectContent(book, all, 'pear', false)
  const onlyPractice = selectLesson(book, skipShared, 'intro', false)
  assert.deepEqual(selectionForRoom(book, onlyPractice), {
    curriculum: 'demo', unit: 'unit', lessons: ['practice'], items: [{ table: 'Vocabulary', code: 'plum' }],
  })
  const both = selectLesson(book, onlyPractice, 'intro', true)
  assert.deepEqual(both.items, ['apple', 'pear', 'plum'])
  assert.equal(both.lessons, null)
})

test('an empty selection stays empty, and games never mix vocabulary with phonics by default', () => {
  assert.deepEqual(selectedRows(book, { ...all, lessons: [] }), [])
  assert.deepEqual(selectedRows(book, { ...all, items: [] }), [])
  const sources = { LISTEN_PICTURE: ['Vocabulary'], MISSING_LETTERS: ['Vocabulary', 'Phonics'] }
  const phonics = { ...all, table: 'Phonics' }
  assert.equal(selectedRows(book, teachingContent(book, phonics, sources, 'MISSING_LETTERS').selection).length, 1)
  const listening = teachingContent(book, phonics, sources, 'LISTEN_PICTURE')
  assert.deepEqual(listening.tables, ['Vocabulary'])
  assert.equal(selectedRows(book, listening.selection).length, 3)
})

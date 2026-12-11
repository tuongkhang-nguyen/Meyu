import assert from 'node:assert/strict'
import { test } from 'node:test'
import { studyStage, restoreStudyChoice } from '../src/study-workflow.js'
const row = (fields, lessons = []) => ({ fields, lessons })
const book = { tables: {
  Lessons: [row({ unit_code: 'u1', lesson_code: 'l1' }), row({ unit_code: 'u1', lesson_code: 'l2' })],
  Vocabulary: [row({ vocabulary_code: 'a' }, ['l1']), row({ vocabulary_code: 'b' }, ['l2'])],
} }
test('preparation stage follows the selected source and deep links', () => {
  assert.equal(studyStage({}), 0)
  assert.equal(studyStage({ source: 'lessons' }), 1)
  assert.equal(studyStage({ source: 'lessons', lessonId: 'saved' }), 3)
  assert.equal(studyStage({ source: 'curriculum', bookCode: 'b' }), 1)
  assert.equal(studyStage({ source: 'curriculum', bookCode: 'b', unitCode: 'u' }), 2)
  assert.equal(studyStage({ source: 'curriculum', bookCode: 'b', unitCode: 'u', pickedGame: 'MISSING_LETTERS' }), 3)
})
test('restore only valid scope and never widen an explicit empty selection', () => {
  assert.deepEqual(restoreStudyChoice({ unit: 'u1', lessons: ['l1','deleted'], table: 'Vocabulary', items: ['a','b','deleted'] }, book, 'u1'), { unit: 'u1', lessons: ['l1'], table: 'Vocabulary', items: ['a'] })
  assert.deepEqual(restoreStudyChoice({ unit: 'u1', lessons: [], table: 'Vocabulary', items: [] }, book, 'u1').items, [])
  assert.deepEqual(restoreStudyChoice({ unit: 'other' }, book, 'u1', 'l2'), { unit: 'u1', lessons: ['l2'], items: null })
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { tooSlowToSharpen, canAcceptTogether, isTrusted, partLanded, reviewGroup, savingParts } from '../src/pdf-review.js'

const picture = { id: 'a' }

test('only pictures MeYu can prove are chosen for the teacher', () => {
  assert.equal(isTrusted({ status: 'HIGH_CONFIDENCE' }, picture), true)
  assert.equal(isTrusted({ status: 'NEEDS_REVIEW', source: 'COORDINATE', cropStatus: 'VERIFIED' }, picture), true)
  assert.equal(isTrusted({ status: 'NEEDS_REVIEW', source: 'COORDINATE', cropStatus: 'PAGE_MATCH' }, picture), true)
  assert.equal(isTrusted({ status: 'NEEDS_REVIEW', source: 'COORDINATE', cropStatus: 'UNVERIFIED' }, picture), false)
  assert.equal(isTrusted({ status: 'NEEDS_REVIEW', source: 'PROXIMITY' }, picture), false)
  assert.equal(isTrusted({ status: 'NEEDS_REVIEW' }, { ...picture, manual: true }), true)
  assert.equal(isTrusted({ status: 'HIGH_CONFIDENCE' }, undefined), false)
})

test('pictures that contradict Excel are never accepted in bulk', () => {
  assert.equal(canAcceptTogether({ source: 'EXCEL_CONFLICT' }, picture), false)
  assert.equal(canAcceptTogether({ source: 'COORDINATE', cropStatus: 'SOURCE_MISMATCH' }, picture), false)
  assert.equal(canAcceptTogether({ source: 'COORDINATE', cropStatus: 'UNVERIFIED' }, picture), true)
  assert.deepEqual(['accepted', 'pending', 'rejected', 'missing'].map(reviewGroup), ['accepted', 'pending', 'missing', 'missing'])
})

test('a long review is saved in small parts and a cover can be saved alone', () => {
  const items = Array.from({ length: 45 }, (_, index) => index)
  assert.deepEqual(savingParts(items).map(part => part.length), [20, 20, 5])
  assert.deepEqual(savingParts(items).flat(), items)
  assert.deepEqual(savingParts([]), [[]])
})

test('a lost answer counts as saved only when every picture of that part arrived', () => {
  const book = (revision, keys, cover = '') => ({ revision, info: { fields: { image_key: cover } },
    tables: { Vocabulary: Object.entries(keys).map(([vocabulary_code, image_key]) => ({ fields: { vocabulary_code, image_key } })) } })
  const before = book(4, { a: '', b: 'old' })
  assert.equal(partLanded(['a', 'b'], before, book(5, { a: 'x', b: 'new' })), true)
  assert.equal(partLanded(['a', 'b'], before, book(5, { a: 'x', b: 'old' })), false)
  assert.equal(partLanded(['a'], before, book(4, { a: 'x', b: 'old' })), false)
  assert.equal(partLanded(['a'], before, null), false)
  assert.equal(partLanded([], before, book(5, { a: '', b: 'old' }, 'cover'), true), true)
  assert.equal(partLanded([], before, book(5, { a: '', b: 'old' }), true), false)
})

test('sharpening is given up only when the rest would keep the teacher waiting', () => {
  assert.equal(tooSlowToSharpen(20_000, 3), false)
  assert.equal(tooSlowToSharpen(20_000, 100), true)
  assert.equal(tooSlowToSharpen(20_000, 100, true), false)
  assert.equal(tooSlowToSharpen(1_500, 150), false)
  assert.equal(tooSlowToSharpen(45_000, 0), true)
})

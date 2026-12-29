import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findPupils } from '../src/pupil-search.js'

const pupils = [{ name: 'Tôm' }, { name: 'Đức Anh', note: 'lớp thứ 7' }, { name: 'Bống' }, { name: 'An', note: 'nhóm 10' }, { name: 'An', note: 'nhóm 2' }]
const found = query => findPupils(pupils, query).map(({ name, note }) => note ? name + ' · ' + note : name)

test('pupils are listed by Vietnamese name, then by note', () => {
  assert.deepEqual(found(''), ['An · nhóm 2', 'An · nhóm 10', 'Bống', 'Đức Anh · lớp thứ 7', 'Tôm'])
  assert.equal(pupils[0].name, 'Tôm')
})

test('a teacher can search without accents, by note, or by both', () => {
  assert.deepEqual(found('duc'), ['Đức Anh · lớp thứ 7'])
  assert.deepEqual(found('  BONG '), ['Bống'])
  assert.deepEqual(found('thu 7 anh'), ['Đức Anh · lớp thứ 7'])
  assert.deepEqual(found('xyz'), [])
})

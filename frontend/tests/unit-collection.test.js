import assert from 'node:assert/strict'
import test from 'node:test'
import { visibleUnits } from '../src/unit-collection.js'

const units = [
  { unit_number: '10', title: 'Clothes', topic: 'My clothes' },
  { unit_number: '2', title: 'Đồ ăn', topic: 'Food' },
  { unit_type: 'STARTER', title: 'Khởi động' },
].map(fields => ({ fields }))
const names = (query, sort = 'number-asc') => visibleUnits(units, query, sort).map(row => row.fields.title)

test('unit search matches exact numbers, Starter, names and topics', () => {
  assert.deepEqual(names('  UNIT   2 '), ['Đồ ăn'])
  assert.deepEqual(names('0'), ['Khởi động'])
  assert.deepEqual(names('Starter'), ['Khởi động'])
  assert.deepEqual(names('do an'), ['Đồ ăn'])
  assert.deepEqual(names('FOOD'), ['Đồ ăn'])
  assert.deepEqual(names('clothes'), ['Clothes'])
  assert.deepEqual(names('1'), [])
})

test('unit sort supports numeric and alphabetical directions without mutating rows', () => {
  assert.deepEqual(names(''), ['Khởi động', 'Đồ ăn', 'Clothes'])
  assert.deepEqual(names('', 'number-desc'), ['Clothes', 'Đồ ăn', 'Khởi động'])
  assert.deepEqual(names('', 'name-asc'), ['Clothes', 'Đồ ăn', 'Khởi động'])
  assert.deepEqual(names('', 'name-desc'), ['Khởi động', 'Đồ ăn', 'Clothes'])
  assert.equal(units[0].fields.unit_number, '10')
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { batches, imageQuality, qualityCounts, qualityForRow, qualityMatches, qualityRows } from '../src/image-quality.js'

const row = (fields, lessons = []) => ({ fields, lessons })

test('resolution boundaries use the longest edge and reject invalid metadata', () => {
  for (const [size, expected] of [[1,'low'],[199,'low'],[200,'medium'],[399,'medium'],[400,'fair'],[599,'fair'],[600,'good'],[899,'good'],[900,'excellent'],[1280,'excellent']]) {
    assert.equal(imageQuality(size, 1), expected)
    assert.equal(imageQuality(1, size), expected)
  }
  for (const size of [undefined, null, NaN, Infinity, -1, 0, '200']) assert.equal(imageQuality(size, 100), 'unknown')
})

test('quality scope follows vocabulary links and counts each vocabulary row once', () => {
  const a = row({ word: 'a' }, ['one','two']), b = row({ word: 'b' }, ['three']), c = row({ word: 'c' })
  const book = { tables: { Lessons: [row({ unit_code: 'u', lesson_code: 'one' }), row({ unit_code: 'u', lesson_code: 'two' }), row({ unit_code: 'v', lesson_code: 'three' })], Vocabulary: [a,b,c] } }
  assert.deepEqual(qualityRows(book), [a,b,c])
  assert.deepEqual(qualityRows(book, 'u'), [a])
  assert.deepEqual(qualityRows(book, 'v', 'three'), [b])
  assert.deepEqual(qualityRows(book, 'missing'), [])
})

test('missing, unreadable and unknown metadata do not masquerade as low-resolution images', () => {
  const assets = new Map([['a',{ id: '1' }],['b',{ id: '2' }],['c',{ id: '3' }],['d',{ id: '4' }]])
  const metadata = new Map([['1',{ status:'AVAILABLE',width:172,height:109,bytes:123 }],['2',{status:'MISSING'}],['3',{status:'UNREADABLE'}]])
  const items = ['a','b','c','d','missing',''].map(key => qualityForRow(row({image_key:key}),assets,metadata))
  assert.deepEqual(items.map(item=>item.quality), ['low','missing','broken','unknown','missing','missing'])
  assert.equal(items[0].bytes, 123)
  assert.equal(qualityCounts(items).missing, 3)
  assert.deepEqual(items.filter(item=>qualityMatches(item.quality,'attention')).map(item=>item.quality), ['low','missing','broken','missing','missing'])
  assert.equal(items.filter(item=>qualityMatches(item.quality,'')).length,6)
})

test('batches deduplicate shared image references and never exceed request limits', () => {
  const ids = Array.from({length: 715},(_,i)=>String(i))
  for (const size of [40,50]) {
    const result = batches([...ids,...ids,'',null],size)
    assert.ok(result.every(batch=>batch.length<=size))
    assert.deepEqual(result.flat(),ids)
  }
  assert.deepEqual(batches([],40),[])
})

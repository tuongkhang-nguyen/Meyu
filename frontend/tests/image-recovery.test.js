import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recoverySizeComparison, recoveryTargets } from '../src/image-recovery.js'
const item = (code, quality) => ({ row: { fields: { vocabulary_code: code } }, quality })

test('only low, missing and broken pictures are repaired, each word once', () => {
  const low = Array.from({ length: 43 }, (_, index) => item('low' + index, 'low'))
  const all = [...low, item('good', 'good'), item('medium', 'medium'), item('unknown', 'unknown'), item('missing','missing'), item('broken','broken'), low[0]]
  assert.deepEqual(recoveryTargets(all).map(target => target.row.fields.vocabulary_code), [...low.map(target => target.row.fields.vocabulary_code), 'missing', 'broken'])
})
test('resolution comparison does not label equal-size or lower-area candidates as improved', () => {
  const old = { width:172, height:109 }
  assert.equal(recoverySizeComparison(old,{width:764,height:484}), 'larger')
  assert.equal(recoverySizeComparison(old,old), 'not-larger')
  assert.equal(recoverySizeComparison(old,{width:200,height:20}), 'not-larger')
  assert.equal(recoverySizeComparison(null,old), 'new')
  assert.equal(recoverySizeComparison(old,{status:'UNREADABLE'}), 'unknown')
})

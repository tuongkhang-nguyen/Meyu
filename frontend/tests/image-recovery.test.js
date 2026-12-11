import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hasRecoveryCrop, recoveryBatches, recoverySizeComparison } from '../src/image-recovery.js'
const item = (code, quality) => ({ row: { fields: { vocabulary_code: code } }, quality })

test('recovery only targets selected low/missing/broken rows, with unique bounded batches', () => {
  const low = Array.from({ length: 43 }, (_, index) => item('low' + index, 'low'))
  const all = [...low, item('good', 'good'), item('medium', 'medium'), item('unknown', 'unknown'), item('missing','missing'), item('broken','broken'), low[0]]
  assert.deepEqual(recoveryBatches(all).map(group => group.length), [20, 20, 5])
  assert.deepEqual(recoveryBatches(all, true, false).flat(), low)
  assert.deepEqual(recoveryBatches(all, false, true).flat().map(row => row.quality), ['missing','broken'])
  assert.deepEqual(recoveryBatches(all, false, false), [])
})
test('recovery crop detection accepts complete normalized coordinates and rejects invalid values', () => {
  const fields = { pdf_page: '12', crop_x: '0', crop_y: '0.25', crop_width: '0.5', crop_height: '0.75' }
  assert.equal(hasRecoveryCrop({ fields }), true)
  for (const invalid of [{crop_x:''}, {crop_height:'0.9'}, {crop_width:'0'}, {pdf_page:'301'}, {crop_y:'NaN'}, {pdf_page:'1.5'}]) {
    assert.equal(hasRecoveryCrop({ fields: {...fields, ...invalid} }), false)
  }
})
test('resolution comparison does not label equal-size or lower-area candidates as improved', () => {
  const old = { width:172, height:109 }
  assert.equal(recoverySizeComparison(old,{width:764,height:484}), 'larger')
  assert.equal(recoverySizeComparison(old,old), 'not-larger')
  assert.equal(recoverySizeComparison(old,{width:200,height:20}), 'not-larger')
  assert.equal(recoverySizeComparison(null,old), 'new')
  assert.equal(recoverySizeComparison(old,{status:'UNREADABLE'}), 'unknown')
})

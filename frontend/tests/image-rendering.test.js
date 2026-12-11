import { test } from 'node:test'
import assert from 'node:assert/strict'
import { imageRenderLimits } from '../src/image-rendering.js'

test('balanced learning pictures cap normal raster enlargement at 1.5x', () => {
  assert.deepEqual(imageRenderLimits(172, 109, 'balanced'), { width: 258, height: 163.5 })
  assert.deepEqual(imageRenderLimits(900, 600, 'balanced'), { width: 1350, height: 900 })
})
test('small learning images retain a readability floor without distortion', () => {
  assert.deepEqual(imageRenderLimits(16, 16, 'balanced'), { width: 96, height: 96 })
  assert.deepEqual(imageRenderLimits(24, 48, 'balanced'), { width: 48, height: 96 })
  assert.deepEqual(imageRenderLimits(48, 24, 'balanced'), { width: 96, height: 48 })
})
test('strict existing introductory and scene limits stay at 1.5x', () => {
  assert.deepEqual(imageRenderLimits(16, 16, 'strict'), { width: 24, height: 24 })
  assert.deepEqual(imageRenderLimits(48, 24, 'strict'), { width: 72, height: 36 })
})
test('geometry and non-learning images are not resized by the policy', () => {
  for (const policy of ['geometry', undefined, 'unknown']) assert.equal(imageRenderLimits(100, 50, policy), null)
  for (const [w, h] of [[0, 50], [-1, 40], [NaN, 1], [1, Infinity]]) assert.equal(imageRenderLimits(w, h, 'balanced'), null)
})

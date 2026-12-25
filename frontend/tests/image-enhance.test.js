import test from 'node:test'
import assert from 'node:assert/strict'
import { blendWeights, enhancedSize, fillTransparent, looksLike, matchColours, mirrored, needsEnhancing, tileError, tileStarts, upscaleFactor } from '../src/image-enhance-plan.js'

test('only small but recognisable pictures are sharpened', () => {
  assert.equal(needsEnhancing(172, 109), true)
  assert.equal(needsEnhancing(305, 166), true)
  assert.equal(needsEnhancing(500, 300), false)
  assert.equal(needsEnhancing(900, 600), false)
  assert.equal(needsEnhancing(48, 32), false)
  assert.equal(needsEnhancing(300, 4), false)
})

test('sharpened pictures keep their shape and stay within 900px', () => {
  assert.deepEqual(enhancedSize(172, 100), { width: 688, height: 400 })
  assert.deepEqual(enhancedSize(450, 225), { width: 900, height: 450 })
})

test('tiles cover every pixel, so no seams or gaps remain', () => {
  const weights = blendWeights(80)
  for (const size of [16, 40, 80, 81, 172, 305, 499]) {
    const total = new Float32Array(size * upscaleFactor)
    for (const start of tileStarts(size, 80)) weights.forEach((weight, index) => {
      const at = start * upscaleFactor + index
      if (at >= 0 && at < total.length) total[at] += weight
    })
    assert.ok(total.every(value => value > .4), 'size ' + size)
  }
})

test('transparent areas take neighbouring colours instead of black', () => {
  const pixels = { width: 3, height: 1, data: new Uint8ClampedArray([200, 10, 10, 255, 0, 0, 0, 0, 0, 0, 0, 0]) }
  const filled = fillTransparent(pixels)
  assert.deepEqual([...filled.data.slice(4, 7)], [200, 10, 10])
  assert.equal(pixels.data[4], 0)
})

test('a black result from a faulty GPU is rejected', () => {
  const before = new Uint8ClampedArray(400).fill(200)
  assert.equal(looksLike(before, new Uint8ClampedArray(400).fill(196)), true)
  assert.equal(looksLike(before, new Uint8ClampedArray(400)), false)
})

test('a picture that is only wrong in one area is rejected too', () => {
  const before = new Uint8ClampedArray(24 * 24 * 4).fill(200)
  const after = before.slice()
  after.fill(60, 0, 24)
  assert.equal(looksLike(before, after), false)
})

test('drifting tones return to the original colours', () => {
  const original = { width: 20, height: 20, data: new Uint8ClampedArray(1600).fill(180) }
  const dark = { width: 80, height: 80, data: new Uint8ClampedArray(25600).fill(120) }
  assert.ok(matchColours(original, dark).data.every((value, index) => index % 4 === 3 || value === 180))
  assert.deepEqual([-2, -1, 0, 4, 5, 9].map(value => mirrored(value, 5)), [2, 1, 0, 4, 3, 1])
})

test('a tile the graphics card damaged is noticed before its colours are corrected', () => {
  const tile = 80, side = tile * upscaleFactor
  const input = Float32Array.from({ length: tile * tile * 3 }, (_, index) => Math.floor(index / 3) % tile < 40 ? .1 : .9)
  const pixels = new Float32Array(side * side * 3)
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) for (let channel = 0; channel < 3; channel++) {
    pixels[(y * side + x) * 3 + channel] = input[(Math.floor(y / upscaleFactor) * tile + Math.floor(x / upscaleFactor)) * 3 + channel]
  }
  assert.ok(tileError(input, pixels, tile) < 1)
  assert.ok(tileError(input, new Float32Array(pixels.length), tile) > 25)
  assert.ok(tileError(input, new Float32Array(pixels.length).fill(.5), tile) > 25)
  assert.ok(tileError(input, new Float32Array(pixels.length).fill(NaN), tile) > 25)
  const corner = pixels.slice()
  for (let y = 40; y < 80; y++) corner.fill(.9, (y * side + 40) * 3, (y * side + 80) * 3)
  assert.ok(tileError(input, corner, tile) > 25)
})

// Runs the bundled ESRGAN model (public/models/enhance, MIT) on the visitor's own GPU. Loaded only on demand.
import { depthToSpace, enableProdMode, mul, ready, serialization, setBackend, tensor4d, tidy } from '@tensorflow/tfjs-core'
import { layers, loadLayersModel } from '@tensorflow/tfjs-layers'
import '@tensorflow/tfjs-backend-webgl'
import { blendWeights, matchColours, mirrored, tileError, tileStarts, upscaleFactor } from './image-enhance-plan.js'

const tile = 80
// Good tiles measured on real lesson pictures stay below 15.
const allowedError = 25
const first = inputs => Array.isArray(inputs) ? inputs[0] : inputs

class MultiplyBeta extends layers.Layer {
  static className = 'MultiplyBeta'
  constructor() { super({}) }
  call(inputs) { return mul(first(inputs), 0.2) }
}
class PixelShuffle extends layers.Layer {
  static className = `PixelShuffle${upscaleFactor}x`
  constructor() { super({}) }
  computeOutputShape(shape) { return [shape[0], shape[1], shape[2], 3] }
  call(inputs) { return depthToSpace(first(inputs), upscaleFactor, 'NHWC') }
}

async function predict(model, input) {
  const output = tidy(() => first(model.predict(tensor4d(input, [1, tile, tile, 3]))))
  try { return await output.data() } finally { output.dispose() }
}

// The first run on a cold GPU can come back damaged, so never use it. Any other damaged tile is run again.
let warm = false
async function reliableTile(model, input) {
  if (!warm) {
    await predict(model, input)
    warm = true
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const pixels = await predict(model, input)
    if (tileError(input, pixels, tile) <= allowedError) return pixels
  }
  return null
}

let loading
function loadModel(url) {
  loading ??= (async () => {
    enableProdMode()
    if (!await setBackend('webgl')) return null
    await ready()
    serialization.registerClass(MultiplyBeta)
    serialization.registerClass(PixelShuffle)
    return loadLayersModel(url)
  })().catch(error => { loading = null; throw error })
  return loading
}

/** Returns opaque RGBA pixels at four times the size, or null when this browser has no usable GPU. */
export async function upscalePixels({ data, width, height }, modelUrl, cancelled = () => false) {
  const model = await loadModel(modelUrl)
  if (!model) return null
  const outWidth = width * upscaleFactor
  const outHeight = height * upscaleFactor
  const sum = new Float32Array(outWidth * outHeight * 3)
  const total = new Float32Array(outWidth * outHeight)
  const weights = blendWeights(tile)
  const side = tile * upscaleFactor
  const input = new Float32Array(tile * tile * 3)
  for (const top of tileStarts(height, tile)) for (const left of tileStarts(width, tile)) {
    if (cancelled()) return null
    for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
      const from = (mirrored(top + y, height) * width + mirrored(left + x, width)) * 4
      const to = (y * tile + x) * 3
      for (let channel = 0; channel < 3; channel++) input[to + channel] = data[from + channel] / 255
    }
    const pixels = await reliableTile(model, input)
    if (!pixels) return null
    for (let y = 0; y < side; y++) {
      const targetY = top * upscaleFactor + y
      if (targetY < 0 || targetY >= outHeight || !weights[y]) continue
      for (let x = 0; x < side; x++) {
        const targetX = left * upscaleFactor + x
        const weight = weights[y] * weights[x]
        if (targetX < 0 || targetX >= outWidth || !weight) continue
        const to = targetY * outWidth + targetX
        const from = (y * side + x) * 3
        total[to] += weight
        for (let channel = 0; channel < 3; channel++) sum[to * 3 + channel] += pixels[from + channel] * weight
      }
    }
  }
  const result = new Uint8ClampedArray(outWidth * outHeight * 4)
  for (let index = 0; index < total.length; index++) {
    for (let channel = 0; channel < 3; channel++) result[index * 4 + channel] = sum[index * 3 + channel] / total[index] * 255
    result[index * 4 + 3] = 255
  }
  return matchColours({ data, width, height }, { data: result, width: outWidth, height: outHeight })
}

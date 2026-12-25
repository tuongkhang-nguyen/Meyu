import { enhancedSize, fillTransparent, looksLike, needsEnhancing } from './image-enhance-plan.js'

const modelUrl = () => new URL('/models/enhance/model.json', location.origin).href
const timeout = 90_000
let worker
let workerUnusable = false
let nextId = 0
let idle
let queue = Promise.resolve()

function stopWorker() {
  clearTimeout(idle)
  worker?.terminate()
  worker = null
}

// Returns null when the worker cannot reach a GPU (older Safari); the page then tries on its own thread.
function upscaleInWorker(pixels, signal) {
  if (workerUnusable || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return Promise.resolve(null)
  return new Promise((resolve, reject) => {
    clearTimeout(idle)
    worker ??= new Worker(new URL('./image-enhance-worker.js', import.meta.url), { type: 'module' })
    const active = worker
    const id = ++nextId
    const finish = (action, value) => {
      active.removeEventListener('message', onMessage)
      active.removeEventListener('error', onError)
      signal.removeEventListener('abort', onAbort)
      // Release GPU memory once a run of pictures is over.
      idle = setTimeout(stopWorker, 45_000)
      action(value)
    }
    const onMessage = ({ data }) => {
      if (data.id !== id) return
      if (!data.result) { workerUnusable = true; stopWorker() }
      finish(resolve, data.result ?? null)
    }
    const onError = () => { workerUnusable = true; stopWorker(); finish(resolve, null) }
    const onAbort = () => { stopWorker(); finish(reject, signal.reason) }
    active.addEventListener('message', onMessage)
    active.addEventListener('error', onError)
    signal.addEventListener('abort', onAbort)
    active.postMessage({ id, pixels, modelUrl: modelUrl() })
  })
}

async function upscale(pixels, signal) {
  const result = await upscaleInWorker(pixels, signal)
  if (result || signal.aborted) return result
  const { upscalePixels } = await import('./image-upscale.js')
  return upscalePixels(pixels, modelUrl(), () => signal.aborted)
}

function canvasOf(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.imageSmoothingQuality = 'high'
  draw?.(context)
  return { canvas, context }
}

const thumbnail = source => canvasOf(24, 24, context => {
  context.fillStyle = '#fff'
  context.fillRect(0, 0, 24, 24)
  context.drawImage(source, 0, 0, 24, 24)
}).context.getImageData(0, 0, 24, 24).data

async function run(url, signal) {
  const response = await fetch(url, { signal, credentials: 'same-origin' })
  if (!response.ok) return null
  const bitmap = await createImageBitmap(await response.blob())
  try {
    const { width, height } = bitmap
    if (!needsEnhancing(width, height)) return null
    const original = canvasOf(width, height, context => context.drawImage(bitmap, 0, 0))
    const large = await upscale(fillTransparent(original.context.getImageData(0, 0, width, height)), signal)
    signal.throwIfAborted()
    if (!large) return null
    const full = canvasOf(large.width, large.height, context =>
      context.putImageData(new ImageData(large.data, large.width, large.height), 0, 0))
    const size = enhancedSize(width, height)
    const result = canvasOf(size.width, size.height, context => {
      context.drawImage(full.canvas, 0, 0, size.width, size.height)
      // Keep the original cut-out shape.
      context.globalCompositeOperation = 'destination-in'
      context.drawImage(original.canvas, 0, 0, size.width, size.height)
    })
    if (!looksLike(thumbnail(original.canvas), thumbnail(result.canvas))) return null
    const blob = await new Promise(resolve => result.canvas.toBlob(resolve, 'image/png'))
    return blob && new File([blob], 'lam-net.png', { type: 'image/png' })
  } finally { bitmap.close?.() }
}

/**
 * Sharpens one small picture in the browser. Resolves to a larger PNG file, or null when the
 * picture is already large enough or this browser cannot do it. Pictures run one at a time.
 */
export function enhanceImage(url, signal) {
  const job = queue.then(() => {
    const limited = AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : signal
    limited.throwIfAborted()
    return run(url, limited)
  })
  queue = job.catch(() => {})
  return job
}

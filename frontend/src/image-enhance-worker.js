import { upscalePixels } from './image-upscale.js'

self.onmessage = async ({ data: { id, pixels, modelUrl } }) => {
  try {
    const result = await upscalePixels(pixels, modelUrl)
    self.postMessage({ id, result }, result ? [result.data.buffer] : [])
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) })
  }
}

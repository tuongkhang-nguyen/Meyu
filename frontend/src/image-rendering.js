// CSS pixel limits, not new image variants or an artificial upscale operation.
// High-DPR displays still receive the original file at its native resolution.
export const MAX_IMAGE_UPSCALE = 1.5
export const MIN_RECOGNIZABLE_EDGE = 96

export function imageRenderLimits(width, height, policy) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 ||
      (policy !== 'strict' && policy !== 'balanced')) return null
  // Existing intro/clue/cutout limits stay strict. Ordinary answers may use a
  // small readability floor, rather than turning tiny legacy pictures into dots.
  const scale = policy === 'strict' ? MAX_IMAGE_UPSCALE
    : Math.max(MAX_IMAGE_UPSCALE, MIN_RECOGNIZABLE_EDGE / Math.max(width, height))
  return { width: width * scale, height: height * scale }
}

// Pure rules for automatic sharpening, shared by the page, the worker and the tests.
export const upscaleFactor = 4
export const enhancedSide = 900
const enoughSide = 500
const smallestSide = 80

export const needsEnhancing = (width, height) => {
  const side = Math.max(width, height)
  return side >= smallestSide && side < enoughSide && Math.min(width, height) >= 16
}

export function enhancedSize(width, height) {
  const scale = Math.min(upscaleFactor, enhancedSide / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

// Tiles overlap by 32px: 8px at each edge are unreliable and dropped, the next 16px fade into the neighbour.
const dropped = 8
const fade = 16
const overlap = 2 * dropped + fade

export function tileStarts(size, tile) {
  const starts = []
  for (let start = -dropped - fade; start + dropped + fade < size; start += tile - overlap) starts.push(start)
  return starts
}

export function blendWeights(tile) {
  const side = tile * upscaleFactor
  return Float32Array.from({ length: side }, (_, index) => {
    const edge = (Math.min(index, side - 1 - index) + .5) / upscaleFactor - dropped
    return Math.max(0, Math.min(1, edge / fade))
  })
}

// Colours under transparent pixels are arbitrary; spread the visible ones so no halo appears around a cut-out.
export function fillTransparent({ data, width, height }, passes = 6) {
  const pixels = new Uint8ClampedArray(data)
  let known = Uint8Array.from({ length: width * height }, (_, index) => data[index * 4 + 3] > 0 ? 1 : 0)
  if (known.every(Boolean)) return { data: pixels, width, height }
  for (let pass = 0; pass < passes; pass++) {
    const next = known.slice()
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const at = y * width + x
      if (known[at]) continue
      let count = 0
      const sum = [0, 0, 0]
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nx = x + dx, ny = y + dy, near = ny * width + nx
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || !known[near]) continue
        count++
        for (let channel = 0; channel < 3; channel++) sum[channel] += pixels[near * 4 + channel]
      }
      if (!count) continue
      next[at] = 1
      for (let channel = 0; channel < 3; channel++) pixels[at * 4 + channel] = sum[channel] / count
    }
    known = next
  }
  known.forEach((value, index) => { if (!value) pixels.fill(255, index * 4, index * 4 + 3) })
  return { data: pixels, width, height }
}

export function mirrored(value, size) {
  if (size === 1) return 0
  const period = 2 * (size - 1)
  const at = ((value % period) + period) % period
  return at < size ? at : period - at
}

// The model adds detail but may drift in tone. Pull every area back to the colours of the original picture.
export function matchColours(original, large) {
  const { width, height } = original
  const step = upscaleFactor
  const radius = 2
  const cell = 2 * radius + 1
  const drift = new Float32Array(width * height * 3)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let channel = 0; channel < 3; channel++) {
    let sum = 0
    for (let dy = 0; dy < step; dy++) for (let dx = 0; dx < step; dx++) sum += large.data[((y * step + dy) * large.width + x * step + dx) * 4 + channel]
    drift[(y * width + x) * 3 + channel] = original.data[(y * width + x) * 4 + channel] - sum / (step * step)
  }
  const smooth = (source, horizontal) => {
    const target = new Float32Array(source.length)
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let channel = 0; channel < 3; channel++) {
      let sum = 0
      for (let offset = -radius; offset <= radius; offset++) {
        const nx = horizontal ? mirrored(x + offset, width) : x
        const ny = horizontal ? y : mirrored(y + offset, height)
        sum += source[(ny * width + nx) * 3 + channel]
      }
      target[(y * width + x) * 3 + channel] = sum / cell
    }
    return target
  }
  const soft = smooth(smooth(drift, true), false)
  const data = new Uint8ClampedArray(large.data)
  for (let y = 0; y < large.height; y++) {
    const fy = Math.max(0, Math.min(height - 1, (y + .5) / step - .5))
    const top = Math.floor(fy), bottom = Math.min(height - 1, top + 1), v = fy - top
    for (let x = 0; x < large.width; x++) {
      const fx = Math.max(0, Math.min(width - 1, (x + .5) / step - .5))
      const left = Math.floor(fx), right = Math.min(width - 1, left + 1), u = fx - left
      const to = (y * large.width + x) * 4
      for (let channel = 0; channel < 3; channel++) {
        const at = (row, column) => soft[(row * width + column) * 3 + channel]
        data[to + channel] = large.data[to + channel] + (at(top, left) * (1 - u) + at(top, right) * u) * (1 - v)
          + (at(bottom, left) * (1 - u) + at(bottom, right) * u) * v
      }
    }
  }
  return { data, width: large.width, height: large.height }
}

// The largest average colour error (0-255) of any 8px cell in the used part of a tile, before colours are corrected.
export function tileError(input, pixels, tile) {
  const side = tile * upscaleFactor
  const cell = 8
  let worst = 0
  for (let top = dropped; top + cell <= tile - dropped; top += cell) for (let left = dropped; left + cell <= tile - dropped; left += cell) {
    let error = 0
    for (let channel = 0; channel < 3; channel++) {
      for (let y = top; y < top + cell; y++) for (let x = left; x < left + cell; x++) {
        let sum = 0
        for (let dy = 0; dy < upscaleFactor; dy++) for (let dx = 0; dx < upscaleFactor; dx++) {
          sum += pixels[((y * upscaleFactor + dy) * side + x * upscaleFactor + dx) * 3 + channel]
        }
        error += Math.abs(sum / upscaleFactor ** 2 - input[(y * tile + x) * 3 + channel])
      }
    }
    // NaN from a faulty GPU counts as an error too.
    worst = Math.max(worst, Number.isFinite(error) ? error / (3 * cell * cell) * 255 : 255)
  }
  return worst
}

// A faulty GPU can return a black or damaged picture. Compare small versions, area by area, before trusting it.
export function looksLike(before, after, average = 8, worst = 45) {
  let total = 0
  for (let index = 0; index < before.length; index += 4) {
    let difference = 0
    for (let channel = 0; channel < 3; channel++) difference += Math.abs(before[index + channel] - after[index + channel]) / 3
    if (difference > worst) return false
    total += difference
  }
  return total / (before.length / 4) <= average
}

import { wordKey } from './lesson.js'

export const objectCounts = [4, 6, 8, 12]
export const defaultObjectCount = 6
const imageIdPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i

export const isUploadedImageId = id => typeof id === 'string' && imageIdPattern.test(id)

export function eligibleObjects(items, quality, unavailable = new Set()) {
  const ids = new Set()
  const words = new Set()
  const images = new Set()
  return items.flatMap(({ vocabularyId, word, imageId }) => {
    const key = wordKey(word ?? '')
    const fingerprint = quality[imageId]?.fingerprint ?? imageId
    if (!vocabularyId || !key || !isUploadedImageId(imageId) ||
        !Object.hasOwn(quality, imageId) || unavailable.has(imageId) ||
        ids.has(vocabularyId) || words.has(key) || images.has(fingerprint)) return []
    ids.add(vocabularyId)
    words.add(key)
    images.add(fingerprint)
    return [{ vocabularyId, word: word.trim(), imageId, lowResolution: Boolean(quality[imageId].lowResolution) }]
  })
}

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function placeObjects(objects, random) {
  const columns = objects.length > 4 ? 3 : 2
  const rowCount = Math.max(1, Math.ceil(objects.length / columns))
  const objectsPerRow = Math.floor(objects.length / rowCount)
  const width = columns === 3 ? .27 : .36
  const height = .74 / rowCount
  const placed = []
  for (let row = 0; row < rowCount; row++) {
    const rowSize = objectsPerRow + (row < objects.length % rowCount ? 1 : 0)
    for (let column = 0; column < rowSize; column++) {
      const object = objects[placed.length]
      placed.push({
        ...object, id: object.vocabularyId,
        bounds: {
          x: (column + .5) / rowSize - width / 2 + (random() - .5) * .045,
          y: (row + .47) / rowCount - height / 2 + (random() - .5) * .18 / rowCount,
          width, height,
        },
      })
    }
  }
  return { rowCount, objects: placed }
}

export function hasValidPlacement(objects) {
  return objects.every(({ bounds: a }, index) => {
    if (![a.x, a.y, a.width, a.height].every(Number.isFinite) ||
        a.x < 0 || a.y < 0 || a.width <= 0 || a.height <= 0 || a.x + a.width > 1 || a.y + a.height > 1) return false
    return !objects.slice(0, index).some(({ bounds: b }) =>
      a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y)
  })
}

export function buildScene(items, requestedCount = defaultObjectCount, seed = 0) {
  if (!objectCounts.includes(requestedCount)) throw new RangeError('Invalid playground object count')
  const normalizedSeed = seed >>> 0
  const random = seededRandom(normalizedSeed)
  const pool = [...items]
  // A partial shuffle picks only the objects the scene can display.
  const count = Math.min(requestedCount, pool.length)
  for (let index = 0; index < count; index++) {
    const next = index + Math.floor(random() * (pool.length - index))
    ;[pool[index], pool[next]] = [pool[next], pool[index]]
  }
  const placement = placeObjects(pool.slice(0, count), random)
  if (!hasValidPlacement(placement.objects)) throw new Error('Invalid Magic Playground placement')
  return { version: 1, environment: 'magic-playground', seed: normalizedSeed, requestedCount, ...placement }
}

const comfortableTouch = 64

/** On a phone the scene is scaled down, so a tap just outside a small object still belongs to the nearest one. */
export function nearestObject(x, y, boxes) {
  let best = null
  for (const { id, left, right, top, bottom } of boxes) {
    const across = Math.max(left - x, 0, x - right)
    const down = Math.max(top - y, 0, y - bottom)
    if (across > Math.max(0, (comfortableTouch - (right - left)) / 2) || down > Math.max(0, (comfortableTouch - (bottom - top)) / 2)) continue
    const distance = Math.hypot(across, down)
    if (!best || distance < best.distance) best = { id, distance }
  }
  return best?.id ?? null
}

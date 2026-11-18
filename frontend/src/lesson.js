export const lessonDefaults = { mode: 'LISTEN_PICTURE', choiceCount: 2 }
export const maxLessonCards = 30

export function lessonRoomDefaults(cardCount) {
  return { introduceWords: cardCount >= 3, autoReview: true }
}

function wordKey(word) {
  return word.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()
}

export function quickWords(text, existing) {
  const seen = new Set(existing.map(wordKey))
  const duplicates = new Map()
  const words = []
  const capacity = Math.max(0, maxLessonCards - existing.length)
  let tooLong = 0
  let overCapacity = 0
  for (const line of text.split(/\r\n?|\n/u)) {
    const word = line.trim()
    if (!word) continue
    if (word.length > 100) {
      tooLong++
      continue
    }
    const key = wordKey(word)
    if (seen.has(key)) {
      duplicates.set(key, word)
      continue
    }
    seen.add(key)
    if (words.length < capacity) words.push(word)
    else overCapacity++
  }
  return { words, duplicates: [...duplicates.values()], tooLong, overCapacity }
}

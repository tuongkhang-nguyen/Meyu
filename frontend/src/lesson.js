export const lessonDefaults = { mode: 'LISTEN_PICTURE', choiceCount: 2 }
export const maxLessonCards = 30

export const lessonGameGroups = [
  { id: 'listen', label: 'Nghe', modes: ['LISTEN_PICTURE'] },
  { id: 'look', label: 'Nhìn', modes: ['PICTURE_WORD', 'MEANING_WORD', 'TRUE_FALSE', 'SENTENCE_FRAME'] },
  { id: 'speak', label: 'Nói', modes: ['SAY_IT'] },
  { id: 'group', label: 'Chơi nhóm', modes: ['RELAY'] },
]

const pictureModes = ['LISTEN_PICTURE', 'PICTURE_WORD', 'TRUE_FALSE', 'SAY_IT', 'RELAY']
const preferenceKey = id => 'little-english-quest.lesson-game.' + id

export function lessonGamePreference(id) {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey(id)))
    if (lessonGameGroups.some(group => group.modes.includes(saved?.mode))) {
      return { mode: saved.mode, choiceCount: saved.choiceCount === 3 ? 3 : 2 }
    }
  } catch {
    // Draft editing still works in browsers that block storage.
  }
  return lessonDefaults
}

export function rememberLessonGame(id, settings) {
  try {
    localStorage.setItem(preferenceKey(id), JSON.stringify(settings))
  } catch {
    // The current screen can still use the selected settings.
  }
}

export function draftChecklist(cards) {
  return {
    count: cards.length,
    words: cards.filter(card => !card.word?.trim()),
    pictures: cards.filter(card => !card.picture),
    meanings: cards.filter(card => !card.meaning?.trim()),
    blanks: cards.filter(card => {
      const prompt = card.readPrompt ?? ''
      const first = prompt.indexOf('___')
      return first < 0 || first !== prompt.lastIndexOf('___')
    }),
  }
}

export function gameReadiness(mode, count, draft) {
  const minimum = mode === 'RELAY' ? 4 : mode === 'SAY_IT' ? 1 : mode === 'TRUE_FALSE' ? 2 : count
  const needsPictures = pictureModes.includes(mode)
  const requirement = `Từ ${minimum} thẻ${needsPictures ? ' có hình' : mode === 'MEANING_WORD' ? ' có nghĩa' : ''}` +
    (mode === 'SENTENCE_FRAME' ? ' · mỗi câu có một chỗ trống ___' : '')
  const missing = [
    draft.count < minimum && `Thiếu ${minimum - draft.count} thẻ`,
    draft.words.length > 0 && `${draft.words.length} thẻ thiếu từ`,
    needsPictures && draft.pictures.length > 0 && `${draft.pictures.length} thẻ thiếu hình`,
    mode === 'MEANING_WORD' && draft.meanings.length > 0 && `${draft.meanings.length} thẻ thiếu nghĩa`,
    mode === 'SENTENCE_FRAME' && draft.blanks.length > 0 && `${draft.blanks.length} câu cần đúng một chỗ trống`,
  ].filter(Boolean)
  return { requirement, missing, minimum }
}

export function lessonRoomDefaults(cardCount) {
  return { introduceWords: cardCount >= 3, autoReview: true }
}

export function wordKey(word) {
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

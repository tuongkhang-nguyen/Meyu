export const lessonDefaults = { mode: 'LISTEN_PICTURE', choiceCount: 2 }
export const maxLessonCards = 200

export const lessonGameGroups = [
  { id: 'listen', label: 'Nghe', modes: ['LISTEN_PICTURE'] },
  { id: 'look', label: 'Nhìn', modes: ['PICTURE_WORD', 'WORD_RACE', 'MEANING_WORD', 'TRUE_FALSE', 'SENTENCE_FRAME', 'GUESS_PICTURE'] },
  { id: 'spell', label: 'Đánh vần', modes: ['MISSING_LETTERS'] },
  { id: 'speak', label: 'Nói', modes: ['LUCKY_WHEEL'] },
]

const pictureModes = ['LISTEN_PICTURE', 'PICTURE_WORD', 'TRUE_FALSE', 'SAY_IT']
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
    letterWords: cards.filter(card => card.word?.trim() && !/^[a-z]+(?:[ '’-]+[a-z]+)*$/i.test(card.word.trim())),
    pictures: cards.filter(card => !card.picture || card.picture.kind === 'PLACEHOLDER'),
    meanings: cards.filter(card => !card.meaning?.trim()),
    blanks: cards.filter(card => {
      const prompt = card.readPrompt ?? ''
      const first = prompt.indexOf('___')
      return first < 0 || first !== prompt.lastIndexOf('___')
    }),
  }
}

export function minimumCards(mode, count) {
  if (mode === 'WORD_RACE') return 0
  return ['SAY_IT', 'MISSING_LETTERS', 'GUESS_PICTURE'].includes(mode) ? 1
    : ['TRUE_FALSE', 'FIND_OBJECTS', 'LUCKY_WHEEL'].includes(mode) ? 2 : count
}

export function gameReadiness(mode, count, draft, letters, allowDefaultImages = false) {
  const spelling = mode === 'MISSING_LETTERS'
  const mystery = mode === 'GUESS_PICTURE'
  const minimum = minimumCards(mode, count)
  if (mode === 'WORD_RACE') {
    return { requirement: 'Có ít nhất một câu hỏi hợp lệ trong các dạng đã chọn', missing: [], minimum }
  }
  const needsPictures = !allowDefaultImages && (pictureModes.includes(mode) || (spelling && (letters?.difficulty ?? 'EASY') === 'EASY'))
  const requirement = `Từ ${minimum} thẻ${needsPictures || mystery ? ' có hình' : mode === 'MEANING_WORD' ? ' có nghĩa' : ''}` +
    (mode === 'SENTENCE_FRAME' ? ' · mỗi câu có một chỗ trống ___' : '')
  const missing = [
    (mystery ? draft.count - draft.pictures.length : draft.count) < minimum && (mystery ? 'Cần ít nhất 1 từ có hình' : `Thiếu ${minimum - draft.count} thẻ`),
    draft.words.length > 0 && `${draft.words.length} thẻ thiếu từ`,
    spelling && draft.letterWords?.length > 0 && `${draft.letterWords.length} thẻ có từ không hợp lệ`,
    needsPictures && draft.pictures.length > 0 && `${draft.pictures.length} thẻ thiếu hình`,
    mode === 'MEANING_WORD' && draft.meanings.length > 0 && `${draft.meanings.length} thẻ thiếu nghĩa`,
    mode === 'SENTENCE_FRAME' && draft.blanks.length > 0 && `${draft.blanks.length} câu cần đúng một chỗ trống`,
  ].filter(Boolean)
  return { requirement, missing, minimum }
}

/** Only a 1–1 lesson has a chosen child. In a class the children type their own names. Word Race is always 1–1. */
export function roomSeating(mode, pupilIds, oneToOne) {
  const solo = mode === 'WORD_RACE' || Boolean(oneToOne)
  return { oneToOne: solo, chosen: solo ? pupilIds.slice(0, 1) : [] }
}

export const roomDefaults = { introduceWords: true, autoReveal: true }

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

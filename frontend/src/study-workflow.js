import { lessonRows, codeOf, availableRows, groups } from './curriculum-data.js'

export function studyStage({ source, bookCode, unitCode, lessonId, game, pickedGame }) {
  if (source === 'lessons') return lessonId ? 3 : 1
  if (source !== 'curriculum') return 0
  if (!bookCode || !unitCode) return 1
  return game || pickedGame ? 3 : 2
}

export function restoreStudyChoice(saved, book, unit, initialLesson) {
  const fallback = { unit, lessons: initialLesson ? [initialLesson] : null, items: null }
  if (!saved || saved.unit !== unit || (saved.lessons !== null && !Array.isArray(saved.lessons)) ||
      (saved.items !== null && !Array.isArray(saved.items))) return fallback
  const valid = new Set(lessonRows(book, unit).map(row => codeOf('Lessons', row)))
  const lessons = saved.lessons === null ? null : saved.lessons.filter(code => valid.has(code))
  const table = groups.includes(saved.table) ? saved.table : undefined
  const selection = { unit, lessons, table, items: null }
  if (table && saved.items !== null) {
    const ids = new Set(availableRows(book, selection, table).map(row => codeOf(table, row)))
    selection.items = saved.items.filter(code => ids.has(code))
  }
  return selection
}

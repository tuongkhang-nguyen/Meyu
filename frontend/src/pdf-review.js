// Rules of the PDF picture review: what MeYu picks by itself, what waits for the teacher, and how a long book is saved.
export const savingSize = 20

export const candidateKey = (code, candidate) => code + '/' + candidate
export const goodBackground = status => status === 'PROCESSED' || status === 'BORDER_REMOVED'

// Reliable: the teacher cut it, the word is printed right beside it, or Excel names this very spot in this file.
export const isTrusted = (match, candidate) => Boolean(candidate) && (Boolean(candidate.manual) || match.status === 'HIGH_CONFIDENCE'
  || match.source === 'COORDINATE' && ['VERIFIED', 'PAGE_MATCH'].includes(match.cropStatus))

// Pictures found against what Excel says are only used one by one.
export const canAcceptTogether = (match, candidate) => Boolean(candidate) && (Boolean(candidate.manual) ||
  match.source !== 'EXCEL_CONFLICT' && !['SOURCE_MISMATCH', 'INVALID'].includes(match.cropStatus))

export const reviewGroup = state => state === 'accepted' ? 'accepted' : state === 'pending' ? 'pending' : 'missing'

// Always one part, so a cover can be saved on its own.
export function savingParts(items, size = savingSize) {
  const parts = []
  for (let start = 0; start < items.length; start += size) parts.push(items.slice(start, start + size))
  return parts.length ? parts : [[]]
}

// The first picture also loads the sharpening model, so its time says little about the others.
export const tooSlowToSharpen = (took, left, first = false) => took > 40_000 || !first && took * left > 5 * 60_000

// After a lost answer: did this part reach the curriculum?
export function partLanded(codes, before, now, cover = false) {
  if (!now || now.revision <= before.revision) return false
  const keyOf = (book, code) => book.tables.Vocabulary?.find(row => row.fields.vocabulary_code === code)?.fields.image_key || ''
  const changed = codes.filter(code => keyOf(now, code) && keyOf(now, code) !== keyOf(before, code))
  return codes.length ? changed.length === codes.length : cover && Boolean(now.info.fields.image_key)
}

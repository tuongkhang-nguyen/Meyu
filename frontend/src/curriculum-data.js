import { base } from './base.js'
export const pdfUploadLimit = 100 * 1024 * 1024
export const curriculumApi = base + '/api/curricula'
export const groups = ['Vocabulary', 'Grammar', 'Phonics', 'Sentences']
export const groupNames = {
  Curriculum: 'Giáo trình', Units: 'Chủ đề', Lessons: 'Bài học', Vocabulary: 'Từ vựng',
  Grammar: 'Ngữ pháp', Phonics: 'Ngữ âm', Sentences: 'Mẫu câu',
}
export const keys = {
  Curriculum: 'curriculum_code', Units: 'unit_code', Lessons: 'lesson_code', Vocabulary: 'vocabulary_code',
  Grammar: 'grammar_code', Phonics: 'phonics_code', Sentences: 'sentence_code',
}
export const pdfCropFields = ['crop_x', 'crop_y', 'crop_width', 'crop_height']
export const pdfSourceFields = ['pdf_page', 'image_group', 'image_order', 'image_label', 'pdf_source_sha256', 'pdf_sha256', ...pdfCropFields]
export const fieldNames = {
  pdf_page: 'Trang trong tệp PDF', image_group: 'Nhóm ảnh', image_order: 'Thứ tự trong nhóm',
  image_label: 'Chú thích ảnh', pdf_source_sha256: 'Phiên bản PDF', pdf_sha256: 'Phiên bản PDF nguồn',
  crop_x: 'Mép trái vùng cắt', crop_y: 'Mép trên vùng cắt', crop_width: 'Chiều rộng vùng cắt', crop_height: 'Chiều cao vùng cắt',
  curriculum_code: 'Mã giáo trình', unit_code: 'Mã chủ đề', lesson_code: 'Mã bài học',
  vocabulary_code: 'Mã từ vựng', phonics_code: 'Mã ngữ âm', sentence_code: 'Mã mẫu câu',
  grammar_code: 'Mã ngữ pháp', title: 'Tên', description: 'Mô tả', edition: 'Phiên bản', level: 'Cấp độ',
  unit_number: 'Số chủ đề', lesson_number: 'Số bài học', topic: 'Chủ điểm', unit_type: 'Loại chủ đề',
  lesson_type: 'Loại bài học', sort_order: 'Thứ tự', objectives: 'Mục tiêu học tập', notes: 'Ghi chú',
  word: 'Từ tiếng Anh', sound: 'Âm hoặc chữ cái', sound_position: 'Vị trí âm trong từ', meaning: 'Nghĩa tiếng Việt',
  example: 'Ví dụ', read_prompt: 'Câu cô đọc qua Meet', image_key: 'Ảnh dùng chung', pattern: 'Cấu trúc',
  explanation: 'Giải thích', prompt: 'Câu hỏi', answer: 'Câu trả lời mẫu', accepted_answers: 'Đáp án khác (cách nhau bằng |)',
}
export const choiceNames = {
  STARTER: 'Khởi động', STANDARD: 'Chủ đề thường', REVIEW: 'Ôn tập', FLUENCY: 'Luyện lưu loát', OTHER: 'Khác',
  WORDS: 'Từ vựng', GRAMMAR: 'Ngữ pháp', SONG: 'Bài hát', PHONICS: 'Ngữ âm', READING: 'Đọc',
  LISTENING: 'Nghe', SPEAKING: 'Nói', WRITING: 'Viết', SKILLS: 'Kỹ năng',
}
export const rowsOf = (book, table) => book?.tables[table] ?? []
export const codeOf = (table, row) => row.fields[keys[table]]
export const labelOf = row => row.fields.title || row.fields.word || row.fields.prompt
export const ordered = rows => [...rows].sort((a, b) => Number(a.fields.sort_order) - Number(b.fields.sort_order))
export const lessonRows = (book, unit) => ordered(rowsOf(book, 'Lessons').filter(row => row.fields.unit_code === unit))
export const assetUrl = asset => base + '/api/lessons/images/' + asset.id
export const curriculumPath = base + '/lessons?view=curricula'
export const gamesPath = base + '/lessons?view=games'
export const wordRacePreviewPath = gamesPath + '&game=WORD_RACE'
export const studyPath = (fields = {}) => base + '/lessons?' + new URLSearchParams({ view: 'study',
  ...Object.fromEntries(Object.entries(fields).filter(([, value]) => value)),
})

export function availableRows(book, selection, table) {
  const lessons = new Set(selection.lessons ?? lessonRows(book, selection.unit).map(row => row.fields.lesson_code))
  return rowsOf(book, table).filter(row => row.lessons.some(code => lessons.has(code)))
}

export function selectedRows(book, selection) {
  if (!selection?.table) return []
  const codes = selection.items == null ? null : new Set(selection.items)
  return availableRows(book, selection, selection.table).filter(row => !codes || codes.has(codeOf(selection.table, row)))
}

export function selectionForRoom(book, selection) {
  return {
    curriculum: book.info.fields.curriculum_code,
    unit: selection.unit,
    lessons: selection.lessons ?? [],
    items: selectedRows(book, selection).map(row => ({ table: selection.table, code: codeOf(selection.table, row) })),
  }
}

export function selectLesson(book, selection, code, checked) {
  const all = lessonRows(book, selection.unit).map(row => codeOf('Lessons', row))
  const current = selection.lessons ?? all
  const next = checked ? [...new Set([...current, code])] : current.filter(item => item !== code)
  const scoped = { ...selection, lessons: next.length === all.length ? null : next }
  if (selection.items == null) return scoped
  const previousRows = new Set(availableRows(book, selection, selection.table))
  const chosen = new Set(selection.items)
  return { ...scoped, items: availableRows(book, scoped, selection.table).filter(row =>
    chosen.has(codeOf(selection.table, row)) || !previousRows.has(row) || (checked && row.lessons.includes(code)))
    .map(row => codeOf(selection.table, row)) }
}

export function selectContent(book, selection, code, checked) {
  const codes = new Set(selectedRows(book, selection).map(row => codeOf(selection.table, row)))
  if (checked) codes.add(code)
  else codes.delete(code)
  return { ...selection, items: [...codes] }
}

export function teachingContent(book, selection, sources, mode) {
  const tables = [...new Set(mode ? sources[mode] ?? [] : Object.values(sources).flat())]
    .filter(table => availableRows(book, selection, table).length)
  const table = tables.includes(selection.table) ? selection.table : tables[0]
  return { tables, selection: { ...selection, table, items: table === selection.table ? selection.items : null } }
}

export function studyGameContent(book, choice, sources, mode) {
  const { selection } = teachingContent(book, choice, sources, mode)
  const empty = choice.lessons?.length === 0 || choice.items?.length === 0
  const compatible = choice.items == null || sources[mode].includes(choice.table)
  const rows = !empty && compatible ? selectedRows(book, selection) : []
  const request = !empty && compatible ? selectionForRoom(book, selection) : null
  // An unfiltered scope lets the game resolve all supported material from the selected lessons.
  if (request && choice.items == null) request.items = []
  return { selection, rows, request, empty }
}

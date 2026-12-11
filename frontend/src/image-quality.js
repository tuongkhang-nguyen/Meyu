import { codeOf, lessonRows, rowsOf } from './curriculum-data.js'

export const qualityLabels = {
  low: 'Thấp', medium: 'Trung bình', fair: 'Khá', good: 'Tốt', excellent: 'Rất tốt',
  missing: 'Thiếu ảnh', broken: 'Ảnh lỗi', unknown: 'Chưa xác định',
}

export function imageQuality(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return 'unknown'
  const side = Math.max(width, height)
  return side < 200 ? 'low' : side < 400 ? 'medium' : side < 600 ? 'fair' : side < 900 ? 'good' : 'excellent'
}

export function qualityRows(book, unit, lesson) {
  const lessons = lesson ? new Set([lesson]) : unit ? new Set(lessonRows(book, unit).map(row => codeOf('Lessons', row))) : null
  return rowsOf(book, 'Vocabulary').filter(row => !lessons || row.lessons.some(code => lessons.has(code)))
}

export function qualityForRow(row, assets, metadata) {
  const key = row.fields.image_key
  if (!key) return { quality: 'missing' }
  const asset = assets.get(key)
  if (!asset) return { quality: 'missing' }
  const info = metadata.get(asset.id)
  if (!info) return { quality: 'unknown', asset }
  const quality = info.status === 'AVAILABLE' ? imageQuality(info.width, info.height)
    : info.status === 'MISSING' ? 'missing' : info.status === 'UNREADABLE' ? 'broken' : 'unknown'
  return { ...info, quality, asset }
}

export function qualityMatches(quality, filter) {
  return !filter || (filter === 'attention' ? ['low', 'missing', 'broken'].includes(quality) : quality === filter)
}

export function qualityCounts(items) {
  const counts = Object.fromEntries(Object.keys(qualityLabels).map(key => [key, 0]))
  for (const item of items) counts[item.quality]++
  return counts
}

export function batches(values, size) {
  const unique = [...new Set(values.filter(Boolean))]
  const result = []
  for (let start = 0; start < unique.length; start += size) result.push(unique.slice(start, start + size))
  return result
}

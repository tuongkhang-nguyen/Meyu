import { codeOf } from './curriculum-data.js'

export const recoveryBatchSize = 20

export function hasRecoveryCrop(row) {
  const f = row.fields
  if (!/^[0-9]+$/.test(f.pdf_page ?? '') || Number(f.pdf_page) < 1 || Number(f.pdf_page) > 300) return false
  const raw = ['crop_x', 'crop_y', 'crop_width', 'crop_height'].map(key => f[key])
  if (raw.some(value => value == null || String(value).trim() === '')) return false
  const [x,y,w,h] = raw.map(Number)
  return [x,y,w,h].every(Number.isFinite) && x >= 0 && y >= 0 && w > 0 && h > 0 && x < 1 && y < 1 && x+w <= 1.000001 && y+h <= 1.000001
}

export function recoveryBatches(items, low = true, missing = true) {
  const seen = new Set()
  const eligible = items.filter(item => {
    const code = codeOf('Vocabulary', item.row)
    if (!code || seen.has(code) || !(low && item.quality === 'low' || missing && ['missing','broken'].includes(item.quality))) return false
    seen.add(code)
    return true
  })
  const batches = []
  for (let i=0;i<eligible.length;i+=recoveryBatchSize) batches.push(eligible.slice(i,i+recoveryBatchSize))
  return batches
}

export function recoverySizeComparison(oldSize, newSize) {
  const valid = size => size?.width > 0 && size?.height > 0 && Number.isFinite(size.width) && Number.isFinite(size.height)
  if (!valid(newSize)) return 'unknown'
  if (!valid(oldSize)) return 'new'
  return Math.max(newSize.width,newSize.height) > Math.max(oldSize.width,oldSize.height) &&
    newSize.width * newSize.height > oldSize.width * oldSize.height ? 'larger' : 'not-larger'
}

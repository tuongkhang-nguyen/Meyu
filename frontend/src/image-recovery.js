import { codeOf } from './curriculum-data.js'

/** Words whose picture is missing, broken or too small, each once. */
export function recoveryTargets(items) {
  const seen = new Set()
  return items.filter(item => {
    const code = codeOf('Vocabulary', item.row)
    if (!code || seen.has(code) || !['low', 'missing', 'broken'].includes(item.quality)) return false
    seen.add(code)
    return true
  })
}

export function recoverySizeComparison(oldSize, newSize) {
  const valid = size => size?.width > 0 && size?.height > 0 && Number.isFinite(size.width) && Number.isFinite(size.height)
  if (!valid(newSize)) return 'unknown'
  if (!valid(oldSize)) return 'new'
  return Math.max(newSize.width,newSize.height) > Math.max(oldSize.width,oldSize.height) &&
    newSize.width * newSize.height > oldSize.width * oldSize.height ? 'larger' : 'not-larger'
}

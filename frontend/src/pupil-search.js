import { searchText } from './unit-collection.js'

// Ít bé thì cô nhìn một lượt là thấy hết. Nhiều hơn thì cần ô tìm và danh sách xếp theo tên.
export const manyPupils = 8
const collator = new Intl.Collator('vi', { numeric: true })
const byName = (one, other) => collator.compare(one.name, other.name) || collator.compare(one.note ?? '', other.note ?? '')

export function findPupils(pupils, query) {
  const words = searchText(query).split(' ')
  return pupils.filter(pupil => { const text = searchText(pupil.name + ' ' + (pupil.note ?? '')); return words.every(word => text.includes(word)) }).sort(byName)
}

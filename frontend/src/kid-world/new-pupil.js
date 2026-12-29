import { genders } from './catalog.js'
import { createKid } from './kid-state.js'
import { stateOf } from './pupils.js'

// Hồ sơ của một bé mới với ngoại hình gợi ý theo giới tính. Cô chỉnh thêm sau ở Không gian của bé.
export function newPupil({ name, note = '', gender }) {
  const { look } = genders.find(item => item.value === gender)
  return { name, note, gender, state: stateOf(createKid({ id: 'new', name, look })) }
}

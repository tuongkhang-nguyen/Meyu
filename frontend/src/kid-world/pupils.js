import { base } from '../base.js'
import { findItem, findSpace, flowerColors } from './catalog.js'
import { createKid, roomsWith } from './kid-state.js'

// Hồ sơ thật của bé trên máy chủ. earned: tổng sao bé kiếm được, chỉ tăng. state.spent: số sao đã đổi.
export const pupilEndpoint = base + '/api/pupils'
const flowersPerGame = 3

export const isPupil = data => typeof data?.id === 'string' && typeof data.name === 'string' && typeof data.revision === 'string'
  && Number.isInteger(data.earned) && Number.isInteger(data.state?.spent)
export const isPupilList = data => Array.isArray(data) && data.every(isPupil)

const flowersOf = pupil => Math.min(flowerColors.length, pupil.games * flowersPerGame)

export function toKid(pupil) {
  const { look, owned, rooms, walls, pal, petAcc, wish, spent } = pupil.state
  return { ...createKid({ id: pupil.id, name: pupil.name, note: pupil.note, gender: pupil.gender, look }),
    owned, rooms: roomsWith(rooms.length ? rooms : ['bedroom'], owned), walls, pal, petAcc, wish,
    total: pupil.earned, wallet: pupil.earned - spent, flowers: flowersOf(pupil) }
}

export function stateOf({ look, owned, rooms, walls, pal, petAcc, wish, total, wallet }) {
  return { look, owned, rooms, walls, pal, petAcc, wish, spent: total - wallet }
}

// Sao bé vừa kiếm trong lớp được cộng thêm, còn những gì đang đổi trên màn hình thì giữ nguyên.
export function catchUp(kid, pupil) {
  return { ...kid, name: pupil.name, note: pupil.note, total: pupil.earned, wallet: kid.wallet + pupil.earned - kid.total, flowers: flowersOf(pupil) }
}

const changedParts = (base, mine, theirs) => ({ ...theirs, ...Object.fromEntries(Object.entries(mine).filter(([key, value]) => base[key] !== value)) })

// Hai nơi cùng sửa một bé. Lấy bản trên máy chủ, thêm những gì bé vừa đổi so với base. Không đủ sao cho cả hai thì trả về null.
export function mergeStates(base, mine, current) {
  const theirs = current.state
  const list = (name, price) => {
    const added = mine[name].filter(id => !base[name].includes(id) && !theirs[name].includes(id))
    const removed = base[name].filter(id => !mine[name].includes(id) && theirs[name].includes(id))
    const cost = ids => ids.reduce((sum, id) => sum + (price(id) ?? 0), 0)
    return { ids: [...theirs[name].filter(id => !removed.includes(id)), ...added], cost: cost(added) - cost(removed) }
  }
  const owned = list('owned', id => findItem(id)?.price), rooms = list('rooms', id => findSpace(id)?.price)
  const spent = theirs.spent + owned.cost + rooms.cost
  if (spent < 0 || spent > current.earned) return null
  const pick = name => mine[name] === base[name] ? theirs[name] : mine[name]
  return { look: changedParts(base.look, mine.look, theirs.look), owned: owned.ids, rooms: rooms.ids, walls: changedParts(base.walls, mine.walls, theirs.walls),
    pal: pick('pal'), petAcc: changedParts(base.petAcc, mine.petAcc, theirs.petAcc), wish: pick('wish'), spent }
}

const ordered = value => Array.isArray(value) || !value || typeof value !== 'object' ? value
  : Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]))
export const sameState = (one, other) => JSON.stringify(ordered(one)) === JSON.stringify(ordered(other))


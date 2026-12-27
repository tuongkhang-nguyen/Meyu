import { allItems, findItem, findSpace, flowerColors, genders, suits } from './catalog.js'
import { plainLook } from './drawings.js'
import { dresses } from './hero-styles.js'
import { canFollow } from './pet-homes.js'

const wearable = new Set(Object.keys(plainLook))
const removable = new Set(['hat', 'glasses', 'neck', 'hand', 'back', 'mark'])
const dyeOf = { top: 'topDye', bottom: 'bottomDye', shoes: 'shoeDye' }
// Những áo che hết quần.
const coversLegs = [...dresses, 'astro', 'aodai']

// Mặc một món lên người. Áo quần mới về màu gốc của nó. Chọn quần khi đang mặc váy liền thì đổi sang áo thun để thấy quần.
export function dressed(look, slot, value) {
  const next = { ...look, [slot]: value }
  if (dyeOf[slot] && value !== look[slot]) next[dyeOf[slot]] = 'own'
  return (slot === 'bottom' || slot === 'bottomDye') && coversLegs.includes(look.top) ? { ...next, top: 'tee', topDye: 'own' } : next
}
const undoLimit = 20

// gender: 'girl' hoặc 'boy', quyết định kiểu tóc và trang phục nào hiện ra. Để trống thì hiện tất cả. flowers: số hoa đã nở trong vườn hoa.
export function createKid({ id, name, note = '', gender = '', look, stars = 0, flowers = 0 }) {
  const start = { ...plainLook, ...look }
  // Kiểu cô chọn lúc tạo là của bé, đổi sang kiểu khác rồi vẫn quay lại được.
  const given = allItems.filter(item => wearable.has(item.slot) && start[item.slot] === item.value).map(item => item.id)
  return { id, name, note, gender, look: start, wallet: stars, total: stars, owned: given, rooms: ['bedroom'], walls: {}, pal: '', petAcc: {},
    wish: '', flowers, undo: [] }
}

export const wallOf = (kid, space) => kid.walls[space] ?? 'plain'
export const isOpen = (kid, space) => kid.rooms.includes(space) || findSpace(space)?.price === 0
export const petsOf = kid => kid.owned.filter(id => id.startsWith('pet:')).map(id => id.slice(4))

export function owns(kid, item) {
  return item.opens ? isOpen(kid, item.opens) : !item.price || kid.owned.includes(item.id)
}

export function inUse(kid, item, space) {
  if (item.care || item.act || item.opens) return false
  if (item.space) return kid.owned.includes(item.id)
  if (item.slot === 'pet') return kid.pal === item.value
  if (item.slot === 'acc') return kid.petAcc[space] === item.value
  if (item.slot === 'wall') return wallOf(kid, space) === item.value
  return kid.look[item.slot] === item.value
}

function remember(kid, cost = 0) {
  const { owned, rooms, look, walls, petAcc, pal, wish } = kid
  return { ...kid, undo: [...kid.undo, { cost, owned, rooms, look, walls, petAcc, pal, wish }].slice(-undoLimit) }
}

function apply(kid, item, space) {
  const on = inUse(kid, item, space)
  // Chỉ thú nuôi mới đi theo bé. Thú hoang dã sống ở nơi của mình.
  if (item.slot === 'pet') return canFollow(item.value) ? { ...kid, pal: on ? '' : item.value } : kid
  if (item.slot === 'acc') return petsOf(kid).includes(space) ? { ...kid, petAcc: { ...kid.petAcc, [space]: on ? '' : item.value } } : kid
  if (item.slot === 'wall') return { ...kid, walls: { ...kid.walls, [space]: item.value } }
  if (wearable.has(item.slot)) return { ...kid, look: on ? removable.has(item.slot) ? { ...kid.look, [item.slot]: 'none' } : kid.look : dressed(kid.look, item.slot, item.value) }
  return kid
}

// space: nơi bé đang ở, hoặc con thú đang được mặc đồ.
// Dùng món đã có: mặc vào, cởi ra, đổi màu tường hoặc rủ bạn thú đi cùng.
export function useItem(kid, item, space) {
  return owns(kid, item) ? apply(remember(kid), item, space) : kid
}

// Đổi sao lấy món đồ hoặc mở một không gian. Món đã có hoặc chưa đủ sao thì không đổi gì.
// unlimited: cô dùng thử với sao không giới hạn, ví của bé giữ nguyên.
export function buy(kid, item, space, unlimited = false) {
  const cost = unlimited ? 0 : item.price
  if (owns(kid, item) || cost > kid.wallet || item.space && !isOpen(kid, item.space)) return kid
  const paid = { ...remember(kid, cost), wallet: kid.wallet - cost, wish: kid.wish === item.id ? '' : kid.wish }
  if (item.opens) return { ...paid, rooms: [...kid.rooms, item.opens] }
  return apply({ ...paid, owned: [...kid.owned, item.id] }, item, space)
}

// Hoàn tác trả lại đủ sao đã tiêu. Sao bé nhận sau đó vẫn giữ nguyên.
export function undo(kid) {
  const last = kid.undo.at(-1)
  if (!last) return kid
  const { cost, ...before } = last
  return { ...kid, ...before, wallet: kid.wallet + cost, undo: kid.undo.slice(0, -1) }
}

export function earn(kid, stars) {
  return { ...kid, wallet: kid.wallet + stars, total: kid.total + stars }
}

export const growFlowers = (kid, count) => ({ ...kid, flowers: Math.min(flowerColors.length, kid.flowers + count) })
export const toggleWish = (kid, id) => ({ ...kid, wish: kid.wish === id ? '' : id })

// Bé chưa có giới tính (tạo từ bản cũ): bỏ những kiểu không hợp, trả lại sao đã đổi và mặc kiểu ban đầu thay vào.
export function setGender(kid, gender) {
  const wrong = kid.owned.map(findItem).filter(item => item && !suits(gender, item))
  const first = { ...plainLook, ...genders.find(item => item.value === gender).look }
  const look = Object.fromEntries(Object.entries(kid.look).map(([slot, value]) => [slot, suits(gender, { slot, value }) ? value : first[slot]]))
  const changed = allItems.filter(item => wearable.has(item.slot) && look[item.slot] === item.value && kid.look[item.slot] !== item.value).map(item => item.id)
  const refund = Math.min(kid.total - kid.wallet, wrong.reduce((sum, item) => sum + item.price, 0))
  return { ...kid, gender, look, wallet: kid.wallet + refund, wish: suits(gender, findItem(kid.wish) ?? {}) ? kid.wish : '', undo: [],
    owned: [...new Set([...kid.owned.filter(id => !wrong.some(item => item.id === id)), ...changed])] }
}

function grown(kid, items, { rooms = [], look, ...extra }) {
  const list = items.map(findItem), spent = list.reduce((sum, item) => sum + item.price, 0) + rooms.reduce((sum, id) => sum + findSpace(id).price, 0)
  return { ...kid, look: { ...kid.look, ...look }, owned: [...new Set([...kid.owned, ...items])], rooms: [...kid.rooms, ...rooms], wallet: kid.total - spent, ...extra }
}

// Ba bé mẫu ở ba giai đoạn khác nhau. Sao trong ví luôn bằng tổng sao trừ số đã đổi.
export function sampleKids() {
  return [
    grown(createKid({ id: 'an', name: 'An', note: 'Đã học khoảng 21 buổi', gender: 'girl', look: {}, stars: 860, flowers: 12 }),
      ['hair:bob', 'top:overall', 'bottom:jeans', 'shoes:star', 'hat:flower', 'glasses:round', 'hat:bucket', 'hat:bear', 'top:polo', 'top:sailor', 'bottom:pleat', 'shoes:mary', 'neck:scarf', 'back:bag', 'rug', 'painting', 'plant', 'teddy', 'lamp',
        'kettle', 'cups', 'pet:cat', 'acc:scarf'],
      { rooms: ['kitchen', 'play'], look: { hair: 'bob', top: 'overall', bottom: 'jeans', shoes: 'star', hat: 'flower' },
        pal: 'cat', petAcc: { cat: 'scarf' }, wish: 'back:wings' }),
    grown(createKid({ id: 'minh', name: 'Minh', note: 'Đã học khoảng 5 buổi', gender: 'boy', look: { hair: 'spiky', skin: '#dfa77a', topColor: '#5b8ed6' }, stars: 200, flowers: 8 }),
      ['top:hoodie', 'glasses:round', 'rug', 'teddy'],
      { rooms: ['kitchen'], look: { top: 'hoodie', glasses: 'round' }, wish: 'pet:dog' }),
    createKid({ id: 'bo', name: 'Bo', note: 'Buổi đầu tiên', gender: 'boy', look: { hair: 'short', topColor: '#5b8ed6' }, stars: 40, flowers: 3 }),
  ]
}

const version = 1
// Bé mẫu lưu trên trình duyệt từ trước khi có mục giới tính thì lấy theo bé mẫu hiện tại.
function withGender(kid) {
  const gender = kid.gender || sampleKids().find(sample => sample.id === kid.id)?.gender
  return gender && !kid.gender ? setGender(kid, gender) : kid
}

export function saveKids({ kids, current }) {
  return JSON.stringify({ version, current, kids: kids.map(kid => ({ ...kid, undo: [] })) })
}

const isKid = kid => Boolean(kid) && typeof kid.id === 'string' && typeof kid.name === 'string' && Array.isArray(kid.owned)
  && Array.isArray(kid.rooms) && Number.isInteger(kid.wallet) && Boolean(kid.look)

// Một món có thể được chuyển sang không gian khác. Bé đã có món nào thì vào được nơi đang đặt món đó.
export const roomsWith = (rooms, owned) => [...new Set([...rooms, ...owned.map(id => findItem(id)?.space).filter(Boolean)])]

// Dữ liệu cũ hoặc hỏng thì quay về các bé mẫu.
export function restoreKids(text) {
  try {
    const saved = JSON.parse(text)
    if (saved?.version === version && Array.isArray(saved.kids) && saved.kids.length && saved.kids.every(isKid)) {
      const kids = saved.kids.map(kid => withGender({ ...createKid({ flowers: kid.words, ...kid }), ...kid, look: { ...plainLook, ...kid.look }, owned: kid.owned.filter(findItem), rooms: roomsWith(kid.rooms.filter(findSpace), kid.owned),
        pal: canFollow(kid.pal) ? kid.pal : '', undo: [] }))
      return { kids, current: kids.some(kid => kid.id === saved.current) ? saved.current : kids[0].id }
    }
  } catch { /* dùng bé mẫu */ }
  const kids = sampleKids()
  return { kids, current: kids[0].id }
}

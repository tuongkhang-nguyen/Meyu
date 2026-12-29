import { findItem, findPet, findSpace, tabs } from './catalog.js'

const quietAfter = 20000

// Tên lạ hoặc thiếu thì thay bằng chỗ mặc định để màn hình cô luôn vẽ được. null: bé không ở trong không gian.
export function readPlace(frame) {
  if (!frame || frame.o || !tabs.some(tab => tab.id === frame.t)) return null
  const item = id => findItem(id) ? id : ''
  return { tabId: frame.t, space: findSpace(frame.s) ? frame.s : 'bedroom', groupId: frame.g ?? '', partId: frame.b ?? '', den: findPet(frame.d) ? frame.d : 'cat',
    selId: item(frame.c), first: frame.i ?? '', count: frame.m ?? 3, x: frame.x, y: frame.y, using: frame.u ?? '', carry: item(frame.h), lit: (frame.l ?? []).filter(findItem) }
}

export const isQuiet = (frame, now = performance.now()) => Boolean(readPlace(frame)) && now - frame.touchedAt >= quietAfter

export function placeText(frame) {
  const place = readPlace(frame)
  if (!place) return frame?.o ? 'đang ở phòng chờ' : 'đang mở phòng'
  if (place.selId) return 'đang xem ' + findItem(place.selId).en
  if (place.tabId === 'hero') return 'đang chọn trang phục'
  if (place.tabId === 'pet') return 'đang ở với bạn ' + findPet(place.den).vi
  return 'đang ở ' + findSpace(place.space).name.toLowerCase()
}

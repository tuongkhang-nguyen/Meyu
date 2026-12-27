import { thingRatio } from './catalog.js'
import { nearOf, petSizes } from './pet-homes.js'
import { depth, heightOf, widthOf } from './scale.js'
import { poseHeight } from './hero-drawing.js'

// Tính chỗ và hình của bé, thú và món đồ đang dùng. Mọi vị trí theo % khung cảnh, neo ở giữa đáy.
const heroWidth = 240, stageRatio = 800 / 580, footGap = 24, hipGap = 86
const between = (value, low, high) => Math.max(low, Math.min(high, value))

// Khung vẽ của thú khi ngồi và khi nằm. Cả hai cùng một tỉ lệ nên nằm thì thấp hơn.
const petView = { sit: [134, 170], lie: [160, 132] }
export function petWidth(pet, lies, zoom, near) {
  const [width] = petView[lies ? 'lie' : 'sit']
  return widthOf({ cm: petSizes[pet] }, width / petView.sit[1], zoom, near)
}
export const petHeight = (width, lies) => heightOf(width, petView[lies ? 'lie' : 'sit'][0] / petView[lies ? 'lie' : 'sit'][1])

export const placeNear = (space, y) => depth(y, space.outdoor && !space.inside)
export const heroHeight = (width, pose, bust) => heightOf(width, bust ? 1 : heroWidth / poseHeight(pose))
export const itemHeight = item => heightOf(item.at[2], thingRatio(item.art ?? item.id))

// Chỗ của bé lúc dùng món đồ. onItem: bé ở trên hoặc trong món đồ chứ không đứng dưới sàn.
export function childUsing(space, item, use) {
  const [ix, iy, iw] = item.at, ih = itemHeight(item), middle = ix + (use.x ?? 0) * iw
  const size = near => { const width = space.me[2] * near; return [width, width / heroWidth * stageRatio] }
  const look = { pose: use.pose, prop: use.prop, mood: use.mood }
  if (use.at) {
    const [x, y] = use.at, [width] = size(use.near ?? placeNear(space, y))
    return { ...look, at: [x, y, width], flip: ix < x, onItem: Boolean(use.near) }
  }
  if (use.sleep) {
    const [width, unit] = size(item.near), [fx, fy] = use.sleep, face = 122
    return { at: [ix + (fx - .5) * iw, iy - (1 - fy) * ih + face / 2 * unit, width * face / heroWidth], only: 'face', mood: 'sleep', turn: -78, onItem: true }
  }
  if (use.bath !== undefined || use.aboard !== undefined) {
    const [width, unit] = size(item.near), chin = use.bath !== undefined
    return { at: [middle, iy - (chin ? use.bath * ih - 27 * unit : use.aboard * ih - 4 * unit), width * 156 / heroWidth], only: 'bust', mood: chin ? '' : 'happy', onItem: true }
  }
  if (use.seat !== undefined || use.stand !== undefined) {
    const [width, unit] = size(item.near)
    return { ...look, at: [middle, iy + (use.seat !== undefined ? hipGap * unit - use.seat * ih : footGap * unit - use.stand * ih), width], onItem: true }
  }
  if (use.back) return { ...look, at: [middle, iy - use.back, size(placeNear(space, iy - use.back))[0]] }
  const y = between(iy + 1, space.floor + 1, 97), [width] = size(placeNear(space, y)), side = use.side ?? (ix > 50 ? -1 : 1)
  return { ...look, at: [between(ix + side * (iw / 2 + width * .2 + (use.gap ?? 0)), 6, 94), y, width], flip: side > 0 }
}

// Chỗ của thú khi sinh hoạt trong nhà của nó.
export function petUsing(home, act) {
  const use = act.use, [ix, iy, iw] = act.at, ih = itemHeight(act), lies = Boolean(use.lie), size = near => petWidth(home.pet, lies, home.zoom, near) * (use.shrink ?? 1)
  const mood = use.lie && !use.awake ? 'sleep' : use.mood ?? 'happy', look = { mood, stage: lies ? 'lie' : '' }
  // path: các điểm trên sườn dốc theo phần của món đồ, thú dừng ở điểm cuối.
  if (use.path) {
    const spots = use.path.map(([fx, fy, turn]) => [ix + (fx - .5) * iw, iy - (1 - fy) * ih, turn]), [ex, ey] = spots.at(-1)
    return { ...look, at: [ex, ey, size(nearOf(home, iy))], from: spots.map(([x, y, turn]) => [x - ex, y - ey, turn]), flip: use.flip, onItem: true }
  }
  if (use.at) return { ...look, at: [...use.at, size(nearOf(home, use.at[1]))], flip: use.flip }
  if (use.stand !== undefined) return { ...look, at: [ix + (use.x ?? 0) * iw, iy - use.stand * ih, size(nearOf(home, iy))], onItem: true, clip: use.clip }
  const width = size(nearOf(home, iy)), side = use.side ?? 1
  return { ...look, at: [ix + side * (iw / 2 + width / 2 + (use.gap ?? 0)), iy - (use.itemFront ? 1.5 : 0), width], flip: side < 0 }
}

// Vật thể phụ khi dùng món đồ: nước rơi, chim đậu, tàu chạy...
export function extrasOf(use, item, body, zoom) {
  const [bx, by, bw] = body.at, [ix, iy, iw] = item.at, ih = itemHeight(item), bh = body.height
  return (use.extras ?? []).map((extra, index) => {
    const ratio = thingRatio(extra.item), side = body.flip ? -1 : 1
    const width = extra.fit ? iw : widthOf(extra, ratio, zoom, extra.near ?? (extra.me ? body.near : item.near ?? body.near))
    // grip: điểm của hình phụ nằm đúng chỗ neo, ví dụ đầu dây diều ở tay bé.
    const [gx, gy] = extra.grip ?? [.5, 1], [px, py] = extra.fit ? [ix, iy] : extra.to ?? (extra.me ? [bx + side * extra.me[0] * bw, by - extra.me[1] * bh] : [ix + extra.it[0] * iw, iy - extra.it[1] * ih])
    const x = px + side * (.5 - gx) * width, y = py + (1 - gy) * heightOf(width, ratio)
    return { key: 'extra-' + index, kind: 'thing', item: extra.item, at: [x, y, width], anim: extra.anim ?? '', still: true, lift: extra.layer ?? 1, under: extra.under, pivot: extra.pivot,
      ...(extra.grip ? { flip: side < 0, origin: (side < 0 ? 1 - gx : gx) * 100 + '% ' + gy * 100 + '%' } : {}) }
  })
}

// Tâm xoay của xích đu nằm ở xà ngang, đổi sang % của từng hình để mọi phần cùng đung đưa.
export function pivotOf(item, pivot, [x, y, width], height) {
  const top = item.at[1] - pivot * itemHeight(item)
  return ((item.at[0] - x + width / 2) / width * 100).toFixed(1) + '% ' + ((top - y + height) / height * 100).toFixed(1) + '%'
}

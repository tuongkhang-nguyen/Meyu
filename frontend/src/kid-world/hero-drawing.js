// Hình vẽ của bé. Tách riêng để phòng học dùng được mà không phải tải mọi đồ vật.
import { unitsPerCm } from './scale.js'
import { bottomColors, covering, dresses, longSleeves, shoeColors, shortPants, skirts, styles, topColors } from './hero-styles.js'

// topColor: màu áo thun cô chọn lúc tạo bé. topDye, bottomDye, shoeDye, eyeColor: 'own' là giữ màu gốc, hoặc một mã màu bé đổi được.
export const plainLook = { skin: '#f8d3b4', hair: 'pony', hairColor: '#3a2a2a', eyes: 'round', eyeColor: 'own', mouth: 'smile', mark: 'none', top: 'tee', topColor: '#7cc3a2', topDye: 'own',
  bottom: 'shorts', bottomDye: 'own', shoes: 'sneaker', shoeDye: 'own', hat: 'none', glasses: 'none', neck: 'none', back: 'none', hand: 'none' }
const isColor = value => /^#[0-9a-f]{6}$/i.test(value)

export function tone(hex, k) {
  const n = parseInt(hex.slice(1), 16), t = k < 0 ? 0 : 255, a = Math.abs(k)
  return 'rgb(' + [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v + (t - v) * a)).join(',') + ')'
}
export function oval(x, y, a, b = a) { return `M${x - a} ${y}a${a} ${b} 0 1 0 ${2 * a} 0a${a} ${b} 0 1 0 ${-2 * a} 0Z` }
export function box(x, y, w, h, r = 6) { return `M${x + r} ${y}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - 2 * r}q0 ${r} ${-r} ${r}h${-(w - 2 * r)}q${-r} 0 ${-r} ${-r}v${-(h - 2 * r)}q0 ${-r} ${r} ${-r}Z` }
export function star(x, y, r, inner = .5) {
  let d = ''
  for (let i = 0; i < 10; i++) { const q = i % 2 ? r * inner : r, a = -Math.PI / 2 + i * Math.PI / 5; d += (i ? 'L' : 'M') + (x + q * Math.cos(a)).toFixed(1) + ' ' + (y + q * Math.sin(a)).toFixed(1) }
  return d + 'Z'
}
// pose gồm các từ: sit (ngồi ghế, thả chân), floor (ngồi xếp bằng dưới đất) hoặc kick (co chân đá), và một kiểu tay: hold (ôm bằng hai tay), right (cầm tay phải),
// mouth (đưa lên miệng), up (với lên cao), drum (hai tay đánh xuống).
// prop: món bé đang cầm { item, cm, grip: [ngang, dọc] là chỗ tay nắm, turn: độ nghiêng, flip: lật ngang }, vẽ đúng tỉ lệ với bé.
export const shade = 'rgba(58,44,36,.15)'
const hipLine = 208
const footOf = pose => pose.includes('floor') ? hipLine + 26 : pose.includes('sit') ? hipLine + 58 : 308
// Chiều cao khung vẽ của bé theo tư thế, bề rộng luôn là 240.
export const poseHeight = (pose = '') => footOf(pose) + 62
// thing: cách vẽ món bé đang cầm, chỉ cần khi có prop.
export function hero(look, only, mood, pose, prop, thing) {
  const words = pose.split(' '), sits = words.includes('sit'), onFloor = words.includes('floor'), kicks = words.includes('kick'), arms = ['hold', 'right', 'mouth', 'up', 'drum'].find(word => words.includes(word)) ?? ''
  const hr = 47, hy = 82, sy = 135, hip = hipLine, foot = footOf(pose), sw = 32, hw = 28, lw = 20, aw = 16, cx = 120, out = []
  let slot = 'body', swing
  const T = (c, k) => tone(c, k), O = oval, S = star
  const f = (d, c) => out.push({ slot, d, fill: c, stroke: 'none', sw: 0, tf: swing })
  const l = (d, c, w) => out.push({ slot, d, fill: 'none', stroke: c, sw: w, tf: swing })
  const X = v => cx + hr * v, Y = v => hy + hr * v
  const u = d => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => X(Number(a)).toFixed(1) + ' ' + Y(Number(b)).toFixed(1))
  const skin = look.skin, skinD = T(skin, -.13), hc = look.hairColor, hcD = T(hc, -.22), hcL = T(hc, .28)
  const raised = mood === 'happy' && !arms, holds = look.hand && look.hand !== 'none' && !arms
  const free = holds && !raised, inFront = side => [cx + side * (arms === 'drum' ? 34 : 19), sy + (arms === 'drum' ? 58 : 47)]
  const bend = side => { const [hx, hy2] = inFront(side); return `M${cx + side * (sw - 5)} ${sy + 11}Q${cx + side * (sw + 17)} ${sy + 46} ${hx} ${hy2}` }
  const both = arms === 'hold' || arms === 'drum'
  const armL = both ? bend(-1) : raised ? `M${cx - sw + 5} ${sy + 11}Q${cx - sw - 20} ${sy + 20} ${cx - sw - 27} ${sy - 18}` : `M${cx - sw + 5} ${sy + 11}Q${cx - sw - 13} ${sy + 36} ${cx - sw - 11} ${hip - 4}`
  const handL = both ? inFront(-1) : raised ? [cx - sw - 27, sy - 20] : [cx - sw - 11, hip - 1]
  const bent = free || arms === 'right'
  const armR = both ? bend(1) : arms === 'mouth' ? `M${cx + sw - 5} ${sy + 11}Q${cx + sw + 30} ${sy + 34} ${cx + 21} ${sy - 1}` : raised || arms === 'up' ? `M${cx + sw - 5} ${sy + 11}Q${cx + sw + 20} ${sy + 20} ${cx + sw + 27} ${sy - 18}` : bent ? `M${cx + sw - 5} ${sy + 11}Q${cx + sw + 14} ${sy + 58} ${cx + sw + 27} ${sy + 34}` : `M${cx + sw - 5} ${sy + 11}Q${cx + sw + 13} ${sy + 36} ${cx + sw + 11} ${hip - 4}`
  const handR = both ? inFront(1) : arms === 'mouth' ? [cx + 20, sy - 3] : raised || arms === 'up' ? [cx + sw + 27, sy - 20] : bent ? [cx + sw + 28, sy + 31] : [cx + sw + 11, hip - 1]
  const top = look.top, suit = top === 'astro', dress = dresses.includes(top)
  const topC = isColor(look.topDye) ? look.topDye : topColors[top] ?? look.topColor
  const topD = T(topC, -.12), kn = hip + (foot - hip) * .4
  const bt = top === 'aodai' ? 'slacks' : look.bottom, bc = top === 'aodai' ? '#fffaf0' : isColor(look.bottomDye) ? look.bottomDye : bottomColors[bt] ?? '#4f7f9e', bd = T(bc, -.18)
  const pen = { f, l, u, O, S, B: box, X, Y, hr, hc, hcD, skin, skinD, topC, topD, bd, lw, kn, foot, onFloor, sits, freckle: T(skin, -.34), hidden: covering.includes(look.hat) }
  // Kiểu nào không có hình riêng ở phần đang vẽ thì bỏ qua.
  const extra = (name, ...more) => styles[name]?.(pen, ...more)

  const carried = ([hx, hy2]) => {
    if (!prop) return
    const { shapes, view } = thing(prop.item, prop.tint), k = prop.cm * unitsPerCm / view[3], [gx, gy] = prop.grip ?? [.5, .5]
    const at = `translate(${hx} ${hy2}) rotate(${prop.turn ?? 0}) scale(${(prop.flip ? -k : k).toFixed(3)} ${k.toFixed(3)}) translate(${-gx * view[2]} ${-gy * view[3]})`
    for (const shape of shapes) if (shape.fill !== shade) out.push({ ...shape, slot: 'prop', tf: at })
  }

  slot = 'shadow'; if (!sits) f(O(cx, foot + (onFloor ? 2 : 6), onFloor ? 74 : 58, 9), 'rgba(58,44,36,.16)')

  slot = 'back'
  const bk = look.back
  if (bk === 'wings') for (const m of [-1, 1]) {
    f(`M${cx + m * 14} ${sy + 22}C${cx + m * 50} ${sy - 52} ${cx + m * 104} ${sy - 44} ${cx + m * 96} ${sy + 8}C${cx + m * 92} ${sy + 32} ${cx + m * 60} ${sy + 36} ${cx + m * 14} ${sy + 30}Z`, '#a9dcf2')
    f(`M${cx + m * 14} ${sy + 28}C${cx + m * 56} ${sy + 26} ${cx + m * 88} ${sy + 46} ${cx + m * 70} ${sy + 74}C${cx + m * 52} ${sy + 88} ${cx + m * 26} ${sy + 64} ${cx + m * 14} ${sy + 38}Z`, '#d3b8f2')
    f(O(cx + m * 72, sy - 8, 13, 10), '#ffffff'); f(O(cx + m * 54, sy + 56, 8, 7), '#ffffff')
  }
  if (bk === 'cape') { const hem = hip + (onFloor ? 14 : 52); f(`M${cx - sw + 6} ${sy}L${cx - sw - 28} ${hem}Q${cx} ${hem + 18} ${cx + sw + 28} ${hem}L${cx + sw - 6} ${sy}Z`, '#d9473f'); f(`M${cx + 6} ${sy}L${cx + sw + 28} ${hem}Q${cx + 34} ${hem + 10} ${cx + 16} ${hem + 10}Z`, '#b83730') }
  if (bk === 'bag') { f(box(cx - sw - 21, sy - 2, 2 * sw + 42, hip - sy + 8, 18), '#3f9c86'); f(box(cx - sw - 21, sy + 34, 2 * sw + 42, 12, 4), '#2f7d6b') }

  extra('behind:' + bk)

  slot = 'hairBack'
  const h = look.hair
  extra('back:' + h)
  if (h === 'bob') f(`M${X(-1.1)} ${Y(-.1)}C${X(-1.2)} ${Y(-1.45)} ${X(1.2)} ${Y(-1.45)} ${X(1.1)} ${Y(-.1)}L${X(1.16)} ${Y(.72)}Q${X(1.1)} ${Y(1.02)} ${X(.8)} ${Y(.98)}L${X(-.8)} ${Y(.98)}Q${X(-1.1)} ${Y(1.02)} ${X(-1.16)} ${Y(.72)}Z`, hcD)
  if (h === 'long') f(`M${X(-1.08)} ${Y(-.1)}C${X(-1.2)} ${Y(-1.45)} ${X(1.2)} ${Y(-1.45)} ${X(1.08)} ${Y(-.1)}C${X(1.1)} ${Y(.8)} ${X(1.42)} ${Y(1.3)} ${X(1.18)} ${Y(2.05)}Q${X(.6)} ${Y(2.3)} ${X(0)} ${Y(2.05)}Q${X(-.6)} ${Y(2.3)} ${X(-1.18)} ${Y(2.05)}C${X(-1.42)} ${Y(1.3)} ${X(-1.1)} ${Y(.8)} ${X(-1.08)} ${Y(-.1)}Z`, hcD)
  if (h === 'pony') { f(`M${X(.55)} ${Y(-.85)}C${X(1.5)} ${Y(-1.35)} ${X(1.95)} ${Y(-.3)} ${X(1.62)} ${Y(.75)}C${X(1.52)} ${Y(1.1)} ${X(1.3)} ${Y(1.05)} ${X(1.32)} ${Y(.75)}C${X(1.4)} ${Y(.1)} ${X(1.2)} ${Y(-.4)} ${X(.7)} ${Y(-.5)}Z`, hcD); f(O(X(.86), Y(-.78), hr * .15), '#f08d3c') }
  if (h === 'buns') for (const m of [-1, 1]) { f(O(X(m * .78), Y(-.98), hr * .4), hc); f(O(X(m * .84), Y(-.9), hr * .24), hcD) }
  if (h === 'curly') for (const [a, b, r] of [[-1, .35, .34], [1, .35, .34], [-1.1, -.15, .38], [1.1, -.15, .38], [-.9, -.65, .42], [.9, -.65, .42], [-.45, -1, .42], [.45, -1, .42], [0, -1.1, .4]]) f(O(X(a), Y(b), hr * r), hcD)
  if (h === 'braids') for (const m of [-1, 1]) { for (const [a, b] of [[1.06, .5], [1.14, .86], [1.16, 1.22]]) f(O(X(m * a), Y(b), hr * .23), b > 1 ? hcD : hc); f(O(X(m * 1.15), Y(1.45), hr * .11), '#e8566f'); f(`M${X(m * 1.15)} ${Y(1.5)}l${-hr * .14} ${hr * .3}h${hr * .28}Z`, hcD) }

  slot = 'body'
  const lx = [cx - hw * .52, cx + hw * .52]
  // Chân đá: cả ống quần, chân và giày bên phải cùng xoay quanh hông.
  const eachLeg = draw => lx.forEach((x, i) => { swing = kicks && i ? `rotate(-34 ${x} ${hip})` : undefined; draw(x, i); swing = undefined })
  if (!onFloor) eachLeg(x => { l(`M${x} ${hip}L${x} ${foot - 10}`, suit ? topC : skin, suit ? lw + 6 : lw); if (!suit && look.shoes !== 'sandal') l(`M${x} ${foot - 22}L${x} ${foot - 12}`, '#ffffff', lw + 1) })
  slot = 'shoes'
  let sh = shoeColors[look.shoes] ?? shoeColors.sneaker
  if (isColor(look.shoeDye)) sh = [look.shoeDye, look.shoes === 'light' || look.shoes === 'hightop' ? sh[1] : T(look.shoeDye, -.25), look.shoes === 'sneaker' ? '#fffaf0' : sh[2]]
  if (look.shoes === 'sandal') sh = [only === 'shoes' ? '#ecd2ac' : skin, sh[1], isColor(look.shoeDye) ? look.shoeDye : sh[2]]
  if (!onFloor) eachLeg((x, i) => {
    const m = i ? 1 : -1, tall = look.shoes === 'boots' || look.shoes === 'rain'
    if (tall) f(box(x - lw * .68, foot - 38, lw * 1.36, 38, 6), sh[0])
    if (look.shoes === 'hightop') f(box(x - lw * .66, foot - 27, lw * 1.32, 28, 5), sh[0])
    if (look.shoes === 'bunny') for (const q of [-5, 5]) { f(O(x + m * 5 + q, foot - 21, 4, 10), sh[0]); f(O(x + m * 5 + q, foot - 21, 1.8, 6.5), sh[1]) }
    f(`M${x - m * lw * .72} ${foot + 4}V${foot - 9}Q${x - m * lw * .6} ${foot - 16} ${x + m * 2} ${foot - 15}Q${x + m * lw * .55} ${foot - 13} ${x + m * lw * 1.02} ${foot - 4}V${foot + 4}Z`, sh[0])
    l(`M${x - m * lw * .62} ${foot + 4}H${x + m * lw * .94}`, sh[1], 5)
    if (tall) l(`M${x - lw * .5} ${foot - 34}H${x + lw * .5}`, sh[2], 5)
    else if (look.shoes === 'star') f(S(x + m * 4, foot - 6, 7), sh[2])
    else if (look.shoes === 'mary') { l(`M${x - lw * .55} ${foot - 15}H${x + lw * .55}`, sh[1], 4.5); f(O(x + m * 5, foot - 14, 2.8), sh[2]) }
    else if (look.shoes === 'sandal') l(`M${x - lw * .5} ${foot - 16}H${x + lw * .5}M${x - m * lw * .3} ${foot - 6}L${x + m * lw * .8} ${foot - 6}`, sh[2], 5)
    else if (look.shoes === 'bunny') { for (const q of [0, 8]) f(O(x + m * (3 + q), foot - 7, 1.7), sh[2]); f(O(x + m * 7.5, foot - 2.5, 2, 1.5), '#e8566f') }
    else if (look.shoes === 'hightop') { l(`M${x - 5} ${foot - 22}h10M${x - 5} ${foot - 15}h10`, sh[2], 3); f(O(x + m * lw * .72, foot - 2, 6, 5), sh[1]) }
    else if (look.shoes === 'football') l(`M${x - 6} ${foot - 8}q6 6 14 1M${x - 7} ${foot + 9}v2M${x + 6} ${foot + 9}v2`, sh[2], 3.4)
    else if (look.shoes === 'light') { l(`M${x - 5} ${foot - 11}l5 4 6 -5`, sh[2], 3.4); for (const q of [-7, 0, 7]) f(O(x + q, foot + 4, 1.7), '#fffbe0') }
    else l(`M${x - 4} ${foot - 11}l8 3`, sh[2], 3.4)
    if (look.shoes === 'skate') for (const q of [-.4, .55]) f(O(x + m * lw * q, foot + 9, 4), sh[1])
  })

  slot = 'bottom'
  // Ngồi xếp bằng: đầu gối mở sang hai bên, hai cẳng chân bắt chéo phía trước, mũi giày ló ra dưới gối.
  if (onFloor) {
    const skirted = dress || skirts.includes(bt), wide = suit ? lw + 6 : lw + 1, cloth = suit ? topC : dress || skirted ? skin : bc
    const shin = suit ? topC : skirted || shortPants.includes(bt) ? skin : bc, drape = dress ? topC : bc
    for (const m of [-1, 1]) {
      slot = 'bottom'; l(`M${cx + m * 13} ${hip}Q${cx + m * 34} ${hip} ${cx + m * 46} ${hip + 11}`, m > 0 && cloth === bc ? bd : cloth, wide)
    }
    if (!dress && !suit) f(box(cx - hw - 3, hip - 18, 2 * hw + 6, 34, 9), bc)
    if (suit) f(box(cx - hw - 4, hip - 12, 2 * hw + 8, 28, 8), topC)
    for (const m of [-1, 1]) {
      slot = 'bottom'; l(`M${cx + m * 46} ${hip + 12}Q${cx + m * 18} ${hip + 20} ${cx - m * 12} ${hip + 19}`, m > 0 ? T(shin.startsWith('#') ? shin : skin, -.1) : shin, wide - 2)
      slot = 'shoes'; f(O(cx - m * 25, hip + 20, 15, 9.5), sh[0]); l(`M${cx - m * 14} ${hip + 27}H${cx - m * 36}`, sh[1], 4)
      if (look.shoes === 'star') f(S(cx - m * 26, hip + 18, 6), sh[2]); else if (look.shoes === 'bunny') f(O(cx - m * 30, hip + 19, 1.8), sh[2]); else l(`M${cx - m * 21} ${hip + 14}l${-m * 6} 5`, sh[2], 3)
    }
    slot = 'bottom'
    if (skirted) {
      const low = top === 'princess' || !dress && bt === 'maxi' ? 22 : 11
      f(`M${cx - hw - 1} ${hip - 18}H${cx + hw + 1}L${cx + 58} ${hip + low - 4}Q${cx + 54} ${hip + low + 6} ${cx + 38} ${hip + low}Q${cx} ${hip + low - 9} ${cx - 38} ${hip + low}Q${cx - 54} ${hip + low + 6} ${cx - 58} ${hip + low - 4}Z`, drape)
      l(`M${cx - hw} ${hip - 17}H${cx + hw}`, top === 'princess' ? '#ffd35c' : dress ? '#fff' : bd, 5)
    }
  } else if (!dress && !suit) {
    if (skirts.includes(bt)) {
      const w = { tutu: 28, maxi: 24 }[bt] ?? 17, e = bt === 'tutu' ? kn - 10 : bt === 'maxi' ? foot - 24 : kn - 4
      f(`M${cx - hw} ${hip - 16}H${cx + hw}L${cx + hw + w} ${e}Q${cx} ${e + 14} ${cx - hw - w} ${e}Z`, bc)
      if (bt === 'tutu') { f(`M${cx - hw} ${hip - 12}H${cx + hw}L${cx + hw + 16} ${e - 14}Q${cx} ${e} ${cx - hw - 16} ${e - 14}Z`, '#fad5e5'); for (const q of [-30, -10, 12, 32]) f(S(cx + q, e - 3, 4), '#fff') }
      else for (const q of bt === 'pleat' ? [-.8, -.4, 0, .4, .8] : [-.6, 0, .6]) l(`M${cx + q * hw} ${hip}L${cx + q * (hw + w - 3)} ${e + 3}`, bd, 2.5)
      if (bt === 'pleat') l(`M${cx - hw - w + 4} ${e - 5}Q${cx} ${e + 8} ${cx + hw + w - 4} ${e - 5}`, '#ffffff', 3)
      if (bt === 'maxi') l(`M${cx - hw - w + 4} ${e - 9}Q${cx} ${e + 4} ${cx + hw + w - 4} ${e - 9}`, '#ffe59a', 5)
    } else {
      const short = shortPants.includes(bt), e = short ? kn - 8 : foot - 20, hem = bt === 'wide' ? .98 : .78
      eachLeg((x, i) => f(`M${x - lw * .82} ${hip - 6}H${x + lw * .82}L${x + lw * (i ? hem : .74)} ${e}H${x - lw * (i ? .74 : hem)}Z`, bc))
      f(box(cx - hw - 3, hip - 18, 2 * hw + 6, 28, 9), bc)
      l(`M${cx} ${hip + 2}V${short ? hip + 11 : e - 2}`, bd, 2.5)
      eachLeg(x => l(`M${x - lw * .7} ${e - 2}H${x + lw * .7}`, bt === 'jeans' ? '#9ebbe0' : bd, 4))
      eachLeg((x, i) => extra('leg:' + bt, x, i, e))
      if (bt === 'cargo') eachLeg((x, i) => f(box(x - 7 + (i ? 4 : -4), kn - 4, 14, 15, 3), bd))
    }
  }

  slot = 'body'
  f(box(cx - 9, sy - 18, 18, 26, 7), skinD)
  slot = 'top'
  const torso = `M${cx - sw} ${sy + 12}Q${cx - sw} ${sy} ${cx - sw + 13} ${sy - 2}L${cx - 12} ${sy - 6}Q${cx} ${sy + 6} ${cx + 12} ${sy - 6}L${cx + sw - 13} ${sy - 2}Q${cx + sw} ${sy} ${cx + sw} ${sy + 12}L${cx + hw + 3} ${hip - 2}Q${cx} ${hip + 6} ${cx - hw - 3} ${hip - 2}Z`
  f(torso, topC)
  f(`M${cx + sw - 11} ${sy}Q${cx + sw} ${sy} ${cx + sw} ${sy + 12}L${cx + hw + 3} ${hip - 2}Q${cx + hw - 6} ${hip + 1} ${cx + hw - 12} ${hip + 2}Z`, topD)
  const mid = (sy + hip) / 2
  if (top === 'stripe') for (const q of [.24, .48, .72]) l(`M${cx - sw + 4} ${sy + (hip - sy) * q}H${cx + sw - 4}`, '#e0565b', 6.5)
  if (top === 'star') f(S(cx, mid - 4, 15), '#ffd35c')
  if (top === 'tee') f(`M${cx} ${mid + 6}C${cx - 18} ${mid - 6} ${cx - 8} ${mid - 17} ${cx} ${mid - 8}C${cx + 8} ${mid - 17} ${cx + 18} ${mid - 6} ${cx} ${mid + 6}Z`, T(topC, .45))
  if (top === 'hoodie') { l(`M${cx - 20} ${sy - 1}Q${cx} ${sy + 16} ${cx + 20} ${sy - 1}`, topD, 9); f(`M${cx - 17} ${mid + 8}H${cx + 17}L${cx + 21} ${hip - 5}H${cx - 21}Z`, topD); l(`M${cx - 7} ${sy + 12}v15M${cx + 7} ${sy + 12}v15`, '#fff3e2', 2.6) }
  if (top === 'overall') { f(box(cx - 19, sy + 22, 38, hip - sy - 20, 6), '#4a7bb5'); l(`M${cx - 15} ${sy + 24}L${cx - 19} ${sy + 1}M${cx + 15} ${sy + 24}L${cx + 19} ${sy + 1}`, '#4a7bb5', 7); f(box(cx - 10, sy + 34, 20, 15, 4), '#3b659a'); f(O(cx - 15, sy + 26, 3.2), '#ffd35c'); f(O(cx + 15, sy + 26, 3.2), '#ffd35c') }
  extra('top:' + top)
  if (dress && !onFloor) {
    const e = top === 'princess' ? hip + (foot - hip) * .72 : kn + 4, w = top === 'princess' ? 38 : 22
    f(`M${cx - hw - 1} ${hip - 22}H${cx + hw + 1}L${cx + hw + w} ${e}Q${cx} ${e + 16} ${cx - hw - w} ${e}Z`, topC)
    f(`M${cx + hw - 10} ${hip - 22}H${cx + hw + 1}L${cx + hw + w} ${e}Q${cx + hw + 8} ${e + 6} ${cx + hw - 2} ${e + 8}Z`, topD)
    l(`M${cx - hw} ${hip - 20}H${cx + hw}`, top === 'princess' ? '#ffd35c' : '#fff', 6)
    if (top === 'princess') { l(`M${cx - hw - w + 5} ${e - 3}Q${cx} ${e + 12} ${cx + hw + w - 5} ${e - 3}`, '#e3d5fb', 6); for (const [a, b] of [[-26, 20], [4, 34], [26, 14], [-8, 8]]) f(S(cx + a, hip + b, 5.5), '#ffe59a') }
    extra('hem:' + top)
  }
  if (suit) { f(box(cx - 18, mid - 14, 36, 26, 6), '#c4cede'); f(O(cx - 9, mid - 5, 4), '#e8505b'); f(O(cx + 1, mid - 5, 4), '#ffd35c'); l(`M${cx - 11} ${mid + 5}h21`, '#5c6f92', 3.5); l(`M${cx - 15} ${sy - 1}Q${cx} ${sy + 9} ${cx + 15} ${sy - 1}`, '#5c86d6', 8); if (!onFloor) { eachLeg(x => l(`M${x - lw * .55} ${kn + 12}h${lw * 1.1}`, '#5c86d6', 5)); f(box(cx - hw - 4, hip - 12, 2 * hw + 8, 22, 8), topC) } }
  if (top === 'rain') { l(`M${cx} ${sy + 4}V${hip}`, '#d49b1c', 3); for (const q of [.3, .55, .8]) f(O(cx + 7, sy + (hip - sy) * q, 3), '#fff6d6'); l(`M${cx - 17} ${sy - 1}Q${cx} ${sy + 12} ${cx + 17} ${sy - 1}`, '#d49b1c', 7) }
  if (top === 'hero') { f(`M${cx - 17} ${mid - 17}H${cx + 17}L${cx + 11} ${mid + 5}L${cx} ${mid + 13}L${cx - 11} ${mid + 5}Z`, '#ffd35c'); f(S(cx, mid - 4, 10), '#d9473f'); l(`M${cx - hw} ${hip - 6}H${cx + hw}`, '#ffd35c', 7) }
  const longS = longSleeves.includes(top)
  if (arms === 'hold') carried([cx, sy + 44])
  slot = 'body'; if (!longS) { l(armL, skin, aw); l(armR, skin, aw) }
  slot = 'top'
  if (longS) { l(armL, topC, aw + 5); l(armR, topD, aw + 5) }
  else {
    const e = raised ? [-13, 17] : [-7, 31]
    l(`M${cx - sw + 5} ${sy + 11}L${cx - sw + e[0] + 2} ${sy + e[1]}`, topC, aw + 7)
    l(`M${cx + sw - 5} ${sy + 11}L${cx + sw - e[0] - 2} ${sy + e[1]}`, topD, aw + 7)
  }
  slot = 'body'; for (const [a, b] of [handL, handR]) f(O(a, b, aw * .6), suit ? '#5c86d6' : skin)
  if (bk === 'bag') { slot = 'back'; l(`M${cx - sw + 11} ${sy}Q${cx - sw + 6} ${sy + 24} ${cx - sw + 9} ${sy + 44}M${cx + sw - 11} ${sy}Q${cx + sw - 6} ${sy + 24} ${cx + sw - 9} ${sy + 44}`, '#2f7d6b', 7) }
  if (bk === 'cape') { slot = 'back'; l(`M${cx - 20} ${sy + 1}Q${cx} ${sy + 13} ${cx + 20} ${sy + 1}`, '#d9473f', 8); f(O(cx, sy + 8, 6), '#ffd35c') }
  slot = 'back'; extra('strap:' + bk)
  slot = 'neck'; extra('neck:' + look.neck)

  slot = 'head'
  for (const m of [-1, 1]) { f(O(X(m * .99), Y(.16), hr * .19), skin); f(O(X(m * 1), Y(.17), hr * .1), skinD) }
  f(`M${X(-1)} ${Y(0)}C${X(-1)} ${Y(-1.3)} ${X(1)} ${Y(-1.3)} ${X(1)} ${Y(0)}C${X(1)} ${Y(.72)} ${X(.52)} ${Y(1)} ${X(0)} ${Y(1)}C${X(-.52)} ${Y(1)} ${X(-1)} ${Y(.72)} ${X(-1)} ${Y(0)}Z`, skin)
  for (const m of [-1, 1]) f(O(X(m * .6), Y(.46), hr * .17, hr * .11), 'rgba(238,110,104,.36)')
  extra('mark:' + look.mark)
  const ey = Y(.16), ed = hr * .4, ink = '#33262b', eyes = mood === 'happy' ? 'smile' : look.eyes
  const iris = isColor(look.eyeColor) ? look.eyeColor : ''
  const eyeball = (m, big) => {
    const x = cx + m * ed
    f(O(x, ey, hr * .135 * big, hr * .185 * big), ink)
    if (iris) { f(O(x, ey + hr * .025, hr * .105 * big, hr * .14 * big), iris); f(O(x, ey + hr * .02, hr * .055 * big, hr * .08 * big), ink) }
    if (eyes === 'spark') f(O(x, ey + hr * .09, hr * .09, hr * .08), iris ? T(iris, .35) : '#7a5bb8')
    if (eyes === 'starry') f(S(x, ey + hr * .02, hr * .125), '#ffe27a')
    f(O(x - hr * .04, ey - hr * .07, hr * .055 * big), '#fff'); f(O(x + hr * .05, ey + hr * .07, hr * .028), '#fff')
  }
  for (const m of [-1, 1]) {
    const x = cx + m * ed
    if (mood === 'sleep') l(`M${x - hr * .16} ${ey}Q${x} ${ey + hr * .2} ${x + hr * .16} ${ey}`, ink, hr * .075)
    else if (eyes === 'smile' || eyes === 'wink' && m > 0) l(`M${x - hr * .15} ${ey + hr * .05}Q${x} ${ey - hr * .17} ${x + hr * .15} ${ey + hr * .05}`, ink, hr * .075)
    else {
      eyeball(m, eyes === 'spark' || eyes === 'starry' ? 1.18 : 1)
      if (eyes === 'sleepy') { f(box(x - hr * .19, ey - hr * .23, hr * .38, hr * .16, 3), skin); l(`M${x - hr * .18} ${ey - hr * .01}Q${x} ${ey - hr * .17} ${x + hr * .18} ${ey - hr * .01}`, ink, hr * .06) }
      if (eyes === 'cat') l(`M${x - m * hr * .13} ${ey - hr * .13}Q${x + m * hr * .06} ${ey - hr * .25} ${x + m * hr * .24} ${ey - hr * .2}`, ink, hr * .065)
    }
    if (eyes === 'lash') l(`M${x + m * hr * .12} ${ey - hr * .12}l${m * hr * .1} ${-hr * .07}M${x + m * hr * .14} ${ey - hr * .02}l${m * hr * .11} ${-hr * .02}`, ink, hr * .04)
    l(`M${x - hr * .13} ${Y(-.17)}Q${x} ${Y(-.25)} ${x + hr * .13} ${Y(-.17)}`, hcD, hr * .055)
  }
  l(`M${X(-.04)} ${Y(.38)}Q${X(0)} ${Y(.42)} ${X(.05)} ${Y(.38)}`, skinD, hr * .05)
  if (mood === 'happy') { f(`M${X(-.22)} ${Y(.55)}H${X(.22)}Q${X(.18)} ${Y(.85)} ${X(0)} ${Y(.85)}Q${X(-.18)} ${Y(.85)} ${X(-.22)} ${Y(.55)}Z`, '#8d2f3c'); f(O(X(0), Y(.77), hr * .11, hr * .07), '#f08a8f') }
  else if (look.mouth === 'grin' || look.mouth === 'gap') { f(u('M-.24 .56L.24 .56Q.2 .86 0 .86Q-.2 .86 -.24 .56Z'), '#8d2f3c'); f(u('M-.21 .56L.21 .56L.19 .67L-.19 .67Z'), '#fff'); if (look.mouth === 'gap') f(u('M-.07 .55L.05 .55L.05 .68L-.07 .68Z'), '#8d2f3c'); else f(O(X(0), Y(.79), hr * .1, hr * .055), '#f08a8f') }
  else if (look.mouth === 'tongue') { l(u('M-.2 .58Q0 .74 .2 .58'), '#9a3f45', hr * .06); f(u('M-.02 .67L.17 .62Q.24 .86 .1 .87Q-.02 .87 -.02 .67Z'), '#f08a8f') }
  else if (look.mouth === 'cat') l(u('M-.2 .58Q-.1 .73 0 .59Q.1 .73 .2 .58'), '#9a3f45', hr * .06)
  else if (look.mouth === 'oh') f(O(X(0), Y(.66), hr * .085, hr * .1), '#9a3f45')
  else l(`M${X(-.18)} ${Y(.58)}Q${X(0)} ${Y(.76)} ${X(.18)} ${Y(.58)}`, '#9a3f45', hr * .06)

  slot = 'hair'
  const sweep = `M${X(-1.07)} ${Y(.1)}C${X(-1.22)} ${Y(-1.5)} ${X(1.22)} ${Y(-1.5)} ${X(1.07)} ${Y(.1)}C${X(1.0)} ${Y(-.22)} ${X(.8)} ${Y(-.5)} ${X(.46)} ${Y(-.68)}C${X(.2)} ${Y(-.36)} ${X(-.4)} ${Y(-.24)} ${X(-.82)} ${Y(-.3)}Q${X(-1)} ${Y(-.16)} ${X(-1.07)} ${Y(.1)}Z`
  const fringe = `M${X(-1.08)} ${Y(.22)}C${X(-1.22)} ${Y(-1.5)} ${X(1.22)} ${Y(-1.5)} ${X(1.08)} ${Y(.22)}Q${X(.92)} ${Y(.02)} ${X(.86)} ${Y(-.3)}Q${X(.6)} ${Y(-.22)} ${X(.42)} ${Y(-.34)}Q${X(.2)} ${Y(-.2)} ${X(0)} ${Y(-.32)}Q${X(-.2)} ${Y(-.2)} ${X(-.42)} ${Y(-.34)}Q${X(-.6)} ${Y(-.22)} ${X(-.86)} ${Y(-.3)}Q${X(-.92)} ${Y(.02)} ${X(-1.08)} ${Y(.22)}Z`
  const short = u('M-1.01 -.08C-1.12 -1.38 1.12 -1.38 1.01 -.08Q.94 -.44 .66 -.58Q0 -.72 -.66 -.58Q-.94 -.44 -1.01 -.08Z')
  const mix = [16, 8, 0].map(bits => Math.round((parseInt(hc.slice(1), 16) >> bits & 255) * .5 + (parseInt(skin.slice(1), 16) >> bits & 255) * .5))
  Object.assign(pen, { sweep, fringe, short, buzz: 'rgb(' + mix.join(',') + ')', ey, eyeball })
  if (styles['hair:' + h]) extra('hair:' + h)
  else if (h === 'spiky' && pen.hidden) f(short, hc)
  else if (h === 'spiky') f(`M${X(-1.06)} ${Y(.08)}L${X(-1.28)} ${Y(-.42)}L${X(-1)} ${Y(-.5)}L${X(-1.06)} ${Y(-1.05)}L${X(-.62)} ${Y(-.95)}L${X(-.44)} ${Y(-1.45)}L${X(-.04)} ${Y(-1.08)}L${X(.34)} ${Y(-1.48)}L${X(.54)} ${Y(-1)}L${X(1.02)} ${Y(-1.12)}L${X(.98)} ${Y(-.54)}L${X(1.26)} ${Y(-.42)}L${X(1.06)} ${Y(.08)}L${X(.84)} ${Y(-.36)}L${X(.5)} ${Y(-.2)}L${X(.3)} ${Y(-.5)}L${X(-.02)} ${Y(-.18)}L${X(-.3)} ${Y(-.5)}L${X(-.56)} ${Y(-.2)}L${X(-.84)} ${Y(-.38)}Z`, hc)
  else if (h === 'curly') for (const [a, b, r] of [[-.86, -.42, .3], [.86, -.42, .3], [-.58, -.62, .34], [.58, -.62, .34], [-.2, -.72, .36], [.24, -.72, .36], [0, -.95, .4], [-.5, -.9, .36], [.5, -.9, .36]]) f(O(X(a), Y(b), hr * r), hc)
  else if (h === 'bowl') f(`M${X(-1.1)} ${Y(.26)}C${X(-1.26)} ${Y(-1.52)} ${X(1.26)} ${Y(-1.52)} ${X(1.1)} ${Y(.26)}Q${X(.96)} ${Y(.3)} ${X(.88)} ${Y(.18)}Q${X(.94)} ${Y(-.06)} ${X(.84)} ${Y(-.24)}Q${X(0)} ${Y(-.38)} ${X(-.84)} ${Y(-.24)}Q${X(-.94)} ${Y(-.06)} ${X(-.88)} ${Y(.18)}Q${X(-.96)} ${Y(.3)} ${X(-1.1)} ${Y(.26)}Z`, hc)
  else if (h === 'crew') f(short, hc)
  else if (h === 'quiff') {
    f(`M${X(-1.05)} ${Y(.06)}C${X(-1.16)} ${Y(-1.4)} ${X(1.16)} ${Y(-1.4)} ${X(1.05)} ${Y(.06)}Q${X(.98)} ${Y(-.32)} ${X(.76)} ${Y(-.52)}H${X(-.76)}Q${X(-.98)} ${Y(-.32)} ${X(-1.05)} ${Y(.06)}Z`, hcD)
    // Đội mũ thì phần tóc vuốt nằm gọn bên trong.
    if (!pen.hidden) f(`M${X(-.88)} ${Y(-.42)}C${X(-1.14)} ${Y(-.85)} ${X(-.86)} ${Y(-1.26)} ${X(-.2)} ${Y(-1.32)}C${X(.3)} ${Y(-1.42)} ${X(.72)} ${Y(-1.42)} ${X(.98)} ${Y(-1.22)}C${X(1.08)} ${Y(-.95)} ${X(1)} ${Y(-.66)} ${X(.8)} ${Y(-.46)}Q${X(.3)} ${Y(-.86)} ${X(-.88)} ${Y(-.42)}Z`, hc)
  } else f(['bob', 'long', 'buns'].includes(h) ? fringe : sweep, hc)
  if (!['curly', 'afro', 'mohawk'].includes(h)) l(`M${X(-.66)} ${Y(-.68)}Q${X(-.42)} ${Y(-.94)} ${X(-.1)} ${Y(-.98)}`, hcL, hr * .09)

  slot = 'glasses'
  const gl = look.glasses
  if (gl === 'round') { for (const m of [-1, 1]) { f(O(cx + m * ed, ey, hr * .29), 'rgba(255,255,255,.28)'); l(O(cx + m * ed, ey, hr * .29), '#3b3440', hr * .07) } l(`M${cx - ed + hr * .29} ${ey - 2}Q${cx} ${ey - 7} ${cx + ed - hr * .29} ${ey - 2}`, '#3b3440', hr * .07) }
  if (gl === 'sun') { for (const m of [-1, 1]) { f(box(cx + m * ed - hr * .31, ey - hr * .22, hr * .62, hr * .46, hr * .16), '#2f3350'); l(`M${cx + m * ed - hr * .16} ${ey + hr * .06}l${hr * .16} ${-hr * .16}`, '#8d97cc', hr * .06) } l(`M${cx - hr * .12} ${ey - 4}h${hr * .24}`, '#2f3350', hr * .09) }
  if (gl === 'starry') { for (const m of [-1, 1]) { f(S(cx + m * ed, ey, hr * .43, .58), '#f2658b'); f(S(cx + m * ed, ey, hr * .27, .58), '#ffd1de') } l(`M${cx - hr * .1} ${ey - 3}h${hr * .2}`, '#f2658b', hr * .09) }

  extra('glasses:' + gl)

  slot = 'hat'
  const ht = look.hat, dome = (a, b) => `M${X(-1.12)} ${Y(a)}C${X(-1.14)} ${Y(b)} ${X(1.14)} ${Y(b)} ${X(1.12)} ${Y(a)}Q${X(0)} ${Y(a + .16)} ${X(-1.12)} ${Y(a)}Z`
  if (ht === 'cap') { f(dome(-.42, -1.75), '#e2574c'); f(`M${X(.3)} ${Y(-1.36)}C${X(.95)} ${Y(-1.25)} ${X(1.13)} ${Y(-.9)} ${X(1.12)} ${Y(-.42)}L${X(.6)} ${Y(-.35)}Z`, '#c4433a'); f(`M${X(-1.1)} ${Y(-.5)}C${X(-1.8)} ${Y(-.42)} ${X(-1.7)} ${Y(-.08)} ${X(-.9)} ${Y(-.24)}Q${X(-.2)} ${Y(-.36)} ${X(.42)} ${Y(-.36)}Q${X(-.3)} ${Y(-.6)} ${X(-1.1)} ${Y(-.5)}Z`, '#a93329'); f(S(X(-.1), Y(-.92), hr * .24), '#fff3d6') }
  if (ht === 'beanie') { f(O(X(0), Y(-1.52), hr * .24), '#fff3d6'); f(dome(-.42, -1.8), '#5b8ed6'); l(`M${X(-.5)} ${Y(-1.12)}V${Y(-.5)}M${X(0)} ${Y(-1.32)}V${Y(-.5)}M${X(.5)} ${Y(-1.12)}V${Y(-.5)}`, '#4877bb', hr * .06); l(`M${X(-1.02)} ${Y(-.44)}Q${X(0)} ${Y(-.3)} ${X(1.02)} ${Y(-.44)}`, '#fff3d6', hr * .25) }
  if (ht === 'crown') { f(`M${X(-.66)} ${Y(-.82)}L${X(-.82)} ${Y(-1.58)}L${X(-.36)} ${Y(-1.22)}L${X(0)} ${Y(-1.78)}L${X(.36)} ${Y(-1.22)}L${X(.82)} ${Y(-1.58)}L${X(.66)} ${Y(-.82)}Q${X(0)} ${Y(-.68)} ${X(-.66)} ${Y(-.82)}Z`, '#ffcf4a'); l(`M${X(-.6)} ${Y(-.88)}Q${X(0)} ${Y(-.76)} ${X(.6)} ${Y(-.88)}`, '#e5a521', hr * .12); f(O(X(0), Y(-1.06), hr * .1), '#e8566f'); f(O(X(-.4), Y(-1.04), hr * .07), '#5fb7dc'); f(O(X(.4), Y(-1.04), hr * .07), '#5fb7dc'); for (const [a, b] of [[-.82, -1.6], [0, -1.8], [.82, -1.6]]) f(O(X(a), Y(b), hr * .08), '#fff0b8') }
  if (ht === 'wizard') { f(`M${X(-.78)} ${Y(-.72)}Q${X(-.2)} ${Y(-1.5)} ${X(.36)} ${Y(-2.2)}Q${X(.5)} ${Y(-1.4)} ${X(.78)} ${Y(-.72)}Z`, '#6b4fb3'); f(`M${X(.36)} ${Y(-2.2)}Q${X(.5)} ${Y(-1.4)} ${X(.78)} ${Y(-.72)}H${X(.36)}Z`, '#553c95'); f(O(X(0), Y(-.66), hr * 1.32, hr * .2), '#7d61c6'); l(`M${X(-.7)} ${Y(-.82)}Q${X(0)} ${Y(-.72)} ${X(.7)} ${Y(-.82)}`, '#ffd35c', hr * .13); f(S(X(-.02), Y(-1.2), hr * .19), '#ffe59a'); f(S(X(.32), Y(-1.65), hr * .11), '#ffe59a') }
  if (ht === 'cat') { for (const m of [-1, 1]) { f(`M${X(m * .32)} ${Y(-.98)}L${X(m * .86)} ${Y(-1.68)}L${X(m * 1.02)} ${Y(-.66)}Z`, '#4a4458'); f(`M${X(m * .5)} ${Y(-.98)}L${X(m * .82)} ${Y(-1.42)}L${X(m * .9)} ${Y(-.76)}Z`, '#f3a6bb') } l(`M${X(-1.0)} ${Y(-.52)}C${X(-.8)} ${Y(-1.3)} ${X(.8)} ${Y(-1.3)} ${X(1.0)} ${Y(-.52)}`, '#4a4458', hr * .1) }
  if (ht === 'flower') { l(`M${X(-1.02)} ${Y(-.42)}C${X(-.8)} ${Y(-1.18)} ${X(.8)} ${Y(-1.18)} ${X(1.02)} ${Y(-.42)}`, '#6fae62', hr * .11); for (const [a, b, c] of [[-.8, -.74, '#f7a1b8'], [-.42, -1.0, '#ffd35c'], [0, -1.08, '#f2658b'], [.42, -1.0, '#b79bec'], [.8, -.74, '#f7a1b8']]) { for (let i = 0; i < 5; i++) f(O(X(a) + hr * .13 * Math.cos(i * 1.257), Y(b) + hr * .13 * Math.sin(i * 1.257), hr * .1), c); f(O(X(a), Y(b), hr * .08), '#fff6d6') } }
  if (ht === 'helmet') { f(O(X(0), Y(-.02), hr * 1.42, hr * 1.36), 'rgba(182,221,245,.32)'); l(O(X(0), Y(-.02), hr * 1.42, hr * 1.36), '#e9eef6', hr * .13); l(`M${X(-1.08)} ${Y(-.5)}Q${X(-.86)} ${Y(-.98)} ${X(-.42)} ${Y(-1.14)}`, '#ffffff', hr * .1) }
  if (ht === 'bow') { for (const m of [-1, 1]) f(`M${X(.46)} ${Y(-.96)}L${X(.46 + m * .5)} ${Y(-1.28)}Q${X(.46 + m * .62)} ${Y(-.95)} ${X(.46 + m * .5)} ${Y(-.66)}Z`, m < 0 ? '#f2658b' : '#d94c74'); f(O(X(.46), Y(-.96), hr * .15), '#ff94b0') }

  extra('hat:' + ht)

  slot = 'hand'
  const [px, py] = handR, hd = arms ? 'none' : look.hand
  Object.assign(pen, { px, py })
  if (arms && arms !== 'hold') { carried(handR); if (arms === 'drum' && prop) { prop = { ...prop, turn: -(prop.turn ?? 0) }; carried(handL) } if (prop) { slot = 'body'; f(O(px, py, aw * .56), suit ? '#5c86d6' : skin); if (arms === 'drum') f(O(...handL, aw * .56), suit ? '#5c86d6' : skin) } }
  slot = 'hand'
  extra('hand:' + hd)
  if (hd === 'wand') { l(`M${px - 4} ${py + 12}L${px + 12} ${py - 38}`, '#8b5e3c', 5); f(S(px + 14, py - 46, 17), '#ffd35c'); f(S(px + 14, py - 46, 8), '#fff3c2') }
  if (hd === 'balloon') { l(`M${px} ${py}Q${px + 14} ${py - 34} ${px + 8} ${py - 66}`, '#8a8594', 2); f(O(px + 8, py - 94, 24, 29), '#ef6a6a'); f(O(px + 0, py - 104, 6, 9), '#ffc0bb'); f(`M${px + 8} ${py - 67}l-6 7h12Z`, '#cf4e4e') }
  if (hd === 'book') { f(box(px - 13, py - 20, 34, 30, 4), '#3f9c86'); f(box(px - 9, py - 20, 30, 26, 2), '#fff8e8'); f(box(px - 13, py - 22, 32, 27, 4), '#4db49c'); f(S(px + 3, py - 9, 8), '#ffd35c') }
  if (hd === 'cone') { f(`M${px - 9} ${py - 14}h20l-10 30Z`, '#e0a35c'); f(O(px + 1, py - 20, 13, 12), '#f8b6c8'); f(O(px + 1, py - 34, 10, 9), '#fff0cf'); f(O(px + 2, py - 43, 4), '#e2434b') }
  if (holds) { slot = 'body'; f(O(px, py + 2, aw * .52), suit ? '#5c86d6' : skin) }

  const head = ['hairBack', 'head', 'hair'], keep = { hair: head, face: head, eyes: head, mouth: head, bust: null }[only] || [only]
  const views = { eyes: [X(-.76), Y(-.6), hr * 1.52, hr * 1.52], mouth: [X(-.62), Y(-.1), hr * 1.24, hr * 1.24], neck: [cx - 42, sy - 14, 84, 84], hair: [X(-1.95), Y(-1.95), hr * 3.9, hr * 3.9], face: [X(-1.3), Y(-1.3), hr * 2.6, hr * 2.6], hat: [X(-1.6), Y(-2.3), hr * 3.2, hr * 2.5], glasses: [X(-1), Y(-.8), hr * 2, hr * 1.9], top: [cx - 74, sy - 26, 148, hip - sy + 82], bottom: [cx - 60, hip - 32, 120, foot - hip + 34], shoes: [cx - 46, foot - 54, 92, 80], back: [cx - 104, sy - 52, 208, 190], hand: [px - 40, py - 128, 96, 156], bust: [cx - 78, Y(-1.75), 156, 156] }
  if (only) return { shapes: only === 'bust' ? out : out.filter(s => keep.includes(s.slot)), view: views[only], ratio: 1 }
  const height = poseHeight(pose)
  return { shapes: out, view: [0, -34, 240, height], ratio: 240 / height }
}

import React from 'react'
import { owns } from './kid-state.js'
import { Backdrop, Sprite } from './sprite.jsx'

// Phòng thay đồ: tủ và giá treo bày đúng những món bé đang có mà chưa mặc. Bé càng đổi nhiều đồ thì tủ càng đầy.
// Tọa độ theo khung 800 x 580. box: vùng chạm để mở nhóm đồ. spots: [giữa, đáy] của từng món, width: bề rộng mỗi món.
const zones = [
  { group: 'hat', name: 'Kệ mũ', box: [28, 62, 204, 90], slots: [{ slot: 'hat', width: 78, spots: [[64, 160], [130, 160], [196, 160]] }] },
  { group: 'top', name: 'Dây treo áo', box: [28, 156, 204, 138], slots: [{ slot: 'top', width: 82, spots: [[60, 262], [107, 262], [154, 262], [201, 262]] }] },
  { group: 'bottom', name: 'Ngăn quần váy', box: [28, 298, 204, 74], slots: [{ slot: 'bottom', width: 62, spots: [[60, 374], [107, 374], [154, 374], [201, 374]] }] },
  { group: 'shoes', name: 'Kệ giày', box: [28, 376, 204, 78], slots: [{ slot: 'shoes', width: 58, spots: [[60, 460], [107, 460], [154, 460], [201, 460]] }] },
  { group: 'hair', name: 'Bàn trang điểm', box: [598, 74, 192, 258], slots: [] },
  { group: 'extras', name: 'Giá phụ kiện', box: [534, 120, 58, 336], slots: [{ slot: 'back', width: 78, spots: [[563, 222]] }, { slot: 'neck', width: 46, spots: [[563, 292]] }, { slot: 'glasses', width: 40, spots: [[694, 343]] }] },
]
const percent = (value, whole) => value / whole * 100 + '%'
const height = { hat: 2.5 / 3.2, top: 155 / 148, bottom: 134 / 120, shoes: 80 / 92, back: 190 / 208, neck: 1, glasses: .95 }
// Mỗi món trong tủ giữ màu gốc và vẽ một mình, không dính đồ bé đang mặc.
const alone = { top: 'tee', topDye: 'own', bottomDye: 'own', shoeDye: 'own', glasses: 'none', back: 'none', hand: 'none' }

function stored(kid, group, slot, count) {
  const got = item => kid.owned.indexOf(item.id)
  return group.items.filter(item => item.slot === slot && owns(kid, item) && kid.look[slot] !== item.value).sort((one, two) => got(two) - got(one)).slice(0, count)
}

export function DressingRoom({ kid, groups, active, onOpen, scale, children }) {
  // Màn nhỏ thì vùng chạm quá bé cho ngón tay, bé dùng các nút nhóm đồ bên dưới.
  const reachable = box => Math.min(box[2], box[3]) * scale >= 48
  return <>
    <Backdrop scene="dressing" />
    <span className="kw-plate" aria-hidden="true">{kid.name}</span>
    {zones.map(({ group: id, name, box, slots }) => {
      const [x, y, w, h] = box, group = groups.find(item => item.id === id)
      return <React.Fragment key={id}>
        <span className="kw-zone-light" data-on={active === id || undefined} style={{ left: percent(x, 800), top: percent(y, 580), width: percent(w, 800), height: percent(h, 580) }} />
        {slots.flatMap(({ slot, width, spots }) => stored(kid, group, slot, spots.length).map((item, index) => <span key={item.id} className="kw-stored" data-stored={item.id}
          style={{ left: percent(spots[index][0], 800), top: percent(spots[index][1] - width * height[slot], 580), width: percent(width, 800) }}>
          <Sprite kind="hero" only={slot} look={{ topColor: kid.look.topColor, skin: kid.look.skin, ...alone, [slot]: item.value }} /></span>))}
        {reachable(box) && <button type="button" className="kw-zone" data-pointer-target={'kid:zone:' + id} aria-label={name + ', mở nhóm ' + group.name} aria-pressed={active === id} title={name}
          style={{ left: percent(x, 800), top: percent(y, 580), width: percent(w, 800), height: percent(h, 580) }} onClick={() => onOpen(group)} />}
      </React.Fragment>
    })}
    {children}
  </>
}

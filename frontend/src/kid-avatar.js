import { hero, plainLook } from './kid-world/hero-drawing.js'

// Nhân vật cô tạo cho bé đi khắp phòng học bằng một chuỗi duy nhất, ví dụ "kid:hair=bob;topColor=~7cc3a2;",
// nên mọi nơi đang nhận mã nhân vật như "rabbit" đều dùng được.
const prefix = 'kid:'
export const isKidAvatar = avatar => typeof avatar === 'string' && avatar.startsWith(prefix)

// Giống hệt cách máy chủ viết, xem Pupil.avatar.
export const pupilAvatar = look => prefix + Object.keys(look).sort().map(key => key + '=' + look[key].replace('#', '~') + ';').join('')

export function kidLook(avatar) {
  const look = { ...plainLook }
  for (const part of avatar.slice(prefix.length).split(';')) {
    const at = part.indexOf('='), key = part.slice(0, at), value = part.slice(at + 1).replace('~', '#')
    if (at < 1 || !value || !Object.hasOwn(plainLook, key)) continue
    // Màu hỏng thì giữ màu mặc định, để nhân vật luôn vẽ được.
    if (plainLook[key].startsWith('#') && !/^#[0-9a-f]{6}$/i.test(value)) continue
    look[key] = value
  }
  return look
}

export const kidView = [38, -8, 164, 164]
const drawn = new Map()
// Cả nhân vật là một hình. Vẽ từng nét thì trình duyệt phải tính lại gần trăm nét ở mỗi khung hình khi xe đua nghiêng.
export function kidPicture(avatar) {
  let picture = drawn.get(avatar)
  if (!picture) {
    // Chỉ thấy từ vai trở lên, nên món cầm tay và giày không cần vẽ.
    const paths = hero({ ...kidLook(avatar), hand: 'none' }, 'bust', '', '').shapes.filter(shape => shape.slot !== 'shoes')
      .map(({ d, fill, stroke, sw, tf }) => '<path' + Object.entries({ d, fill, stroke, 'stroke-width': sw, transform: tf })
        .map(([name, value]) => value == null ? '' : ' ' + name + '="' + value + '"').join('') + '/>').join('')
    picture = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + kidView.join(' ')
      + '" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>')
    if (drawn.size > 60) drawn.clear()
    drawn.set(avatar, picture)
  }
  return picture
}

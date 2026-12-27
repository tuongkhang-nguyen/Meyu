// Thước đo chung: mọi món đồ, thú cưng và bé dùng cùng một tỉ lệ cm nên to nhỏ giống ngoài đời.
// Bé cao khoảng 110 cm. Hình bé rộng 240 nét, mỗi cm ngoài đời ứng với 2.6 nét.
export const unitsPerCm = 2.6
const heroWidth = 240, stageRatio = 800 / 580
const between = (value, low, high) => Math.max(low, Math.min(high, value))

// Càng xa (càng cao trên khung cảnh) thì càng nhỏ. Ngoài trời nhìn được xa hơn nên nhỏ nhanh hơn trong nhà.
export const depth = (y, outdoor) => outdoor ? between(.6 + (y - 62) / 34 * .4, .6, 1.02) : between(.76 + (y - 62) / 34 * .24, .76, 1.02)

// Bề rộng theo % khung cảnh của một hình cao cm (hoặc rộng wide cm) đặt ở độ sâu near.
// me: bề rộng hình bé khi đứng sát phía trước.
export const widthOf = ({ cm, wide }, ratio, me, near) => (wide ?? cm * ratio) * unitsPerCm * me / heroWidth * near
export const heightOf = (width, ratio) => width / ratio * stageRatio

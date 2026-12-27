// Các kiểu ngoại hình và trang phục của bé, mỗi kiểu một hàm vẽ theo khóa "nhóm:kiểu".
// f: tô, l: nét, u: đường vẽ quanh đầu (gốc là tâm mặt, 1 đơn vị là bán kính đầu). Thân áo dùng tọa độ thật: vai 88-152, cổ y 135, hông y 208.
const both = draw => [-1, 1].forEach(draw)
const flower = ({ f, O }, x, y, r, color, heart = '#ffe59a') => {
  for (let i = 0; i < 5; i++) f(O(x + r * Math.cos(i * 1.257 - 1.57), y + r * Math.sin(i * 1.257 - 1.57), r * .72), color)
  f(O(x, y, r * .6), heart)
}
const collar = ({ f }, color) => f('M100 132L120 146L106 156L95 138ZM140 132L120 146L134 156L145 138Z', color)
const buttons = ({ f, O }, x, ys, color) => ys.forEach(y => f(O(x, y, 2.6), color))
// Mũ che kín đỉnh đầu, nên tóc dựng phải nằm gọn bên trong.
export const covering = ['cap', 'beanie', 'wizard', 'bucket', 'straw', 'chef', 'fire', 'pirate', 'grad', 'nonla']
export const dresses = ['dress', 'princess', 'sundress', 'fairy']
export const skirts = ['skirt', 'tutu', 'pleat', 'maxi']
export const shortPants = ['shorts', 'sport']
export const longSleeves = ['hoodie', 'astro', 'rain', 'hero', 'check', 'sweater', 'denim', 'pyjama', 'aodai', 'doctor', 'chef', 'fire', 'tux', 'ninja']
export const topColors = { stripe: '#fff6e6', star: '#4e79c7', hoodie: '#ef8354', overall: '#fbe3a1', dress: '#f08fa9', princess: '#a98ae0', astro: '#eef1f6', rain: '#f6c33b', hero: '#3f6fd1',
  polo: '#4fb39a', check: '#d9534a', jersey: '#d9473f', sweater: '#3f8f7a', sailor: '#fbfaf5', denim: '#4f74a8', pyjama: '#b9c8f2', aodai: '#d9473f', doctor: '#fbfcfd', chef: '#fbfaf5',
  fire: '#e8a02c', sundress: '#ffd35c', fairy: '#8fd3c0', tux: '#3a3f55', ninja: '#39405f' }
export const bottomColors = { shorts: '#4f7f9e', jeans: '#4a6ea3', skirt: '#e0607f', tutu: '#f3b6d2', cargo: '#7d8c4f', joggers: '#5a5566',
  track: '#2f3a5f', wide: '#c49a62', check: '#8f5a48', stars: '#5d4699', slacks: '#474c5e', sport: '#d9473f', pleat: '#3f4f7a', maxi: '#4fa38f' }
// [thân giày, đế, chi tiết]
export const shoeColors = { sneaker: ['#f4f0e8', '#d3cabb', '#ef8354'], boots: ['#8a5a3c', '#5f3b26', '#c98f63'], star: ['#8a6bd1', '#5d4699', '#ffd35c'], rain: ['#e8505b', '#b93640', '#ffffff'],
  skate: ['#58c2c9', '#3a3f55', '#ffffff'], mary: ['#c93a4a', '#8f2733', '#ffd35c'], sandal: ['#c98f5f', '#8f5f3a', '#8f5f3a'], bunny: ['#f7c6d2', '#e79fb2', '#33262b'],
  hightop: ['#3f4a78', '#f4f0e8', '#ffffff'], light: ['#eef6fb', '#4fd0e8', '#f2658b'], football: ['#2f3350', '#7fc45c', '#7fc45c'] }

export const styles = {
  // ----- Tóc: back nằm sau đầu, hair nằm trước trán -----
  'back:twintails': ({ f, u, O, X, Y, hr, hc, hcD }) => both(m => {
    f(u(`M${.7 * m} -.85C${1.8 * m} -1.15 ${2.05 * m} .2 ${1.55 * m} 1.2C${1.4 * m} .95 ${1.35 * m} .2 ${.85 * m} -.3Z`), m > 0 ? hcD : hc)
    f(O(X(m), Y(-.62), hr * .16), '#e8566f')
  }),
  'back:topbun': ({ f, O, X, Y, hr, hc, hcD, hidden }) => { if (hidden) return; f(O(X(0), Y(-1.38), hr * .44, hr * .4), hc); f(O(X(.08), Y(-1.3), hr * .26, hr * .2), hcD); f(O(X(0), Y(-1.05), hr * .3, hr * .12), '#5fb7dc') },
  'back:wavy': ({ f, u, O, X, Y, hr, hcD }) => { f(u('M-1.05 -.2C-1.1 -1.3 1.1 -1.3 1.05 -.2L1.1 1.85L-1.1 1.85Z'), hcD); both(m => { for (const [a, b, r] of [[1.02, .1, .3], [1.18, .52, .32], [1.08, .95, .33], [1.22, 1.38, .33], [1, 1.78, .34], [.5, 1.92, .3]]) f(O(X(m * a), Y(b), hr * r), hcD) }); f(O(X(0), Y(1.95), hr * .32), hcD) },
  'back:lowbuns': ({ f, O, X, Y, hr, hc, hcD }) => both(m => { f(O(X(m * 1.02), Y(.72), hr * .36), hc); f(O(X(m * 1.08), Y(.78), hr * .2), hcD) }),
  'back:afro': ({ f, O, X, Y, hr, hcD, hidden }) => { if (hidden) return f(O(X(0), Y(-.02), hr * 1.32, hr * .8), hcD); f(O(X(0), Y(-.42), hr * 1.42, hr * 1.22), hcD); for (let i = 0; i < 13; i++) { const a = Math.PI * (.93 + i * 1.14 / 12); f(O(X(1.36 * Math.cos(a)), Y(-.4 + 1.2 * Math.sin(a)), hr * .28), hcD) } },
  'hair:wavy': pen => styles['hair:curtain'](pen),
  'hair:lowbuns': pen => styles['hair:curtain'](pen),
  'hair:curtain': ({ f, u, hc }) => f(u('M0 -.96C.22 -.58 .7 -.5 .88 -.08Q.96 .1 1.08 .24C1.24 -1.5 -1.24 -1.5 -1.08 .24Q-.96 .1 -.88 -.08C-.7 -.5 -.22 -.58 0 -.96Z'), hc),
  'hair:sidebraid': ({ f, O, X, Y, hr, sweep, hc, hcD }) => { f(sweep, hc); [[1, .42, .25], [1.03, .78, .24], [.97, 1.13, .22], [.9, 1.45, .19]].forEach(([a, b, r], i) => f(O(X(a), Y(b), hr * r), i % 2 ? hcD : hc)); f(O(X(.87), Y(1.66), hr * .1), '#5fb7dc'); f(`M${X(.87)} ${Y(1.7)}l${-hr * .13} ${hr * .28}h${hr * .26}Z`, hcD) },
  'hair:part': ({ f, u, hc }) => { f(u('M-1.05 .06C-1.18 -1.44 1.18 -1.44 1.05 .06Q.99 -.28 .84 -.44C.4 -.34 -.1 -.55 -.42 -.98C-.5 -.7 -.68 -.52 -.86 -.42Q-1 -.2 -1.05 .06Z'), hc) },
  'hair:messy': ({ f, u, hc }) => f(u('M-1.06 .14Q-1.32 -.1 -1.22 -.42Q-1.3 -.82 -.95 -.95Q-.96 -1.26 -.6 -1.2Q-.4 -1.46 -.1 -1.28Q.2 -1.52 .45 -1.25Q.82 -1.32 .9 -1Q1.27 -.85 1.18 -.45Q1.34 -.1 1.06 .14Q.98 -.1 .84 -.32Q.7 -.08 .5 -.38Q.35 -.08 .1 -.38Q-.1 -.06 -.32 -.38Q-.5 -.08 -.66 -.38Q-.9 -.12 -1.06 .14Z'), hc),
  'hair:fade': ({ f, u, buzz, short, hidden, hc }) => { f(short, buzz); if (!hidden) f(u('M-.88 -.5C-1.02 -1.24 -.5 -1.4 0 -1.36C.5 -1.4 1.02 -1.24 .88 -.5L.64 -.34L.42 -.56L.2 -.32L0 -.56L-.22 -.32L-.42 -.56L-.64 -.34Z'), hc) },
  'hair:mohawk': ({ f, u, buzz, short, hidden, hc }) => { f(short, buzz); if (!hidden) f(u('M-.28 -.6L-.46 -1.2L-.24 -1.18L-.2 -1.62L.04 -1.34L.24 -1.66L.28 -1.18L.46 -1.2L.28 -.6Q0 -.46 -.28 -.6Z'), hc) },
  'hair:twintails': ({ f, fringe, hc }) => f(fringe, hc),
  'hair:topbun': ({ f, sweep, hc }) => f(sweep, hc),
  'hair:afro': ({ f, O, X, Y, hr, hc, hidden }) => { for (const [a, b, r] of hidden ? [[-.92, -.4, .27], [.92, -.4, .27], [-.55, -.5, .24], [.55, -.5, .24], [0, -.55, .3]] : [[-.92, -.4, .27], [.92, -.4, .27], [-.62, -.66, .34], [.62, -.66, .34], [-.2, -.74, .34], [.22, -.74, .34], [0, -1.1, .5], [-.6, -1, .44], [.6, -1, .44]]) f(O(X(a), Y(b), hr * r), hc) },

  // ----- Hình vẽ trên má -----
  'mark:freckles': ({ f, O, X, Y, hr, freckle }) => both(m => { for (const [a, b] of [[.5, .36], [.66, .33], [.58, .47]]) f(O(X(m * a), Y(b), hr * .042), freckle) }),
  'mark:hearts': ({ f, u }) => both(m => f(u(`M${.62 * m} .62C${.62 * m - .24} .46 ${.62 * m - .12} .3 ${.62 * m} .42C${.62 * m + .12} .3 ${.62 * m + .24} .46 ${.62 * m} .62Z`), '#e8455f')),
  'mark:stars': ({ f, S, X, Y, hr }) => both(m => f(S(X(m * .62), Y(.45), hr * .17), '#f6b52c')),
  'mark:plaster': ({ f, u, O, X, Y, hr }) => { f(u('M.36 .42Q.32 .34 .42 .31L.8 .23Q.9 .22 .91 .31Q.92 .4 .83 .42L.46 .5Q.38 .52 .36 .42Z'), '#f0b98a'); f(u('M.54 .29L.71 .25L.74 .43L.57 .47Z'), '#fbdcb6'); for (const [a, b] of [[.6, .34], [.67, .39]]) f(O(X(a), Y(b), hr * .02), '#c98f5f') },
  'mark:whiskers': ({ f, l, u, O, X, Y, hr }) => { both(m => l(u(`M${.42 * m} .4L${.86 * m} .3M${.44 * m} .5L${.88 * m} .5M${.42 * m} .6L${.82 * m} .7`), '#5a4a55', hr * .04)); f(O(X(0), Y(.38), hr * .1, hr * .07), '#e8566f') },
  'mark:flag': ({ f, u, S, X, Y, hr }) => { f(u('M.42 .3L.86 .3L.86 .6L.42 .6Z'), '#d9302a'); f(S(X(.64), Y(.46), hr * .11), '#ffd93b') },
  'mark:rainbow': ({ l, u, hr }) => ['#e2574c', '#ffd35c', '#5b8ed6'].forEach((color, i) => { const r = .26 - i * .075; l(u(`M${.62 - r} .56C${.62 - r} ${.56 - r * 1.35} ${.62 + r} ${.56 - r * 1.35} ${.62 + r} .56`), color, hr * .065) }),

  // ----- Áo -----
  'top:polo': pen => { collar(pen, '#fffaf0'); pen.l('M120 147V168', pen.topD, 6); buttons(pen, 120, [152, 162], '#fffaf0') },
  'top:check': pen => { const { l, topD } = pen; l('M91 158H149M91 180H149M91 202H149', topD, 6); l('M104 142V208M136 142V208', topD, 6); l('M91 169H149M91 191H149', 'rgba(255,255,255,.5)', 2); collar(pen, topD); l('M120 148V208', 'rgba(255,255,255,.65)', 2.5) },
  'top:jersey': ({ f, l, O }) => { l('M102 134Q120 150 138 134', '#ffd35c', 6); l('M93 150V206M147 150V206', '#ffd35c', 4); l('M107 166l6 -5V194', '#fffaf0', 5.5); l(O(128, 177, 8, 15), '#fffaf0', 5.5) },
  'top:sweater': ({ l, f, S, topD }) => { l('M102 134Q120 150 138 134', topD, 8); l('M92 166l7 -8 7 8 7 -8 7 8 7 -8 7 8 7 -8 7 8', '#fff3d6', 4.5); l('M92 182l7 -8 7 8 7 -8 7 8 7 -8 7 8 7 -8 7 8', '#f2a65a', 4.5); l('M93 205H147', topD, 8); f(S(120, 193, 5), '#fff3d6') },
  'top:sailor': ({ f, l }) => { f('M92 134L104 130L120 158L136 130L148 134L144 154L128 154L120 164L112 154L96 154Z', '#3f5f9e'); l('M97 149H111L120 160L129 149H143', '#ffffff', 2.4); f('M120 162L104 156V174ZM120 162L136 156V174Z', '#e2434b'); f('M120 163L112 184L121 178L128 184Z', '#c93a4a'); l('M91 203H149', '#3f5f9e', 5) },
  'top:denim': ({ f, l, B, O, topD }) => { f('M108 131L120 142L132 131L130 210H110Z', '#fffaf0'); f('M108 130L95 137L104 156L112 142ZM132 130L145 137L136 156L128 142Z', topD); l('M110 146V209M130 146V209', '#e0a35c', 2.4); f(B(93, 163, 14, 14, 3), topD); f(B(133, 163, 14, 14, 3), topD); buttons({ f, O }, 100, [168], '#ffd35c'); buttons({ f, O }, 140, [168], '#ffd35c') },
  'top:pyjama': pen => { const { f, l, S, O } = pen; collar(pen, '#fffaf0'); l('M120 148V208', '#fffaf0', 3); buttons(pen, 120, [158, 176, 194], '#5b6fb0'); for (const [x, y] of [[102, 170], [139, 184], [104, 200]]) f(S(x, y, 6), '#fff0a8'); f('M140 158a8 8 0 1 0 5 12a7 7 0 0 1 -5 -12Z', '#fff0a8'); f(O(97, 186, 2), '#fff') },
  'top:aodai': pen => {
    const { f, l, onFloor, foot, topC, topD } = pen, hem = onFloor ? 226 : Math.max(228, foot - 30)
    f(`M91 190H149L156 ${hem}Q120 ${hem + 8} 84 ${hem}Z`, topC); f(`M140 190H149L156 ${hem}Q148 ${hem + 4} 138 ${hem + 4}Z`, topD)
    l('M109 130Q120 137 131 130', topD, 9); l('M122 137Q138 142 146 152', '#ffd35c', 2.6)
    flower(pen, 106, 178, 5, '#ffe59a', '#fff'); flower(pen, 126, 198, 5.5, '#ffe59a', '#fff')
    if (!onFloor && hem > 250) { flower(pen, 104, 226, 6.5, '#ffe59a', '#fff'); flower(pen, 132, hem - 22, 7, '#ffe59a', '#fff'); l(`M88 ${hem - 4}Q120 ${hem + 3} 152 ${hem - 4}`, '#ffd35c', 3) }
  },
  'top:doctor': pen => {
    const { f, l, O, B, onFloor, sits, topD } = pen
    f('M106 131L120 144L134 131L128 208H112Z', '#7cc3d8'); if (!onFloor && !sits) f('M89 200H112L108 246H82ZM151 200H128L132 246H158Z', '#f1f4f7')
    f('M106 130L93 137L112 168L117 144ZM134 130L147 137L128 168L123 144Z', topD); l('M104 138Q102 166 114 172M136 138Q138 160 132 168', '#4d5870', 3.4); f(O(114, 175, 5.5), '#4d5870'); f(O(114, 175, 3), '#dfe5ee')
    f(B(133, 178, 14, 14, 2), topD); l('M140 181v8M136 185h8', '#d9473f', 3)
  },
  'top:chef': pen => { const { f, l, topD } = pen; l('M128 146V208', topD, 2.6); buttons(pen, 111, [162, 178, 194], '#4d5870'); buttons(pen, 128, [162, 178, 194], '#4d5870'); f('M102 131Q120 152 138 131L134 142Q120 156 106 142Z', '#e2434b'); f('M120 148L111 163L121 158L129 163Z', '#c93a4a') },
  'top:fire': ({ l, f, B, topD }) => { l('M90 172H150M90 200H150', '#fff3a8', 8); l('M90 172H150M90 200H150', '#b9c3cc', 2.6); l('M120 142V208', topD, 4); l('M102 134Q120 148 138 134', '#4d3a2a', 8); f(B(133, 150, 13, 13, 3), '#d9473f') },
  'top:sundress': pen => { pen.l('M104 133Q120 146 136 133', '#fffaf0', 4); flower(pen, 120, 170, 8, '#fffaf0', '#8a5636') },
  'top:fairy': ({ f, S, l }) => { l('M100 138Q120 156 140 138', '#ffe59a', 4); f(S(120, 170, 9), '#fff6c8'); for (const [x, y] of [[104, 186], [137, 160], [135, 192]]) f(S(x, y, 4), '#ffffff') },
  'top:tux': pen => { const { f, l, topD } = pen; f('M106 131L120 186L134 131L120 143Z', '#fffaf0'); f('M105 130L93 138L104 158L101 163L120 192L111 150ZM135 130L147 138L136 158L139 163L120 192L129 150Z', topD); f('M120 146L107 139V154ZM120 146L133 139V154Z', '#e2434b'); f(pen.O(120, 146.5, 3.4), '#b8323f'); buttons(pen, 120, [198], '#fffaf0'); l('M136 172h9', '#e2434b', 4) },
  'top:ninja': ({ f, l, topD }) => { l('M102 132L130 178M138 132L112 176', topD, 8); f('M89 186H151V199H89Z', '#d9473f'); f('M128 192L142 222L132 220L128 228L122 196Z', '#b8323f') },
  // Phần tà váy của váy liền, vẽ đè lên thân váy.
  'hem:dress': ({ f, O }) => { for (const [a, b] of [[-24, 14], [2, 4], [24, 18], [-4, 27]]) f(O(120 + a, 208 + b, 4.5), '#ffd9e2') },
  'hem:sundress': pen => { for (const [a, b] of [[-26, 18], [0, 8], [25, 19]]) flower(pen, 120 + a, 208 + b, 5, '#fffaf0', '#8a5636') },
  'hem:fairy': ({ f, S, kn }) => { for (const q of [-40, -20, 0, 20, 40]) f(`M${120 + q - 13} ${kn - 8}Q${120 + q} ${kn + 34} ${120 + q + 13} ${kn - 8}Z`, q % 40 ? '#6fbfa8' : '#b7e6d8'); for (const [a, b] of [[-20, 8], [6, 16], [24, 4]]) f(S(120 + a, 208 + b, 4.5), '#ffffff') },

  // ----- Chi tiết quần: x là giữa ống quần, e là gấu quần -----
  'leg:track': ({ l, lw }, x, i, e) => l(`M${x + (i ? 1 : -1) * lw * .55} 212V${e - 6}`, '#ffffff', 4),
  'leg:sport': ({ l, lw }, x, i, e) => l(`M${x + (i ? 1 : -1) * lw * .55} 206V${e - 5}`, '#ffffff', 4),
  'leg:check': ({ l, lw }, x, i, e) => { for (let y = 220; y < e - 4; y += 15) l(`M${x - lw * .7} ${y}H${x + lw * .7}`, 'rgba(255,236,200,.6)', 3); l(`M${x} 212V${e - 4}`, 'rgba(255,236,200,.45)', 3) },
  'leg:stars': ({ f, S }, x, i, e) => { for (let y = 222, n = i; y < e - 6; y += 17, n++) f(S(x + (n % 2 ? 4 : -4), y, 5), '#ffe59a') },
  'leg:slacks': ({ l, bd }, x, i, e) => l(`M${x} 216V${e - 4}`, bd, 2),

  // ----- Mũ -----
  'hat:bucket': ({ f, l, u, hr }) => { f(u('M-.86 -.72C-.9 -1.6 .9 -1.6 .86 -.72Z'), '#7cc3a2'); f(u('M-.88 -.8Q0 -.62 .88 -.8L1.34 -.22Q0 -.02 -1.34 -.22Z'), '#5fa886'); l(u('M-.88 -.8Q0 -.62 .88 -.8'), '#fff3d6', hr * .09); l(u('M-1.2 -.28Q0 -.1 1.2 -.28'), '#7cc3a2', hr * .05) },
  'hat:straw': ({ f, l, u, O, X, Y, hr }) => { f(O(X(0), Y(-.56), hr * 1.58, hr * .3), '#e3b862'); f(O(X(0), Y(-.6), hr * 1.5, hr * .24), '#f5d78f'); f(u('M-.84 -.66C-.9 -1.62 .9 -1.62 .84 -.66Q0 -.5 -.84 -.66Z'), '#f0cb7a'); l(u('M-.6 -1.12Q0 -1 .6 -1.12'), '#d9ab54', hr * .04); l(u('M-.82 -.78Q0 -.62 .82 -.78'), '#e2574c', hr * .17) },
  'hat:headphones': ({ f, l, u, O, X, Y, hr }) => { l(u('M-1.06 .1C-1.2 -1.6 1.2 -1.6 1.06 .1'), '#3f4a78', hr * .16); both(m => { f(O(X(m * 1.1), Y(.14), hr * .24, hr * .34), '#e2574c'); f(O(X(m * 1.18), Y(.14), hr * .12, hr * .2), '#fff3d6') }) },
  'hat:party': ({ f, l, u, O, S, X, Y, hr }) => { f(u('M-.5 -.86L0 -2L.5 -.86Q0 -.68 -.5 -.86Z'), '#5b8ed6'); l(u('M-.34 -1.22L.26 -1.4M-.46 -.94L.42 -1.12'), '#ffd35c', hr * .1); f(O(X(0), Y(-2), hr * .17), '#f2658b'); f(S(X(.12), Y(-.95), hr * .1), '#fff') },
  'hat:bunny': ({ f, l, u }) => { both(m => { f(u(`M${.16 * m} -1C${.1 * m} -1.9 ${.4 * m} -2.4 ${.6 * m} -2.18C${.82 * m} -1.95 ${.76 * m} -1.35 ${.62 * m} -.9Z`), '#ece2d6'); f(u(`M${.3 * m} -1.1C${.26 * m} -1.8 ${.44 * m} -2.15 ${.56 * m} -2.02C${.68 * m} -1.85 ${.62 * m} -1.4 ${.52 * m} -1.02Z`), '#f7b3c4') }); l(u('M-1 -.52C-.8 -1.3 .8 -1.3 1 -.52'), '#ece2d6', 5) },
  'hat:bear': ({ f, l, u, O, X, Y, hr }) => { both(m => { f(O(X(m * .74), Y(-1.14), hr * .34), '#9a6a45'); f(O(X(m * .74), Y(-1.12), hr * .19), '#e9bf97') }); l(u('M-1 -.52C-.8 -1.3 .8 -1.3 1 -.52'), '#9a6a45', 5) },
  'hat:chef': ({ f, l, u, O, X, Y, hr }) => { for (const [a, b, r] of [[-.56, -1.5, .4], [.56, -1.5, .4], [0, -1.68, .5]]) f(O(X(a), Y(b), hr * r), '#f3ecdf'); f(u('M-.72 -1.5L.72 -1.5L.8 -.72Q0 -.56 -.8 -.72Z'), '#f3ecdf'); l(u('M-.3 -1.5L-.32 -1.05M0 -1.54L0 -1.05M.3 -1.5L.32 -1.05'), '#d3c8b3', hr * .05); l(u('M-.74 -.84Q0 -.68 .74 -.84'), '#dfd3bd', hr * .22) },
  'hat:fire': ({ f, l, u, O, X, Y, hr }) => { f(u('M-1 -.6C-1.05 -1.75 1.05 -1.75 1 -.6Z'), '#d9302a'); l(u('M0 -1.46L0 -.7M-.5 -1.3Q-.62 -1 -.6 -.7M.5 -1.3Q.62 -1 .6 -.7'), '#b3241f', hr * .07); f(O(X(0), Y(-.58), hr * 1.34, hr * .2), '#b3241f'); f(u('M-.26 -1.2L.26 -1.2L.22 -.74L0 -.6L-.22 -.74Z'), '#ffd35c') },
  'hat:pirate': ({ f, l, u, O, X, Y, hr }) => { f(u('M-1.42 -.62C-1.3 -1.2 -.7 -1.1 -.5 -1.56Q0 -1.9 .5 -1.56C.7 -1.1 1.3 -1.2 1.42 -.62Q0 -.24 -1.42 -.62Z'), '#33364a'); l(u('M-1.36 -.64Q0 -.28 1.36 -.64'), '#ffd35c', hr * .08); f(O(X(0), Y(-1.1), hr * .22, hr * .2), '#fffaf0'); f(u('M-.12 -1L.12 -1L.1 -.8L-.1 -.8Z'), '#fffaf0'); both(m => f(O(X(m * .09), Y(-1.1), hr * .055), '#33364a')) },
  'hat:grad': ({ f, l, u, O, X, Y, hr }) => { f(u('M-.86 -1.02L.86 -1.02L.92 -.5Q0 -.3 -.92 -.5Z'), '#2f3a5f'); f(u('M0 -1.72L1.36 -1.22L0 -.76L-1.36 -1.22Z'), '#3f4d7d'); l(u('M0 -1.22Q.7 -1.2 1.04 -1.08L1.06 -.6'), '#ffd35c', hr * .06); f(O(X(1.06), Y(-.52), hr * .1, hr * .15), '#ffd35c') },
  'hat:nonla': ({ f, l, u }) => { f(u('M0 -1.92Q.72 -1.1 1.56 -.42Q0 -.06 -1.56 -.42Q-.72 -1.1 0 -1.92Z'), '#f3dca2'); f(u('M0 -1.92Q.72 -1.1 1.56 -.42Q1 -.26 .5 -.22Q.4 -1.1 0 -1.92Z'), '#e6c983'); l(u('M-.36 -1.42Q0 -1.32 .36 -1.42M-.72 -1.02Q0 -.84 .72 -1.02M-1.12 -.7Q0 -.42 1.12 -.7'), '#cfae66', 1.8) },
  'hat:tiara': ({ f, l, u, O, X, Y, hr }) => { l(u('M-.92 -.62C-.72 -1.12 .72 -1.12 .92 -.62'), '#e9c25a', hr * .1); f(u('M-.6 -.88L-.36 -1.22L-.2 -1.04L0 -1.5L.2 -1.04L.36 -1.22L.6 -.88Q0 -1.12 -.6 -.88Z'), '#ffd86b'); f(O(X(0), Y(-1.14), hr * .09), '#f2658b'); both(m => f(O(X(m * .36), Y(-1.24), hr * .06), '#8fd3f0')) },

  // ----- Kính: ex, ey là tâm mắt phải -----
  'glasses:heart': ({ f, l, u }) => { both(m => { const c = .4 * m; f(u(`M${c} .5C${c - .52} .14 ${c - .28} -.26 ${c} .02C${c + .28} -.26 ${c + .52} .14 ${c} .5Z`), '#e8455f'); f(u(`M${c} .38C${c - .36} .14 ${c - .2} -.12 ${c} .1C${c + .2} -.12 ${c + .36} .14 ${c} .38Z`), 'rgba(255,214,224,.75)') }); l(u('M-.08 .1L.08 .1'), '#e8455f', 4) },
  'glasses:square': ({ f, l, B, X, Y, hr }) => { both(m => { const d = B(X(m * .4) - hr * .3, Y(-.1), hr * .6, hr * .5, 5); f(d, 'rgba(255,255,255,.28)'); l(d, '#3f6fd1', hr * .08) }); l(`M${X(-.1)} ${Y(.1)}H${X(.1)}`, '#3f6fd1', hr * .08) },
  'glasses:goggles': ({ f, l, u, B, X, Y, hr }) => { l(u('M-1 .02L-.74 .1M1 .02L.74 .1'), '#2f3350', hr * .14); both(m => { const d = B(X(m * .4) - hr * .34, Y(-.12), hr * .68, hr * .54, 11); f(d, 'rgba(120,205,232,.6)'); l(d, '#f29a3c', hr * .1) }); l(u('M-.26 -.06L-.34 .08'), '#fff', 3) },
  'glasses:mask': ({ f, u, O, X, Y, hr, ey, eyeball }) => { f(u('M-1 -.04Q-.5 -.26 0 -.08Q.5 -.26 1 -.04Q.98 .4 .6 .46Q.2 .48 0 .28Q-.2 .48 -.6 .46Q-.98 .4 -1 -.04Z'), '#d9473f'); both(m => { f(O(X(m * .4), ey, hr * .24, hr * .2), '#fffaf0'); eyeball(m, .8) }) },

  // ----- Đeo cổ -----
  'neck:scarf': ({ f, l }) => { f('M134 138L148 178L132 182L122 142Z', '#c4433a'); l('M136 172l10 -3', '#fff3d6', 4); l('M100 134Q120 150 140 134', '#e2574c', 15); l('M108 134l4 11M124 137l2 12', '#fff3d6', 4) },
  'neck:bowtie': ({ f, O }) => { f('M120 142L103 133V152ZM120 142L137 133V152Z', '#5b6fd6'); f(O(120, 142.5, 4.4), '#3f4fa8') },
  'neck:tie': ({ f }) => { f('M113 137H127L124 147H116Z', '#3f6fd1'); f('M116 147H124L129 182L120 193L111 182Z', '#5b8ed6'); f('M114 163l13 -7 1 7 -15 8ZM112 178l17 -9 .6 7 -13 8Z', '#fff3d6') },
  'neck:pearls': ({ f, O }) => { for (let i = 0; i < 11; i++) { const a = Math.PI * (.06 + i * .088); f(O(120 + 21 * Math.cos(a), 134 + 18 * Math.sin(a), 3.6), i === 5 ? '#f2658b' : '#fdf3e4') } },
  'neck:medal': ({ f, l, O, S }) => { l('M104 135L120 172L136 135', '#d9473f', 7); l('M107 135L120 166L133 135', '#ffd35c', 2.4); f(O(120, 181, 13), '#e5a521'); f(O(120, 181, 10), '#ffd35c'); f(S(120, 181, 7), '#fff6c8') },
  'neck:lei': pen => { ['#f2658b', '#ffd35c', '#ffffff', '#f7a1b8', '#ff9a5c', '#ffd35c', '#f2658b'].forEach((color, i) => { const a = Math.PI * (.02 + i * .16); flower(pen, 120 + 25 * Math.cos(a), 135 + 28 * Math.sin(a), 5.5, color, '#fff0a8') }) },
  'neck:bandana': ({ f, l, O }) => { f('M98 131Q120 146 142 131L120 168Z', '#3f8fc4'); l('M99 132Q120 147 141 132', '#2f74a3', 5); for (const [x, y] of [[112, 146], [127, 147], [120, 156]]) f(O(x, y, 2.2), '#fff') },

  // ----- Cầm tay: px, py là chỗ tay nắm -----
  'hand:flowers': pen => { const { f, l, px, py } = pen; l(`M${px} ${py + 14}L${px - 10} ${py - 24}M${px} ${py + 14}L${px + 3} ${py - 32}M${px} ${py + 14}L${px + 16} ${py - 22}`, '#5f9e57', 3.4); flower(pen, px - 11, py - 30, 7.5, '#f2658b'); flower(pen, px + 17, py - 28, 7.5, '#b79bec'); flower(pen, px + 3, py - 40, 8.5, '#ffb14a', '#fff6d6'); f(`M${px - 12} ${py - 14}H${px + 14}L${px + 4} ${py + 18}H${px - 3}Z`, '#fbe3c2') },
  'hand:lollipop': ({ f, l, O, px, py }) => { l(`M${px} ${py + 14}L${px + 5} ${py - 26}`, '#d9c7ae', 4); f(O(px + 7, py - 42, 18), '#f2658b'); l(`M${px + 7} ${py - 42}q6 -7 10 0q2 10 -10 11q-14 -2 -12 -14q4 -12 17 -9`, '#fff3d6', 4) },
  'hand:lantern': ({ f, l, S, O, px, py }) => { l(`M${px - 2} ${py + 12}L${px + 10} ${py - 40}`, '#a06b43', 4); f(O(px + 14, py - 62, 32), 'rgba(255,214,92,.28)'); f(S(px + 14, py - 62, 25, .45), '#e2434b'); f(S(px + 14, py - 62, 14, .45), '#ffd35c'); l(O(px + 14, py - 62, 26), '#ffd35c', 2.6) },
  'hand:umbrella': ({ f, l, px, py }) => { const x = px + 15, y = py - 82; l(`M${px - 2} ${py + 18}q-9 8 -11 -2M${px - 2} ${py + 18}L${x} ${y - 8}`, '#8b5e3c', 4); f(`M${x - 36} ${y}Q${x - 32} ${y - 38} ${x} ${y - 42}Q${x + 32} ${y - 38} ${x + 36} ${y}q-9 -8 -18 0q-9 -8 -18 0q-9 -8 -18 0q-9 -8 -18 0Z`, '#5b8ed6'); f(`M${x - 18} ${y}Q${x - 17} ${y - 34} ${x} ${y - 42}Q${x + 17} ${y - 34} ${x + 18} ${y}q-9 -8 -18 0q-9 -8 -18 0Z`, '#ffd35c') },
  'hand:camera': ({ f, O, B, px, py }) => { f(B(px - 12, py - 24, 12, 8, 2), '#3a3f55'); f(B(px - 18, py - 18, 38, 27, 6), '#4d5870'); f(B(px - 18, py - 9, 38, 8, 1), '#e2574c'); f(O(px + 2, py - 5, 10), '#fffaf0'); f(O(px + 2, py - 5, 6.5), '#2f3350'); f(O(px, py - 7, 2), '#fff') },
  'hand:bear': ({ f, O, px, py }) => { both(m => { f(O(px + 3 + m * 9, py - 34, 5.5), '#b9824f'); f(O(px + 3 + m * 11, py + 13, 6), '#a06f40') }); f(O(px + 3, py, 13, 15), '#b9824f'); f(O(px + 3, py + 2, 7.5, 9), '#ecc79c'); f(O(px + 3, py - 23, 13, 12), '#b9824f'); f(O(px + 3, py - 19, 6, 4.6), '#ecc79c'); both(m => f(O(px + 3 + m * 5, py - 25, 1.8), '#33262b')); f(O(px + 3, py - 21, 2, 1.5), '#33262b') },

  // ----- Sau lưng -----
  'behind:dragon': ({ f, l }) => both(m => { f(`M${120 + m * 14} 156C${120 + m * 40} 96 ${120 + m * 84} 84 ${120 + m * 102} 100Q${120 + m * 92} 116 ${120 + m * 96} 136Q${120 + m * 78} 136 ${120 + m * 72} 158Q${120 + m * 56} 154 ${120 + m * 46} 176Q${120 + m * 30} 172 ${120 + m * 14} 180Z`, '#5fae6a'); l(`M${120 + m * 18} 158L${120 + m * 96} 134M${120 + m * 18} 164L${120 + m * 72} 156M${120 + m * 18} 160Q${120 + m * 54} 104 ${120 + m * 100} 101`, '#3f8a4c', 5) }),
  'behind:jetpack': ({ f, B, O }) => both(m => { const x = 120 + m * 34; f(`M${x - 9} 214Q${x} 262 ${x + 9} 214Z`, '#f29a3c'); f(`M${x - 5} 214Q${x} 240 ${x + 5} 214Z`, '#ffe59a'); f(B(x - 15, 138, 30, 72, 13), '#b9c3cc'); f(`M${x - 15} 152Q${x} 116 ${x + 15} 152Z`, '#e2574c'); f(B(x - 11, 206, 22, 10, 3), '#4d5870'); f(O(x + m * 5, 172, 4), '#fff') }),
  'behind:guitar': ({ f, l, O }) => { l('M96 212L172 84', '#8a5636', 11); l('M168 90L177 75', '#5f3b26', 15); f(O(92, 218, 27), '#e09a4a'); f(O(107, 192, 19), '#e09a4a'); f(O(97, 209, 8), '#5f3b26') },
  'behind:shell': ({ f, l, O }) => { f(O(120, 172, 57, 54), '#c9a24a'); f(O(120, 172, 50, 47), '#5f9e57'); l('M78 150L98 160M162 150L142 160M78 196L98 186M162 196L142 186', '#3f7a42', 5) },
  'behind:kite': ({ f, l }) => { f('M120 72L190 140L120 232L50 140Z', '#ffd35c'); f('M120 72L190 140H120Z', '#e2574c'); f('M120 232L50 140H120Z', '#5b8ed6'); l('M120 72V232M50 140H190', '#8a5636', 3) },
  // Quai đeo phía trước ngực.
  'strap:jetpack': ({ l }) => l('M99 135Q94 158 97 180M141 135Q146 158 143 180', '#4d5870', 7),
  'strap:guitar': ({ l }) => l('M142 136L92 200', '#5f3b26', 6),
  'strap:shell': ({ l }) => l('M99 135Q94 158 97 180M141 135Q146 158 143 180', '#c9a24a', 7),
}

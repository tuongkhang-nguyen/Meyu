import React, { memo, useLayoutEffect, useRef } from 'react'
import { backdrops } from './backdrops.js'
import './pet-backdrops.js'
import { drawing } from './drawings.js'

const paths = shapes => shapes.map(({ d, fill, stroke, sw, tf }, index) => <path key={index} d={d} fill={fill} stroke={stroke}
  strokeWidth={sw} transform={tf} strokeLinecap="round" strokeLinejoin="round" />)

export const Sprite = memo(function Sprite({ kind, item, look, only, mood, acc, tint, stage, pose, prop }) {
  const { shapes, view } = drawing({ kind, item, look, only, mood, acc, tint, stage, pose, prop })
  return <svg className="kw-sprite" aria-hidden="true" viewBox={view.join(' ')}>{paths(shapes)}</svg>
})

// Ban đêm mặt trời đổi thành mặt trăng.
export const Backdrop = memo(function Backdrop({ scene, wall, night }) {
  const named = { wall, ...(night ? { '#ffd35c': '#fffdf0' } : {}) }
  return <svg className="kw-backdrop" aria-hidden="true" viewBox="0 0 800 580" preserveAspectRatio="none">
    {backdrops[scene].map(([d, color, width, shift], index) => <path key={index} d={d} fill={width ? 'none' : named[color] ?? color}
      stroke={width ? named[color] ?? color : undefined} strokeWidth={width || undefined} strokeLinecap="round" strokeLinejoin="round"
      transform={shift ? 'translate(' + shift.join(' ') + ')' : undefined} />)}
  </svg>
})

export const StarIcon = ({ size = 24 }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 48 48">
  <path d="M24 3.5 30.4 16.4 44.6 18.5 34.3 28.6 36.8 42.7 24 36 11.2 42.7 13.7 28.6 3.4 18.5 17.6 16.4Z" fill="#f6b52c" stroke="#c98412"
    strokeWidth="2.5" strokeLinejoin="round" />
</svg>

export const HandIcon = ({ size = 40 }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24">
  <path d="M9 12V4.2a1.7 1.7 0 0 1 3.4 0V10l4.8 1.2q2.1.5 1.8 2.6l-.7 4.7q-.4 2.5-2.7 2.5h-3.7q-1.5 0-2.4-1.2L5.2 15q-.8-1.3.3-2t2.2.2Z"
    fill="#ffffff" stroke="#183e2d" strokeWidth="1.6" strokeLinejoin="round" />
</svg>

const glyphs = {
  check: 'M5 12.5l4.5 4.5L19 7.5', close: 'M6 6l12 12M18 6L6 18', pin: 'M9 3.5h6l-1 6.5 3.5 3.5h-11L10 10 9 3.5ZM12 13.5V21',
  undo: 'M8 4.5L4 8.5l4 4M4 8.5h10a5.5 5.5 0 0 1 0 11H9', sound: 'M4 9.5v5h4l5 4.5V5L8 9.5ZM16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11',
  ball: 'M12 3a9 9 0 1 0 .01 0ZM12 3q-6 9 0 18M12 3q6 9 0 18M3.5 9.5h17', moon: 'M19 14.5A8 8 0 1 1 10 4.5a6.5 6.5 0 0 0 9 10Z',
  move: 'M3 8q3-4.5 6 0t6 0 6 0M3 16q3-4.5 6 0t6 0 6 0', still: 'M3 8h18M3 16h18',
  left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', hero: 'M12 3.5a4 4 0 1 0 .01 0ZM4 21q0-7.5 8-7.5t8 7.5',
  home: 'M3 11.5l9-8 9 8M6 9.5V20.5h12V9.5M10 20.5v-6h4v6',
  garden: 'M12 21v-8M12 13q-6 0-6-8.5l3 2 3-3.5 3 3.5 3-2q0 8.5-6 8.5ZM12 20q-5 0-6-4M12 20q5 0 6-4',
  hand: 'M8 13V6.500a1.500 1.500 0 0 1 3 0V11M11 10.500V4.800a1.500 1.500 0 0 1 3 0V11M14 11V6.500a1.500 1.500 0 0 1 3 0V14q0 7-6 7-4 0-6-4l-2-3.500q1-1.800 3 0l2 2',
  lock: 'M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3', paint: 'M4 4h13v5H4ZM17 6.5h3v5h-8v3M10.5 14.5h3v6h-3Z',
  star: 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.2-5.9 3.2 1.2-6.5L2.5 9.4l6.6-.9Z',
  pet: 'M12 12q-5 3-5 6t5 1.5q5 1.5 5-1.5t-5-6ZM5 10a1.6 2 0 1 0 .01 0ZM9.5 5a1.6 2 0 1 0 .01 0ZM14.5 5a1.6 2 0 1 0 .01 0ZM19 10a1.6 2 0 1 0 .01 0Z',
  grow: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5', shrink: 'M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5',
}

export const Glyph = ({ name, size = 26, width = 2.4 }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24">
  <path d={glyphs[name]} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
</svg>

const loop = Infinity, kickTime = 2800, yarnTime = 4200
const steps = (...transforms) => transforms.map(transform => ({ transform }))
const timed = (...frames) => frames.map(([offset, transform, easing = 'linear']) => ({ offset, transform, easing }))
const shown = (first, until) => [[0, first], [until, first], [until, 1 - first], [1, 1 - first]].map(([offset, opacity]) => ({ offset, opacity }))
// Vật tròn lăn và nảy quanh tâm của nó, không phải quanh đáy.
const aboutCentre = new Set(['kick', 'bounce', 'bat', 'tumble', 'spin'])
export const middleOf = anim => aboutCentre.has(anim) ? '50% 50%' : undefined
const moves = {
  pulse: [steps('scale(1)', 'scale(1.08)', 'scale(1)'), { duration: 1300, iterations: loop }],
  hand: [steps('translate(0,0)', 'translate(-7px,-12px)', 'translate(0,0)'), { duration: 1000, iterations: loop, easing: 'ease-in-out' }],
  bob: [steps('translateY(0)', 'translateY(-5%)', 'translateY(0)'), { duration: 1100, iterations: loop, easing: 'ease-in-out' }],
  pop: [steps('scale(.7)', 'scale(1.12)', 'scale(1)'), { duration: 420, easing: 'ease-out' }],
  jump: [steps('translateY(0)', 'translateY(-13%)', 'translateY(0)'), { duration: 420, iterations: 3, easing: 'ease-in-out' }],
  walk: [steps('rotate(-3deg) translateY(0)', 'rotate(0) translateY(-3%)', 'rotate(3deg) translateY(0)', 'rotate(0) translateY(-3%)', 'rotate(-3deg) translateY(0)'), { duration: 560, iterations: loop }],
  breathe: [steps('scale(1)', 'scale(1.03,.98)', 'scale(1)'), { duration: 2600, iterations: loop, easing: 'ease-in-out' }],
  hop: [steps('translateY(0) scale(1.04,.96)', 'translateY(-34%) scale(.97,1.03)', 'translateY(0) scale(1.04,.96)'), { duration: 480, iterations: loop, easing: 'ease-in-out' }],
  waddle: [steps('rotate(-8deg)', 'rotate(8deg)', 'rotate(-8deg)'), { duration: 620, iterations: loop, easing: 'ease-in-out' }],
  nibble: [steps('translateY(0) scale(1)', 'translateY(3%) scale(1.02,.96)', 'translateY(0) scale(1)'), { duration: 520, iterations: loop, easing: 'ease-in-out' }],
  wag: [steps('rotate(-3deg)', 'rotate(3deg)', 'rotate(-3deg)'), { duration: 300, iterations: 6, easing: 'ease-in-out' }],
  pounce: [steps('translate(0,0)', 'translate(0,5%) scale(1.06,.9)', 'translate(5%,-26%)', 'translate(0,0)'), { duration: 1300, iterations: loop, easing: 'ease-in-out' }],
  dig: [steps('translate(0,0) rotate(0)', 'translate(4%,3%) rotate(7deg)', 'translate(-2%,0) rotate(-2deg)', 'translate(0,0) rotate(0)'), { duration: 420, iterations: loop }],
  rustle: [steps('rotate(0)', 'rotate(-3deg) scale(1.05,.94)', 'rotate(3deg)', 'rotate(0)'), { duration: 650, iterations: loop }],
  drink: [steps('scale(1)', 'scale(1.02,1.045)', 'scale(1)'), { duration: 1500, iterations: loop, easing: 'ease-in-out' }],
  fall: [[{ transform: 'translateY(-14%)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1, offset: .3 }, { transform: 'translateY(22%)', opacity: 0 }], { duration: 760, iterations: loop }],
  steam: [[{ transform: 'translateY(20%) scale(.6)', opacity: 0 }, { transform: 'translateY(-30%) scale(1)', opacity: .9, offset: .4 }, { transform: 'translateY(-110%) scale(1.3)', opacity: 0 }], { duration: 1700, iterations: loop }],
  // Bé đá thì bóng lăn đi, chạm tường rồi lăn về chân bé. legKick, legRest đổi giữa chân đá và chân đứng, cùng nhịp với bóng.
  kick: [timed([0, 'translateX(0) rotate(0)'], [.07, 'translateX(0) rotate(0)', 'ease-out'], [.45, 'translateX(320%) rotate(460deg)', 'ease-in-out'], [.93, 'translateX(0) rotate(0)'], [1, 'translateX(0) rotate(0)']), { duration: kickTime, iterations: loop }],
  legKick: [shown(1, .22), { duration: kickTime, iterations: loop }],
  legRest: [shown(0, .22), { duration: kickTime, iterations: loop }],
  bounce: [timed([0, 'translateY(0) rotate(0)', 'cubic-bezier(.2,.6,.4,1)'], [.5, 'translateY(-190%) rotate(170deg)', 'cubic-bezier(.6,0,.8,.4)'], [1, 'translateY(0) rotate(360deg)']), { duration: 1400, iterations: loop }],
  // Mèo vờn len: len lăn sang phải, mèo nhảy theo, quay lại rồi hất len về. Hai chuyển động cùng nhịp.
  bat: [timed([0, 'translateX(0) rotate(0)'], [.06, 'translateX(0) rotate(0)', 'ease-out'], [.34, 'translateX(340%) rotate(440deg)'], [.56, 'translateX(340%) rotate(440deg)', 'ease-out'], [.84, 'translateX(0) rotate(0)'], [1, 'translateX(0) rotate(0)']), { duration: yarnTime, iterations: loop }],
  chase: [timed([0, 'translate(0,0)'], [.1, 'translate(0,2%) scale(1.05,.93)', 'ease-in-out'], [.24, 'translate(110%,-22%)', 'ease-in'], [.38, 'translate(215%,0)'], [.5, 'translate(215%,0)'], [.5, 'translate(215%,0) scaleX(-1)'],
    [.6, 'translate(215%,2%) scale(-1.05,.93)', 'ease-in-out'], [.74, 'translate(105%,-22%) scaleX(-1)', 'ease-in'], [.88, 'translate(0,0) scaleX(-1)'], [.97, 'translate(0,0) scaleX(-1)'], [.97, 'translate(0,0)'], [1, 'translate(0,0)']), { duration: yarnTime, iterations: loop }],
  kite: [steps('rotate(-3deg)', 'rotate(5deg)', 'rotate(-1deg)', 'rotate(4deg)', 'rotate(-3deg)'), { duration: 4200, iterations: loop, easing: 'ease-in-out' }],
  stir: [steps('translateX(0)', 'translateX(1.6%)', 'translateX(0)'), { duration: 900, iterations: loop, easing: 'ease-in-out' }],
  beat: [steps('translateY(0)', 'translateY(1.6%)', 'translateY(0)'), { duration: 360, iterations: loop }],
  march: [steps('translateX(0) rotate(-3deg)', 'translateX(45%) rotate(3deg)', 'translateX(90%) rotate(-3deg)', 'translateX(45%) rotate(3deg)', 'translateX(0) rotate(-3deg)'), { duration: 3200, iterations: loop }],
  // Tàu chạy tới cuối đường ray, dừng một chút rồi lùi về như tàu đồ chơi thật.
  ride: [timed([0, 'translateX(-165%)'], [.05, 'translateX(-165%)', 'ease-in-out'], [.47, 'translateX(165%)'], [.55, 'translateX(165%)', 'ease-in-out'], [.97, 'translateX(-165%)'], [1, 'translateX(-165%)']), { duration: 8000, iterations: loop }],
  spin: [steps('rotate(0)', 'rotate(180deg)', 'rotate(360deg)'), { duration: 700, iterations: loop }],
  push: [steps('translateX(0)', 'translateX(-22%)', 'translateX(0)'), { duration: 3600, iterations: loop, easing: 'ease-in-out' }],
  land: [[{ transform: 'translate(320%,-300%)', opacity: 0 }, { transform: 'translate(120%,-110%)', opacity: 1, offset: .5 }, { transform: 'translate(0,0)', opacity: 1 }], { duration: 1500, fill: 'both', easing: 'ease-out' }],
  flee: [[{ transform: 'translate(0,0)', opacity: 1 }, { transform: 'translate(260%,-210%)', opacity: 1, offset: .8 }, { transform: 'translate(360%,-280%)', opacity: 0 }], { duration: 1900, fill: 'both', easing: 'ease-in' }],
  flutter: [steps('translate(0,0)', 'translate(-60%,-50%) rotate(-12deg)', 'translate(20%,-90%) rotate(10deg)', 'translate(0,0)'), { duration: 3000, iterations: loop, easing: 'ease-in-out' }],
  splash: [steps('translateY(60%) rotate(20deg)', 'translateY(-90%) rotate(0)', 'translateY(60%) rotate(-30deg)'), { duration: 1500, iterations: loop, easing: 'ease-in-out' }],
  glide: [steps('translateX(0)', 'translateX(-55%)', 'translateX(0)'), { duration: 5200, iterations: loop, easing: 'ease-in-out' }],
  float: [steps('translateY(0) rotate(-2deg)', 'translateY(-4%) rotate(2deg)', 'translateY(0) rotate(-2deg)'), { duration: 2400, iterations: loop, easing: 'ease-in-out' }],
  scuttle: [steps('translateX(0)', 'translateX(-190%)', 'translateX(-190%)', 'translateX(0)'), { duration: 2600, iterations: loop, easing: 'ease-in-out' }],
  swing: [steps('rotate(-9deg)', 'rotate(9deg)', 'rotate(-9deg)'), { duration: 2100, iterations: loop, easing: 'ease-in-out' }],
  sway: [steps('rotate(0)', 'rotate(-6deg)', 'rotate(6deg)', 'rotate(0)'), { duration: 700, iterations: 3, easing: 'ease-in-out' }],
  burst: [[{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1.2)', opacity: 1, offset: .35 },
    { transform: 'scale(1)', opacity: 1, offset: .75 }, { transform: 'scale(.6)', opacity: 0 }], { duration: 1500, fill: 'both' }],
  late: [[{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(0)', opacity: 0, offset: .55 }, { transform: 'scale(1.25)', opacity: 1, offset: .72 },
    { transform: 'scale(1)', opacity: 1, offset: .88 }, { transform: 'scale(.5)', opacity: 0 }], { duration: 2300, fill: 'both' }],
  cross: [[{ transform: 'translate(-260%,30%)', opacity: 0 }, { transform: 'translate(-60%,-30%)', opacity: 1, offset: .25 },
    { transform: 'translate(40%,20%)', opacity: 1, offset: .5 }, { transform: 'translate(150%,-30%)', opacity: 1, offset: .75 },
    { transform: 'translate(300%,-60%)', opacity: 0 }], { duration: 2100, fill: 'both' }],
}

// Món mới bay từ giữa khung cảnh về chỗ bí mật của nó.
function flight([x, y, size]) {
  const at = (rest, scale) => 'translate(' + x * rest + 'px,' + (y * rest - (rest && rest < 1 ? 40 : 0)) + 'px) scale(' + scale + ')'
  return [[{ transform: at(1, size) }, { transform: at(1, size * 1.12), offset: .2 }, { transform: at(.45, 1 + (size - 1) * .5), offset: .42 },
    { transform: at(0, 1), offset: .58 }, { transform: 'translate(0,0) scale(1.12,.86)', offset: .66 }, { transform: at(0, 1), offset: .76 },
    { transform: at(0, 1) }], { duration: 1700, easing: 'ease-in-out' }]
}

// Quả bóng bay vòng cung từ tay bé tới chỗ rơi.
function toss([x, y]) {
  const at = (rest, lift, turn) => ({ transform: 'translate(' + x * rest + 'px,' + (y * rest - lift) + 'px) rotate(' + turn + 'deg)' })
  return [[at(1, 0, 0), at(.75, 70, 120), at(.5, 100, 240), at(.25, 70, 360), at(0, 0, 480), at(0, 18, 540), at(0, 0, 600)], { duration: 950 }]
}

// Trượt hoặc lăn theo sườn dốc. Mỗi điểm: [x, y, độ xoay] tính bằng px từ chỗ dừng cuối cùng.
const along = duration => points => [points.map(([x, y, turn]) => ({ transform: 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) rotate(' + turn + 'deg)' })), { duration, fill: 'both', easing: 'cubic-bezier(.5,0,.6,1)' }]
const aimed = { fly: flight, toss, slide: along(1900), tumble: along(2400) }

// anim: tên chuyển động, thêm "#số" để chạy lại cùng một chuyển động.
export function Moving({ as: Tag = 'span', anim = '', from, calm, ...props }) {
  const element = useRef(null)
  useLayoutEffect(() => {
    const name = anim.split('#')[0]
    const move = calm ? null : aimed[name] ? aimed[name](from) : moves[name]
    if (!move) return
    const run = element.current.animate?.(...move)
    return () => run?.cancel()
  }, [anim, calm])
  return <Tag ref={element} {...props} />
}

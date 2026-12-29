import React, { useEffect, useRef, useState } from 'react'
import { isKidAvatar, kidPicture, kidView } from './kid-avatar.js'

export const animalNames = {
  rabbit: 'Thỏ', duck: 'Vịt', cow: 'Bò', pig: 'Heo',
  sheep: 'Cừu', chick: 'Gà con', horse: 'Ngựa', goat: 'Dê',
}

export const avatarCategories = [
  { name: 'Con vật', icon: 'rabbit', ids: Object.keys(animalNames) },
  { name: 'Nhân vật', icon: 'robot', characters: {
    robot: 'Robot', princess: 'Công chúa', ninja: 'Ninja', astronaut: 'Phi hành gia',
    superhero: 'Siêu anh hùng', witch: 'Phù thủy', pirate: 'Cướp biển', detective: 'Thám tử',
  } },
  { name: 'Đồ ăn', icon: 'strawberry', characters: {
    strawberry: 'Dâu tây', hamburger: 'Hamburger', pizza: 'Pizza', donut: 'Donut',
    cupcake: 'Cupcake', icecream: 'Kem', cookie: 'Bánh quy', watermelon: 'Dưa hấu',
  } },
  { name: 'Sinh vật kỳ diệu', icon: 'unicorn', characters: {
    dragon: 'Rồng con', unicorn: 'Kỳ lân', dinosaur: 'Khủng long', phoenix: 'Phượng hoàng',
    griffin: 'Sư tử chim', mermaid: 'Nàng tiên cá', fairy: 'Tiên nhỏ', yeti: 'Người tuyết Yeti',
  } },
  { name: 'Thiên nhiên', icon: 'flower', characters: {
    sun: 'Mặt trời', moon: 'Mặt trăng', 'night-star': 'Ngôi sao', cloud: 'Đám mây',
    flower: 'Bông hoa', rainbow: 'Cầu vồng', leaf: 'Chiếc lá', raindrop: 'Giọt mưa',
  } },
]
const extraAvatars = Object.assign({}, ...avatarCategories.map(category => category.characters))
export const avatarName = id => isKidAvatar(id) ? 'Bé' : animalNames[id] ?? extraAvatars[id] ?? 'Nhân vật'

export function participantName({ name, avatar }) {
  return name || 'Bạn ' + avatarName(avatar)
}

export function participantLabels(players) {
  const names = players.map(participantName)
  return names.map((name, index) => names.indexOf(name) === names.lastIndexOf(name) ? name : `${name} · Bé ${index + 1}`)
}

export const animalArt = { rabbit: 'a1', duck: 'a2', cow: 'a3', pig: 'a4', sheep: 'a5', chick: 'a6', horse: 'a7', goat: 'a8' }

export function Animal({ animal, className = '' }) {
  if (isKidAvatar(animal)) return <svg className={className} viewBox={kidView.join(' ')} aria-hidden="true">
    <image href={kidPicture(animal)} x={kidView[0]} y={kidView[1]} width={kidView[2]} height={kidView[3]} />
  </svg>
  return <svg className={className} viewBox="0 0 120 120" aria-hidden="true">
    <use href={Object.hasOwn(extraAvatars, animal)
      ? '/art/avatars.svg#' + animal : '/art/animals.svg#' + (animalArt[animal] ?? animal)} />
  </svg>
}

const iconPaths = {
  home: <path d="m3 10 9-7 9 7M5 9v12h5v-6h4v6h5V9" />,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  link: <><path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2" /><path d="M14 11a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2" /></>,
  hand: <path d="M8 14V5a2 2 0 0 1 4 0v6-1a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2l-4-5a2 2 0 0 1 3-2l1 1Z" />,
  ear: <path d="M5 10a7 7 0 0 1 14 0c0 3-2 4-4 5-2 1-1 5-4 6-2 1-4-1-4-3m2-8a3 3 0 1 1 5 2c-2 1-2 2-2 3" />,
  more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  heart: <path d="M12 20 4.7 13a4.7 4.7 0 1 1 7.3-5.8 4.7 4.7 0 1 1 7.3 5.8Z" />,
  picked: <><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" fill="currentColor" /></>,
  retry: <><path d="M3 4v6h6" /><path d="M3 10a9 9 0 1 1 2 8" /></>,
  wheel: <><circle cx="12" cy="13" r="8" /><path d="M12 13V5m0 8 7 4m-7-4-7 4M9 2h6l-3 4z" /></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" /></>,
  unlock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 7.5-2m-3.5 9v3" /></>,
  expand: <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />,
  shrink: <path d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5" />,
  eye: <><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.4" /></>,
  lightbulb: <><path d="M9 18h6m-5 4h4M9 15v-1a6 6 0 1 1 6 0v1" /><path d="M12 1v1M4 5l1 1m14 0 1-1M2 10h1m18 0h1" /></>,
  users: <><circle cx="9" cy="7" r="3" /><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m2-16a3 3 0 0 1 0 6m1 4a5 5 0 0 1 3 4v2" /></>,
  book: <><path d="M4 5h4a4 4 0 0 1 4 4v11a4 4 0 0 0-4-4H4Zm16 0h-4a4 4 0 0 0-4 4v11a4 4 0 0 1 4-4h4Z" /></>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  save: <path d="M5 4h11l3 3v13H5zM8.5 4v5h6V4M8 20v-6h8v6" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />,
  plus: <path d="M12 5v14M5 12h14" />,
  up: <path d="m6 15 6-6 6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
  image: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="m4 17 5-5 4 4 3-3 4 4" /><circle cx="15.5" cy="9" r="1.3" /></>,
  edit: <path d="m14 5 5 5M4 20l4-1 12-12-4-4L4 15Z" />,
  leave: <path d="M11 4H4v16h7m2-12 4 4-4 4m-4-4h12" />,
  palette: <><path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2.2-.6-1.5.3-2.8 2-2.8H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10Z" /><circle cx="7.5" cy="12" r="1" /><circle cx="10" cy="7.5" r="1" /><circle cx="15" cy="8" r="1" /></>,
  archive: <><rect x="3" y="4" width="18" height="5" rx="1.5" /><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9m-9 4h4" /></>,
  wait: <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></>,
  speaker: <><path d="M11 4 5 9H2v6h3l6 5z" /><path d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12" /></>,
}

export function Icon({ name, size }) {
  const standard = size == null || size === 16 || size === 20 || size === 24
  return <svg className={standard ? 'ui-icon' : undefined} data-size={size === 16 ? 'small' : size === 24 ? 'large' : undefined}
    width={size ?? 20} height={size ?? 20} viewBox="0 0 24 24" aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
    {iconPaths[name]}
  </svg>
}

const starPath = 'm12 2.2 2.9 6.3 6.9.8-5.1 4.8 1.4 6.9-6.1-3.4-6.1 3.4 1.4-6.9-5.1-4.8 6.9-.8Z'

export function Star({ filled = true }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={filled ? 'star earned' : 'star'}>
    <path d={starPath} strokeWidth="1.45" strokeLinejoin="round" />
  </svg>
}

export function Stars({ count, total = 3, animate = false, compact = false }) {
  const previous = useRef(count)
  const [award, setAward] = useState(null)
  useEffect(() => {
    if (animate && count > previous.current) setAward(count)
    if (!animate) setAward(null)
    previous.current = count
  }, [count, animate])

  return <div className="stars" role="img" aria-label={count + ' trên ' + total + ' sao'}>
    {compact || total > 3 ? <><Star filled={count > 0} /><span className="stars-count">{count}/{total}</span></> :
      Array.from({ length: total }, (_, index) => <Star key={index} filled={index < count} />)}
    {award !== null && <span className="star-flight" key={award} aria-hidden="true"
      onAnimationEnd={() => setAward(null)}><Star /></span>}
  </div>
}

export function EarnedStars({ count, total }) {
  return <div className="stars" role="img" aria-label={count + ' trên ' + total + ' sao'}>
    {count > 0 && <Star />}
    <span className="stars-count">{count} sao</span>
  </div>
}

export function Garden({ mascot = 'rabbit', celebrate = false }) {
  return <div aria-hidden="true" className={'garden-art' + (celebrate ? ' garden-celebration' : '')}>
    {celebrate && <span className="garden-rainbow" />}
    <span className="garden-hill distant" />
    <span className="garden-hill near" />
    <span className="garden-spark first"><Star /></span>
    <span className="garden-spark second"><Star /></span>
    <span className="garden-spark third"><Star /></span>
    <span className="garden-flower first"><Star /></span>
    <span className="garden-flower second"><Star /></span>
    <Animal animal={mascot} className={'garden-mascot' + (celebrate ? ' finish-mascot' : '')} />
  </div>
}

export function Farm({ open = false, className = '' }) {
  return <svg viewBox="0 0 640 480" className={'farm-art ' + className} aria-hidden="true">
    <use href="/art/farm.svg#scene" />
    <g fill="#fff2c1">
      <path d="M401 67q-1 10-10 11 9 2 10 11 2-10 11-11-9-2-11-11Z" />
      <path d="M169 121q-1 10-11 12 10 2 11 12 2-10 12-12-10-2-12-12Z" />
      <circle cx="187" cy="104" r="3" /><circle cx="419" cy="94" r="2.7" />
    </g>
    <ellipse cx="319" cy="376" rx="135" ry="16" fill="#586139" opacity=".13" />
    <g stroke="#754e35" strokeWidth="4" strokeLinejoin="round" fill="#b87749">
      <path d="M197 343V210Q320 142 443 210v133h-19V222q-104-50-208 0v121Z" />
      <path d="M188 214q131-90 264 0l-8 15q-124-67-248 0Z" fill="#d99d5d" />
      <path d="M192 337h30v31h-30zm227 0h29v31h-29z" fill="#895a3e" />
    </g>
    <g transform="translate(320 184)">
      <circle r="25" fill="#fff0c4" stroke="#8d613d" strokeWidth="3" />
      <path d={starPath} transform="translate(-14 -14) scale(1.16)" fill="#f6c657" stroke="#b17c37" strokeWidth="1.1" strokeLinejoin="round" />
    </g>
    {open ? <g className="open-gate" fill="#d9a368" stroke="#795337" strokeWidth="3.6" strokeLinejoin="round">
      <path d="m222 247 66-24v90l-66 32Zm198 0-66-24v90l66 32Z" />
      <path d="m226 269 57-22m-57 78 57-78m132 22-57-22m57 78-57-78" fill="none" />
    </g> : <g fill="#e9af70" stroke="#795337" strokeWidth="3.6" strokeLinejoin="round">
      <path d="M222 251q44-27 97-19v112h-97Zm100-19q57-8 99 19v93h-99Z" />
      <path d="M223 264q53-19 96-12m4 0q48-9 97 12m-195 57h191M231 317l78-60m23 1 77 59" fill="none" />
      <path d="M303 274h36v17h-36z" fill="#91613f" />
      <circle cx="311" cy="282" r="1.8" fill="#ffe3a4" stroke="none" /><circle cx="332" cy="282" r="1.8" fill="#ffe3a4" stroke="none" />
    </g>}
    <g transform="translate(70 271)">
      <ellipse cx="76" cy="145" rx="59" ry="10" fill="#49623e" opacity=".23" />
      <path d="M45 139q-8-31 14-49 19-17 37 0 25 19 12 48-25 18-63 1Z" fill="#fff0cc" stroke="#584939" strokeWidth="3" />
      <path d="M49 103q30 15 55-3l2 14-15 3-1 25-14-5 3-19q-19 0-33-6Z" fill="#cc674e" />
      <path d="M52 133q-34-3-30 11 9 13 36 2m41-13q33-3 31 11-5 13-36 2" fill="#fff0cc" stroke="#584939" strokeWidth="3" strokeLinecap="round" />
      <use href="/art/animals.svg#a1" x="6" y="-13" width="139" height="139" />
    </g>
    <use href="/art/animals.svg#a2" x="477" y="299" width="116" height="116" />
  </svg>
}

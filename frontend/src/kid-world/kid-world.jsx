import React, { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../use-reduced-motion.js'
import { findItem, findPet, findSpace, firstPicks, flowerColors, gardenLines, heroGroups, spaces, tabs, thingRatio, wallColors } from './catalog.js'
import { buy, dressed, inUse, isOpen, owns, petsOf, toggleWish, undo, useItem as wearItem, wallOf } from './kid-state.js'
import { thingWidth } from './drawings.js'
import { canFollow } from './pet-homes.js'
import { heightOf } from './scale.js'
import { childUsing, extrasOf, heroHeight, itemHeight, petHeight, petWidth, pivotOf, placeNear } from './scene.js'
import { Art, artOf, lookParts, Meter, percent, wearing } from './item-art.jsx'
import { DressingRoom } from './dressing-room.jsx'
import { Backdrop, Glyph, HandIcon, middleOf, Moving, Sprite, StarIcon } from './sprite.jsx'
import { useKidVoice } from './use-kid-voice.js'
import { useStageSize } from './use-stage-size.js'
import { usePetHome } from './use-pet-home.js'
import { useFollower, useStroll } from './use-stroll.js'
import { flowerBed } from './uses.js'
import './kid-world.css'

const flat = new Set(['rug', 'picnic', 'bathmat', 'pond', 'lilypads', 'strawberry'])
// Luống hoa vẽ sẵn trên nền nên không phải món đồ, bé đứng trước luống để tưới.
const flowerBedSpot = [27, 72]
const arrows = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }
const partNames = { eyes: 'eyes', eyeColor: 'eyes', mouth: 'mouth', mark: 'face' }
// Hình trên nút phần nhỏ: phần màu dùng một mảng màu, phần khác dùng một món mẫu.
const partLooks = { hairColor: { hairColor: '#e58fb0' }, eyeColor: { eyeColor: '#3f77c9' }, mouth: { mouth: 'grin' }, mark: { mark: 'hearts' }, topDye: { topDye: '#4fb39a' }, bottomDye: { bottomDye: '#d9473f' },
  shoeDye: { shoeDye: '#f7c65b' }, glasses: { glasses: 'round' }, neck: { neck: 'scarf' }, hand: { hand: 'balloon' }, back: { back: 'bag' } }
const capital = text => text[0].toUpperCase() + text.slice(1)
const ring = (count, x, y, rx, ry, anim) => Array.from({ length: count }, (_, index) => ({ item: 'star', anim,
  x: x + rx * Math.cos(index * 2 * Math.PI / count), y: y + ry * Math.sin(index * 2 * Math.PI / count), width: 4.5 + index % 3 * 1.5 }))

function effectSparks(fx, focus) {
  if (!fx) return []
  const id = '#' + fx.n, [x, y, height, width = 13] = focus
  if (fx.type === 'sparkle' || fx.type === 'open') return ring(8, 50, 45, 30, 32, 'burst' + id)
  if (fx.type === 'place') return ring(8, x, y - height / 2, Math.max(8, width * .62), Math.max(10, height * .62), 'late' + id)
  if (fx.type === 'tend') return [[24, 40, 4], [44, 34, 4.6], [36, 60, 5]].slice(0, fx.item === 'bird' ? 2 : 3)
    .map(([left, top, size]) => ({ item: fx.item, x: left, y: top, width: size, anim: 'cross' + id }))
  return []
}

const round = value => Math.round(value * 10) / 10
const halt = event => { event.preventDefault(); event.stopPropagation() }

// watch: máy cô vẽ lại đúng chỗ bé đang đứng, chỉ để xem. onPlace: máy bé báo chỗ đó mỗi khi có thay đổi.
export function KidWorld({ kid, onChange, comfort, onComfort, full, onFull, onLeave, onPlace, watch, unlimited = false }) {
  const stars = unlimited ? Infinity : kid.wallet, flowers = unlimited ? flowerColors.length : kid.flowers
  const [ownTab, setTab] = useState('home')
  const [ownSpace, setSpace] = useState('bedroom')
  const [ownGroup, setGroup] = useState('')
  const [ownPart, setPart] = useState('')
  const [page, setPage] = useState(0)
  const [ownSel, setSel] = useState('')
  const [note, setNote] = useState('')
  const [fx, setFx] = useState(null)
  const [touched, setTouched] = useState(false)
  const [said, setSaid] = useState('')
  const [ownLit, setLit] = useState([])
  const [ownCarry, setCarry] = useState('')
  const [pictures, setPictures] = useState({})
  const [ownDen, setDen] = useState(() => kid.pal || petsOf(kid)[0] || 'cat')
  const { tabId, space, groupId, partId, selId, lit, carry, den } = watch
    ?? { tabId: ownTab, space: ownSpace, groupId: ownGroup, partId: ownPart, selId: ownSel, lit: ownLit, carry: ownCarry, den: ownDen }
  const fxCount = useRef(0), nextFocus = useRef('')
  const [root, size] = useStageSize(full, tabId === 'hero' ? 58 : 0, watch?.count)
  const calm = useReducedMotion(comfort.calm)
  const say = useKidVoice()

  useEffect(() => {
    if (!fx) return
    const timer = setTimeout(() => setFx(null), fx.time)
    return () => clearTimeout(timer)
  }, [fx])
  // Bé dùng bàn phím: chọn món xong thì con trỏ tới nút xanh, đổi xong thì về lại danh sách.
  useEffect(() => {
    if (!nextFocus.current) return
    root.current.querySelector(nextFocus.current)?.focus()
    nextFocus.current = ''
  })

  const tab = tabs.find(item => item.id === tabId)
  const petTab = tabId === 'pet', heroTab = tabId === 'hero', gardenTab = tabId === 'garden', placeTab = tabId === 'home' || gardenTab
  const here = findSpace(space), opened = isOpen(kid, space)
  const groups = heroTab ? heroGroups(kid) : tab.groups.filter(item => item.id !== 'paint' || opened && !here.outdoor)
  const group = groups.find(item => item.id === groupId) ?? groups.find(item => item.id === (petTab ? den : space)) ?? groups[0]
  const tamed = petsOf(kid).includes(den)
  const sel = selId ? findItem(selId) : null
  const basePlace = gardenTab ? 'flowers' : 'bedroom'
  const nothingYet = spaces.every(({ items }) => items.every(item => !kid.owned.includes(item.id)))
  const dayOne = space === 'bedroom' && tabId === 'home' && group.id === 'bedroom' && nothingYet && firstPicks.some(item => item.price <= stars)
  const part = group.parts?.find(item => item.id === partId) ?? group.parts?.[0]
  const list = dayOne ? firstPicks : part ? group.items.filter(item => item.slot === part.id) : group.items
  const perPage = watch?.count ?? size.cols * size.rows, pages = Math.ceil(list.length / perPage)
  const shownPage = watch ? Math.floor(Math.max(0, list.findIndex(item => item.id === watch.first)) / perPage) : Math.min(page, pages - 1)

  // Bé vừa tới nơi mà cô đã chọn món khác để đổi thì giữ nguyên lời hướng dẫn của món đó.
  const choosing = useRef(false)
  choosing.current = Boolean(sel)
  function tell(en, text) {
    if (choosing.current || watch) return
    setSaid(en)
    setNote(text)
  }
  const stroll = useStroll({ start: here.me, floor: here.floor, calm, onArrive: watch ? () => {} : startUsing })
  const buddy = useFollower({ start: here.pal, spot: stroll.spot, going: stroll.going, onFetched: () => {
    tell('Good ' + findPet(kid.pal).en + '!', 'Bạn ' + findPet(kid.pal).vi + ' mang bóng về rồi!')
    effect('pat', {}, 1700)
  } })
  const petHome = usePetHome({ pet: den, owned: tamed, calm, onSay: tell })

  const goal = petTab ? petHome.walker.goal : stroll.goal
  const place = { t: tabId, s: space, g: group.id, b: part?.id, d: den, c: selId, i: list[shownPage * perPage]?.id, m: perPage, x: round(stroll.spot.x), y: round(stroll.spot.y), u: goal, h: carry, l: lit }
  const told = JSON.stringify(place)
  useEffect(() => { onPlace?.(place) }, [told])
  // Máy cô: bé tới đâu, dùng gì thì hình trên màn hình cô đi theo.
  useEffect(() => {
    if (!watch) return
    if (petTab) {
      stroll.reset()
      const act = petHome.home.acts.find(item => item.id === watch.using)
      if (act) petHome.go(act)
      else if (watch.using === 'pat') petHome.pat()
      else if (!watch.using) petHome.reset()
      return
    }
    petHome.reset()
    if (watch.x == null || watch.y == null || !watch.using && watch.x === round(here.me[0]) && watch.y === round(here.me[1])) return stroll.reset()
    buddy.follow(findItem(watch.using)?.use?.pal)
    stroll.walkTo(watch.x, watch.y, watch.using)
  }, [watch?.tabId, watch?.space, watch?.den, watch?.x, watch?.y, watch?.using])
  // Món bé vừa đổi cũng bay về chỗ của nó trên màn hình cô.
  const seen = useRef(kid.owned)
  useEffect(() => {
    const fresh = watch && opened ? here.items.find(item => kid.owned.includes(item.id) && !seen.current.includes(item.id)) : null
    seen.current = kid.owned
    if (fresh) effect('place', { id: fresh.id }, 2400)
  }, [kid.owned])

  function startUsing(id) {
    const use = id === 'flowerbed' ? flowerBed : findItem(id).use
    if (use.carry) {
      setCarry(id)
      stroll.standUp()
    } else if (use.prop || use.pose) setCarry('')
    if (use.light) {
      const on = !lit.includes(id)
      setLit(on ? [...lit, id] : lit.filter(item => item !== id))
      return on ? tell(use.en, use.text) : tell(...use.off)
    }
    if (use.cycle) setPictures({ ...pictures, [id]: ((pictures[id] ?? 0) + 1) % use.cycle.length })
    if (use.clock) {
      const now = new Date(), minute = now.getMinutes()
      return tell(use.en, 'Bây giờ là ' + now.getHours() + ' giờ' + (minute ? ' ' + minute + ' phút' : ' đúng') + '.')
    }
    tell(use.en, use.text)
  }
  function putBack() {
    const item = findItem(carry)
    setCarry('')
    clear('Con cất ' + item.vi + ' về chỗ cũ rồi. Gọn gàng quá!')
  }

  const effect = (type, extra = {}, time = 1600) => setFx({ type, n: ++fxCount.current, time, ...extra })
  function clear(text = '') {
    setTouched(true)
    setSel('')
    setNote(text)
    setSaid('')
    setFx(null)
  }

  function settle() {
    stroll.reset()
    buddy.leave()
    petHome.reset()
    setCarry('')
    setLit([])
  }
  function enter(id) {
    settle()
    setGroup('')
    setSpace(id)
  }
  function openTab(next) {
    clear()
    setTab(next.id)
    setGroup('')
    setPage(0)
    if (next.id === 'pet' && !tamed) setSel('pet:' + den)
    const places = next.groups.filter(item => item.space)
    if (places.length && !(opened && places.some(item => item.id === space))) enter(places[0].id)
    else settle()
  }
  function openPart(next) {
    clear()
    setPart(next.id)
    setPage(0)
  }
  function openGroup(next) {
    clear()
    setPart('')
    setGroup(next.id)
    setPage(0)
    if (next.pet) {
      setDen(next.pet)
      petHome.reset()
      if (!petsOf(kid).includes(next.pet)) setSel('pet:' + next.pet)
      return
    }
    if (!next.space) return
    if (next.id !== space) enter(next.id)
    if (!isOpen(kid, next.id)) setSel('space:' + next.id)
  }

  function followMe() {
    const on = kid.pal !== den
    clear(on ? 'Bạn ' + findPet(den).vi + ' sẽ đi cùng con khắp nhà và vườn.' : 'Bạn ' + findPet(den).vi + ' ở nhà chờ con nhé.')
    onChange(wearItem(kid, findItem('pet:' + den), den))
  }
  function tend(item) {
    if (fx?.type === 'tend') return
    if (item.care === 'water') {
      clear()
      if (space !== 'flowers' || !opened) {
        enter('flowers')
        setGroup('tend')
      }
      return stroll.walkTo(...flowerBedSpot, 'flowerbed')
    }
    clear(gardenLines[item.care].join(' '))
    effect('tend', { item: item.care }, 2100)
  }
  // Bé đi tới món đồ rồi dùng nó. Chạm lại món đang dùng thì bé đứng dậy, chạm lại món đang bế thì bé cất đi.
  function playWith(item) {
    clear()
    if (carry === item.id) return putBack()
    if (stroll.using === item.id && !item.use.light && !item.use.cycle) return stroll.standUp()
    const [x, y] = childUsing(here, item, item.use).at
    buddy.follow(item.use.pal)
    stroll.walkTo(x, y, item.id)
  }
  function careFor(act) {
    if (!tamed) return setSel('pet:' + den)
    clear()
    petHome.go(act)
  }
  function patPet() {
    if (!tamed) return setSel('pet:' + den)
    clear()
    petHome.pat()
  }
  function patBuddy() {
    clear('Con vuốt ve, bạn ' + findPet(kid.pal).vi + ' thích lắm.')
    effect('pat', {}, 1700)
  }
  function tapFloor(event) {
    if (!placeTab || !opened || sel || event.target.closest('button')) return
    const box = event.currentTarget.getBoundingClientRect()
    clear()
    buddy.follow()
    stroll.walkTo((event.clientX - box.left) / box.width * 100, (event.clientY - box.top) / box.height * 100)
  }
  function throwBall() {
    clear('Đuổi theo bóng nào!')
    buddy.throwBall()
  }
  function restPet() {
    const pet = findPet(kid.pal).vi
    if (buddy.mode === 'nap') {
      clear('Bạn ' + pet + ' chạy tới với con!')
      return buddy.call()
    }
    clear('Suỵt, bạn ' + pet + ' đang ngủ.')
    buddy.nap({ x: space === 'bedroom' && kid.owned.includes('rug') ? 67 : here.pal[0], y: 97 })
  }
  function pick(item, keyboard) {
    if (item.tend) return tend(item)
    if (item.act) return careFor(item)
    if (item.space && !isOpen(kid, item.space)) return setNote('Con mở ' + findSpace(item.space).name.toLowerCase() + ' trước, rồi đổi món này nhé.')
    if (item.slot === 'acc' && !tamed) return setNote('Con rủ bạn ' + findPet(den).vi + ' về trước nhé.')
    if (item.space && owns(kid, item)) return playWith(item)
    if (owns(kid, item)) {
      clear()
      return onChange(wearItem(kid, item, item.slot === 'acc' ? den : space))
    }
    clear()
    setSel(item.id)
    if (keyboard) nextFocus.current = '.kw-bar [data-main]'
  }
  function buyItem(item, keyboard) {
    const next = buy(kid, item, item.slot === 'acc' ? den : space, unlimited)
    if (next === kid) return
    if (keyboard) nextFocus.current = '.kw-card'
    onChange(next)
    if (item.slot === 'pet') {
      const { en, vi } = findPet(item.value)
      clear('Đây là nhà của bạn ' + vi + '. Con chạm từng chỗ xem bạn sống thế nào nhé!')
      setSaid('Hello, ' + en + '!')
      return effect('open', { pet: true }, 2000)
    }
    if (item.opens) {
      clear('Con mở được ' + findSpace(item.opens).name.toLowerCase() + ' rồi!')
      settle()
      return effect('open', {}, 2400)
    }
    if (item.space) {
      clear(nothingYet ? 'Món đồ đầu tiên của con đấy!' : 'Món này ở đây này! Đẹp quá!')
      return effect('place', { id: item.id, first: nothingYet }, 2400)
    }
    clear(capital(item.vi) + ' đẹp quá!')
    // Vừa đổi mắt hay miệng thì giữ nguyên nét mặt để bé thấy món mới.
    effect('sparkle', { plain: Object.hasOwn(partNames, item.slot) }, 1300)
  }
  function goBack() {
    const refund = kid.undo.at(-1).cost, next = undo(kid)
    clear(refund ? 'Đã quay lại. Con nhận lại ' + refund + ' sao.' : 'Đã quay lại như trước.')
    onChange(next)
    if (isOpen(next, space)) settle()
    else enter(basePlace)
  }
  function openWish(item) {
    clear()
    const target = (item.tab === 'hero' ? heroGroups(kid) : tabs.find(entry => entry.id === item.tab).groups).find(entry => entry.id === item.group)
    setTab(item.tab)
    setGroup(item.group)
    setPart(item.part ?? '')
    setPage(Math.max(0, Math.floor(target.items.filter(entry => !item.part || entry.slot === item.part).findIndex(entry => entry.id === item.id) / perPage)))
    if (target.space) enter(target.id)
    if (target.pet) setDen(target.pet)
    setSel(item.opens || !item.space || isOpen(kid, item.space) ? item.id : 'space:' + item.space)
  }

  // ----- Khung cảnh -----
  const trying = sel && !sel.opens ? sel : null
  const wornLook = trying && wearing(trying) ? dressed(kid.look, trying.slot, trying.value) : kid.look
  const wall = trying?.slot === 'wall' ? trying.value : wallOf(kid, space)
  const happy = ['wave', 'place', 'open', 'sparkle'].includes(fx?.type) ? 'happy' : ''
  const actors = [], lights = []
  let focus = [50, 80, 24], night = false
  if (placeTab && opened) {
    const items = here.items.filter(item => kid.owned.includes(item.id)), { spot } = stroll
    const using = items.find(item => item.id === stroll.using && !item.use.carry), use = using?.use, held = items.find(item => item.id === carry)?.use
    const watering = stroll.using === 'flowerbed' && space === 'flowers'
    if (space === 'flowers') flowerColors.forEach((tint, index) => {
      const grown = index < flowers, front = index % 2, now = fx?.type === 'pop' && fx.id === index
      actors.push({ key: 'flower-' + index, at: [5.5 + index * 5.35, front ? 58 : 55, 5], layer: 90 + front, kind: 'thing', item: grown ? 'flower' : 'sprout', tint: grown ? tint : undefined,
        still: !grown, anim: now ? 'sway#' + fx.n : grown && watering ? 'drink' : '', label: 'Bông hoa ' + (index + 1),
        tap: () => { clear('Hoa của con nở đẹp quá! Mình ngắm thôi, không hái nhé.'); effect('pop', { id: index }, 2100) } })
    })

    // Món đồ: đúng cỡ thật, đổi hình khi đang được dùng.
    for (const item of items) {
      const [x, y, width] = item.at, height = itemHeight(item), flying = fx?.type === 'place' && fx.id === item.id, busy = item === using
      if (flying) focus = [x, y, height, width]
      if (item.id === carry || busy && use.hide) continue
      const shape = item.use.cycle ? item.use.cycle[pictures[item.id] ?? 0] : item.use.light ? lit.includes(item.id) ? 'on' : '' : item.use.clock ? 'now' : busy ? use.state : ''
      const drawn = item.id + (shape ? ':' + shape : ''), layer = flat.has(item.id) ? 1 : flying ? 260 : Math.round(y * 2)
      // Hình trạng thái (tủ mở cửa, tháp cao hơn) giữ nguyên thước cm của hình gốc. Cánh tủ lạnh mở sang phải nên thân tủ đứng yên.
      const wide = shape ? width * thingWidth(drawn) / thingWidth(item.id) : width
      const now = new Date()
      actors.push({ key: item.id, at: [busy && use.hinge ? x + (wide - width) / 2 : x, y, wide], kind: 'thing', item: drawn, tint: item.use.clock ? now.getHours() + ':' + now.getMinutes() : undefined, layer, label: item.en + ', ' + item.vi,
        anim: flying ? 'fly#' + fx.n : busy && use.itemAnim ? use.itemAnim : '',
        from: flying ? [(50 - x) / 100 * size.stageWidth, (66 - y) / 100 * size.stageHeight, Math.min(34 / width, 46 / height, 5)] : undefined,
        tap: () => playWith(item) })
      if (item.use.light && lit.includes(item.id)) {
        const [fx2, fy, radius] = item.use.light
        lights.push([x + (fx2 - .5) * width, y - (1 - fy) * height, radius])
      }
    }
    night = lights.length > 0 || Boolean(use?.dark)

    if (canFollow(kid.pal)) {
      const nap = buddy.mode === 'nap', near = placeNear(here, buddy.y), patted = fx?.type === 'pat'
      const width = petWidth(kid.pal, nap, here.me[2], near)
      if (patted) focus = [buddy.x, buddy.y, petHeight(width, nap)]
      actors.push({ key: 'pet-' + kid.pal, kind: 'pet', item: kid.pal, acc: kid.petAcc[kid.pal] ?? '', at: [buddy.x, buddy.y, width], stage: nap ? 'lie' : '', mood: nap ? 'sleep' : patted ? 'happy' : '',
        move: buddy.time, flip: buddy.right, sleepy: nap, anim: patted ? 'wag' : nap ? 'breathe' : buddy.going ? kid.pal === 'bunny' ? 'hop' : 'walk' : '',
        label: 'Bạn ' + findPet(kid.pal).vi + ', đang đi cùng con', tap: nap ? restPet : patBuddy })
      if (buddy.mode === 'out' || buddy.mode === 'back') {
        const back = buddy.mode === 'back'
        actors.push({ key: 'ball', at: [buddy.x + (back ? buddy.right ? 4 : -4 : 0), buddy.y, 4.4], layer: 230, kind: 'thing', item: 'ball', still: true, move: back ? buddy.time : 0,
          anim: back ? '' : 'toss', from: [spot.x - buddy.x, spot.y - 22 - buddy.y] })
      }
    }

    const addMe = actor => actors.push({ key: 'me', kind: 'hero', look: kid.look, mood: happy, label: kid.name + ', dùng phím mũi tên để đi', onKeyDown: walkByKey,
      tap: () => { clear('Hi! I\'m ' + kid.name + '.'); effect('wave', {}, 1400) }, ...actor })
    const getUp = () => { clear(); stroll.standUp() }
    if (using || watering) {
      const item = using ?? { id: 'flowerbed', at: [27, 66, 60], near: placeNear(here, 66), art: 'sprout' }, how = use ?? flowerBed
      const { onItem, ...me } = using ? childUsing(here, item, how) : { at: [...flowerBedSpot, here.me[2] * placeNear(here, flowerBedSpot[1])], pose: how.pose, prop: how.prop }
      const tall = heroHeight(me.at[2], me.pose, me.only), itemLayer = Math.round(item.at[1] * 2)
      const layer = how.behind ? itemLayer - 1 : onItem ? Math.max(itemLayer + 2, flat.has(item.id) ? Math.round(me.at[1] * 2) : 0) : Math.round(me.at[1] * 2) + 1
      const turning = body => how.pivot ? pivotOf(item, how.pivot, body, heightOf(body[2], thingRatio(item.id))) : undefined
      addMe({ ...me, layer, look: { ...kid.look, ...how.look }, mood: me.mood ?? how.mood ?? '', sleepy: Boolean(how.sleep), move: 260, anim: how.anim ?? (how.sleep ? 'breathe' : ''), swap: how.swap,
        pivot: how.pivot ? pivotOf(item, how.pivot, me.at, tall) : undefined, label: kid.name + ': ' + how.en, tap: getUp })
      for (const extra of extrasOf(how, item, { ...me, height: tall, near: me.at[2] / here.me[2] }, here.me[2]))
        actors.push({ ...extra, layer: extra.under ? layer - 1 : how.pivot ? layer - 1 : (extra.lift > 100 ? 0 : layer) + extra.lift, pivot: extra.pivot ? turning(extra.at) : undefined })
      if (how.over) actors.push({ key: 'over', at: item.at, kind: 'thing', item: item.id + ':' + how.over, still: true, layer: layer + 1, anim: how.pivot ? how.anim : '', pivot: turning(item.at) })
    } else {
      const patting = fx?.type === 'pat'
      const near = placeNear(here, spot.y), width = here.me[2] * near, layer = Math.round(spot.y * 2) + 1
      // Diều bay phía giữa khung cảnh để không khuất ra ngoài mép.
      const flying = held?.extras, away = spot.x > 50
      if (flying) for (const extra of extrasOf(held, here.items[0], { at: [spot.x, spot.y, width], flip: away, near, height: heroHeight(width, held.pose) }, here.me[2])) actors.push({ ...extra, layer: layer + extra.lift, move: spot.time })
      addMe({ at: [spot.x, spot.y, width], front: 1, move: spot.time, flip: flying ? away : patting ? buddy.x < spot.x : spot.right !== Boolean(held?.prop?.flip) && spot.right,
        anim: stroll.going ? 'walk' : fx && (fx.type === 'wave' || fx.type === 'open' || fx.first) ? 'jump#' + fx.n : '',
        ...(held ? { pose: held.pose, prop: held.prop } : patting ? { pose: 'right' } : {}) })
    }
  }
  function walkByKey(event) {
    const step = arrows[event.key]
    if (!step || sel) return
    event.preventDefault()
    clear()
    buddy.follow()
    stroll.walkTo(stroll.spot.x + step[0], stroll.spot.y + step[1])
  }
  if (petTab) actors.push(...petHome.actors({ kid, look: kid.look, acc: trying?.slot === 'acc' ? trying.value : kid.petAcc[den] ?? '', onPat: patPet, onAct: careFor }))
  // Đường bay, đường trượt tính theo % khung cảnh, đổi sang px khi vẽ.
  const toPx = ([x, y, ...rest]) => [x / 100 * size.stageWidth, y / 100 * size.stageHeight, ...rest]
  const onStage = (anim, from) => anim === 'toss' ? toPx(from) : Array.isArray(from[0]) ? from.map(toPx) : from
  const sparks = effectSparks(fx, focus)
  const cheer = fx?.type === 'open' ? 'New place!' : fx?.type === 'place' && fx.first ? 'Yay!' : ''

  // ----- Thanh hướng dẫn và nút hành động -----
  const missing = sel ? sel.price - stars : 0
  function leaveItem() {
    clear()
    if (sel?.opens) enter(basePlace)
  }
  let title = said, text = note, guide = null, tone = '', hand = '', actions = []
  if (sel) {
    title = sel.en
    tone = sel.opens ? 'locked' : 'choose'
    const pinned = kid.wish === sel.id
    actions = [{ name: 'Thôi', icon: 'close', run: leaveItem },
      { name: pinned ? 'Bỏ ghim' : 'Ghim', icon: 'pin', pinned, run: () => { onChange(toggleWish(kid, sel.id)); setNote('') } }]
    if (missing > 0) {
      guide = { en: missing + ' more stars!', vi: 'Còn ' + missing + ' sao nữa. Con ghim lại để dành nhé!' }
      text = note || capital(sel.vi) + ': còn ' + missing + ' sao nữa.' + (sel.slot === 'pet' ? ' Đồ trong nhà đi kèm bạn ấy.' : '')
    } else {
      const ask = sel.opens ? 'Con muốn mở không?' : sel.slot === 'pet' ? 'Con muốn làm bạn không?' : sel.space ? 'Món này sẽ ở đâu nhỉ?' : 'Con thích không?'
      text = note || capital(sel.vi) + '. ' + ask + (sel.slot === 'pet' ? ' Đồ trong nhà đi kèm bạn ấy.' : '')
      guide = { en: (sel.opens ? 'Open the door?' : sel.slot === 'pet' ? 'Be my friend?' : sel.space ? 'Where will it go?' : 'Do you like it?') + ' Tap the green button!', vi: ask + ' Con chạm nút xanh nhé!' }
      actions.push({ name: (sel.opens ? 'Mở ' : 'Đổi ') + sel.price, icon: 'star', main: true, run: keyboard => buyItem(sel, keyboard) })
      if (dayOne) hand = 'main'
    }
  } else {
    const some = here.items.some(item => kid.owned.includes(item.id))
    const [vi, en] = heroTab ? ['Con chạm một món để mặc thử nhé.', 'Tap a picture to try it on!']
      : petTab ? group.id === 'dress' ? ['Con chọn đồ cho bạn thú nhé!', 'Dress up your pet!']
        : !tamed ? ['Bạn ' + findPet(den).vi + ' chưa về với con. Con nhận nuôi bạn thì có cả đồ trong nhà.', 'Do you want this friend?'] : ['Con chạm từng chỗ xem bạn ' + findPet(den).vi + ' sống thế nào nhé!', petHome.home.en]
        : group.id === 'paint' ? ['Con chọn màu tường mới nhé!', 'Choose a colour!']
          : group.id === 'tend' ? ['Con chăm vườn và gọi các bạn nhỏ đến chơi nhé!', 'Water the flowers!']
            : nothingYet && !dayOne && !gardenTab ? ['Con trả lời đúng để có sao đổi đồ nhé!', 'Answer and get stars!']
              : some ? ['Chạm sàn để đi, chạm món đồ để dùng nhé!', 'Tap to walk and play!'] : ['Con chạm một món nhé. Mỗi món có một chỗ bí mật!', 'Tap a picture!']
    guide = note ? said ? { en: said, vi: note } : null : { vi, en }
    text = note || vi
    if (dayOne) hand = 'card'
    if (placeTab && opened) {
      if (carry) actions.push({ name: 'Cất lại', icon: 'undo', run: putBack })
      if (canFollow(kid.pal)) actions.push({ name: 'Ném bóng', icon: 'ball', off: buddy.mode === 'out' || buddy.mode === 'back', run: throwBall },
        buddy.mode === 'nap' ? { name: 'Gọi dậy', icon: 'pet', run: restPet } : { name: 'Cho ngủ', icon: 'moon', run: restPet })
    }
    if (petTab && !tamed) actions.push({ name: 'Nhận nuôi', icon: 'pet', run: () => { clear(); setSel('pet:' + den) } })
    if (petTab && tamed) {
      actions.push({ name: 'Vuốt ve', icon: 'hand', run: patPet })
      if (canFollow(den)) actions.push({ name: kid.pal === den ? 'Để ở nhà' : 'Rủ đi cùng', icon: kid.pal === den ? 'home' : 'pet', pinned: kid.pal === den, run: followMe })
    }
  }
  const hear = () => { setTouched(true); say(said && !sel ? '' : title, guide ?? { vi: text, en: 'Tap a picture!' }) }

  const wish = kid.wish ? findItem(kid.wish) : null, wishLeft = wish ? Math.max(0, wish.price - stars) : 0
  const wishText = wishLeft ? 'Còn ' + wishLeft + ' sao nữa' : 'Đủ sao rồi!'
  const pager = pages > 1
  const parts = group.parts && <div className="kw-parts" role="group" aria-label={'Phần của ' + group.name}>
    {group.parts.map(item => <button key={item.id} type="button" aria-label={item.name} title={item.name} aria-pressed={item === part} data-pointer-target={'kid:part:' + item.id} onClick={() => openPart(item)}>
      <Art art={{ kind: 'hero', only: partNames[item.id] ?? lookParts[item.id] ?? item.id, ratio: 1, look: { ...kid.look, ...group.icon.look, ...partLooks[item.id] } }} height={34} most={34} />
      {(item === part || group.parts.length < 3) && size.wide && <span>{item.name}</span>}</button>)}
  </div>
  const turn = step => setPage((shownPage + step + pages) % pages)
  const roomy = size.wide && size.stageWidth > 560

  return <section ref={root} className="kw" data-shape={size.shape} data-pointer-board="" aria-label={'Thế giới của ' + kid.name}
    data-watch={watch ? '' : undefined} onClickCapture={watch && halt} onKeyDownCapture={watch && (event => { if (event.key !== 'Tab') halt(event) })}
    onKeyDown={event => { if (event.key === 'Escape' && sel) { event.stopPropagation(); leaveItem() } }}
    style={{ '--kw-stage-width': size.stageWidth + 'px', '--kw-stage-height': size.stageHeight + 'px', '--kw-bar': size.bar + 'px',
      '--kw-card': size.card + 'px', '--kw-art': size.art + 'px', '--kw-cols': dayOne && size.wide && size.rows > 1 ? 2 : size.cols }}>
    <header className="kw-head">
      <div className="kw-who">
        <span className="kw-face"><Sprite kind="hero" only="bust" look={kid.look} /></span>
        <h2>Thế giới của {kid.name}</h2>
      </div>
      <nav className="kw-tabs" aria-label="Không gian của con">
        {tabs.map(item => <button key={item.id} type="button" aria-label={item.name} title={item.name} aria-pressed={item.id === tabId} data-pointer-target={'kid:tab:' + item.id}
          onClick={() => openTab(item)}><Glyph name={item.id} />{roomy && <span>{item.name}</span>}</button>)}
      </nav>
      <div className="kw-tools">
        <Moving key={kid.wallet} calm={calm} anim={touched || kid.undo.length ? 'pop' : ''} className="kw-wallet" role="status" aria-label={unlimited ? 'Sao không giới hạn' : kid.wallet + ' sao trong ví'}>
          <StarIcon size={30} />{unlimited ? '∞' : kid.wallet}</Moving>
        {!watch && <button type="button" className="kw-square kw-calm" aria-label={comfort.calm ? 'Bật chuyển động' : 'Giảm chuyển động'} aria-pressed={comfort.calm}
          title={comfort.calm ? 'Bật chuyển động' : 'Giảm chuyển động'} onClick={() => onComfort({ ...comfort, calm: !comfort.calm })}><Glyph name={comfort.calm ? 'still' : 'move'} /></button>}
        {onFull && <button type="button" className="kw-square" aria-label={full ? 'Thu nhỏ, về màn hình cô' : 'Phóng to cho bé xem'} title={full ? 'Thu nhỏ, về màn hình cô' : 'Phóng to cho bé xem'}
          onClick={() => onFull(!full)}><Glyph name={full ? 'shrink' : 'grow'} /></button>}
        {onLeave && <button type="button" className="kw-square kw-leave" data-pointer-target="kid:leave" aria-label="Con xong rồi, về phòng chờ" title="Con xong rồi, về phòng chờ" onClick={onLeave}><Glyph name="check" width={3.2} /></button>}
      </div>
    </header>

    <div className="kw-main">
      <section className="kw-stage" data-pointer-board="board:kid-stage" aria-label={tab.name} data-floor={placeTab && opened || undefined} onClick={tapFloor}>
        {!heroTab && <Backdrop scene={petTab ? 'home-' + den : space} wall={wallColors[wall] ?? here.wall} night={night} />}
        {heroTab && <DressingRoom kid={kid} groups={groups} active={group.id} onOpen={openGroup} scale={size.stageWidth / 800}><Moving as="div" calm={calm} anim={fx?.type === 'sparkle' ? 'jump#' + fx.n : ''} className="kw-model"><Sprite kind="hero" look={wornLook} mood={fx?.plain ? '' : happy} /></Moving></DressingRoom>}
        {actors.map(({ key, at: [x, y, width], front = 0, layer, label, anim, from, tap, still, ghost, move, flip, turn, pivot, origin = pivot || middleOf(anim), swap, sleepy, onKeyDown, clip, onItem, lift, under, ...picture }) => {
          const body = <><Moving calm={calm} anim={anim} from={from && onStage(anim, from)} className="kw-body" style={origin ? { transformOrigin: origin } : undefined}><span className="kw-turn" style={turn ? { transform: 'rotate(' + turn + 'deg)' } : clip ? { clipPath: 'inset(-40% -40% ' + clip + '% -40%)' } : undefined} data-flip={flip || undefined} data-crop={picture.only === 'bust' || undefined}>
            {swap ? <span className="kw-swap"><Moving calm={calm} anim="legKick"><Sprite {...picture} /></Moving><Moving calm={calm} anim="legRest" data-rest=""><Sprite {...picture} pose="" /></Moving></span> : <Sprite {...picture} />}</span></Moving>
            {sleepy && <Moving calm={calm} anim="bob" className="kw-zzz" data-side={turn ? '' : undefined} aria-hidden="true">z<b>Z</b></Moving>}</>
          const place = { left: percent(x), top: percent(y), width: percent(width), zIndex: layer ?? Math.round(y * 2) + front,
            transition: move && !calm ? ['left', 'top', 'width'].map(name => name + ' ' + move + 'ms linear').join(', ') : undefined }
          return still ? <span key={key} className="kw-actor" data-prop={key} style={place}>{body}</span>
            : <button key={key} type="button" className="kw-actor" data-actor={key} data-pointer-target={'kid:at:' + key} data-ghost={ghost || undefined} aria-label={label} style={place} onClick={tap} onKeyDown={onKeyDown}>{body}</button>
        })}
        {placeTab && <span className="kw-night" data-on={night || undefined} aria-hidden="true" />}
        {lights.map(([x, y, radius]) => <span key={x + '-' + y} className="kw-glow" aria-hidden="true" style={{ left: percent(x), top: percent(y), width: percent(radius * 2) }} />)}
        {placeTab && !opened && <div className="kw-closed"><span className="kw-spot kw-spot-locked">
          <Art art={{ kind: 'thing', item: here.art, ratio: thingRatio(here.art) }} height={size.stageHeight * .3} most={size.stageWidth * .34} />
          <span className="kw-spot-mark"><Glyph name="lock" size={Math.round(size.stageWidth * .07)} /></span></span></div>}
        {placeTab && trying?.space && <div className="kw-closed kw-secret"><span className="kw-spot">
          <Moving calm={calm} anim="bob"><Art art={artOf(trying, kid, den)} height={size.stageHeight * .32} most={size.stageWidth * .31} /></Moving>
          <span className="kw-spot-mark" aria-hidden="true">?</span></span></div>}
        {sparks.map(({ item, x, y, width, anim }, index) => <span key={anim + index} className="kw-spark" style={{ left: percent(x), top: percent(y), width: percent(width) }}>
          <Moving calm={calm} anim={anim} className="kw-body"><Sprite kind="thing" item={item} /></Moving></span>)}
        {cheer && <div className="kw-cheer" lang="en"><span>{cheer}</span></div>}
      </section>

      <div className="kw-side">
        {wish ? <button type="button" className="kw-wish" data-pointer-target="kid:wish" data-ready={!wishLeft || undefined} aria-label={'Món con mong muốn: ' + wish.en + ', ' + wishText} onClick={() => openWish(wish)}>
          <Moving calm={calm} anim={wishLeft ? '' : 'pulse'} className="kw-wish-art"><Art art={artOf(wish, kid, den)} height={46} most={56} /></Moving>
          <span className="kw-wish-text">{wishText}<Meter value={stars / wish.price} /></span>
        </button> : <div className="kw-wish kw-no-wish"><Glyph name="pin" size={30} /><span>Ghim món con thích</span></div>}
        <button type="button" className="kw-undo" data-pointer-target="kid:undo" aria-label="Quay lại bước trước" title="Quay lại bước trước" disabled={!watch && !kid.undo.length} onClick={goBack}><Glyph name="undo" size={30} /></button>
      </div>

      <div className="kw-bar" data-tone={tone}>
        <Moving as="button" type="button" calm={calm} anim={!touched ? 'pulse' : ''} className="kw-hear" data-pointer-target="kid:hear" aria-label="Nghe lại" title="Nghe lại" onClick={hear}><Glyph name="sound" size={36} /></Moving>
        <p className="kw-guide" aria-live="polite">{title && <b lang="en">{title}</b>}{text}</p>
        {actions.map(({ name, icon, main, pinned, off, run }) => <span className="kw-action" key={name}>
          <Moving as="button" type="button" calm={calm} anim={main && hand === 'main' ? 'pulse' : ''} data-pointer-target={'kid:do:' + icon} data-main={main ? '' : undefined} data-pinned={pinned || undefined} disabled={off && !watch} aria-label={name} title={name}
            onClick={event => run(event.detail === 0)}>{icon && <Glyph name={icon} size={27} width={2.8} />}{(main || size.wide && actions.length < 3) && <span>{name}</span>}</Moving>
          {main && hand === 'main' && <Moving calm={calm} anim="hand" className="kw-hand"><HandIcon size={34} /></Moving>}
        </span>)}
      </div>

      <section className="kw-shop" aria-label="Tủ đồ và cửa hàng">
        <div className="kw-groups" role="group" aria-label="Nhóm đồ">
          {groups.map(item => {
            const shut = item.space ? !isOpen(kid, item.id) : Boolean(item.pet) && !petsOf(kid).includes(item.pet), cost = item.space?.price ?? (item.pet ? findPet(item.pet).price : 0)
            const icon = heroTab ? { kind: 'hero', only: item.icon?.only, look: { ...kid.look, ...item.icon?.look }, ratio: 1 }
              : item.space ? { kind: 'thing', item: item.space.art, ratio: thingRatio(item.space.art) }
                : item.pet ? { kind: 'pet', item: item.pet, acc: kid.petAcc[item.pet] ?? '', ratio: .8 }
                  : item.id === 'dress' ? { kind: 'pet', item: den, acc: 'party', ratio: .85 } : { kind: 'thing', item: 'water', ratio: 1.2 }
            const name = item.name + (shut ? (item.pet ? ', làm bạn bằng ' : ', mở bằng ') + cost + ' sao' : '')
            return <button key={item.id} type="button" aria-label={name} title={name} aria-pressed={item === group} data-pointer-target={'kid:group:' + item.id} data-shut={shut || undefined} onClick={() => openGroup(item)}>
              {item.tones ? <span className="kw-tones">{item.tones.map(color => <i key={color} style={{ background: color }} />)}</span> : item.id === 'paint' ? <Glyph name="paint" size={32} /> : <Art art={icon} height={40} most={48} />}
              {shut && <span className="kw-chip-lock"><Glyph name="lock" size={19} width={2.8} /></span>}
            </button>
          })}
          {!size.wide && pager && <button type="button" className="kw-more" data-pointer-target="kid:next" aria-label={'Xem thêm đồ, trang ' + (shownPage + 1) + '/' + pages} onClick={() => turn(1)}><Glyph name="right" size={30} width={3} /></button>}
        </div>
        {size.wide && <div className="kw-shop-head">{parts || <h3>{dayOne ? 'Vừa với con' : group.name}</h3>}
          {pager && <div><button type="button" className="kw-square" data-pointer-target="kid:prev" aria-label="Trang trước" onClick={() => turn(-1)}><Glyph name="left" width={3} /></button>
            {shownPage + 1}/{pages}<button type="button" className="kw-square" data-pointer-target="kid:next" aria-label="Trang sau" onClick={() => turn(1)}><Glyph name="right" width={3} /></button></div>}</div>}
        {!size.wide && parts}
        <div className="kw-cards">
          {list.slice(shownPage * perPage, (shownPage + 1) * perPage).map((item, index) => {
            const withPet = Boolean(item.act), own = item.care || (withPet ? tamed : owns(kid, item)), on = inUse(kid, item, item.slot === 'acc' ? den : space), shut = item.space && !isOpen(kid, item.space) || Boolean(item.act) && !tamed, chosen = selId === item.id
            const state = on ? item.space ? 'đã có' : 'đang dùng' : item.care ? 'miễn phí' : own ? 'đã có' : withPet ? 'chưa có, đi kèm bạn ' + findPet(den).vi : item.price + ' sao'
            return <button key={item.id} type="button" className="kw-card" data-pointer-target={'kid:card:' + item.id} aria-pressed={chosen || on} data-chosen={chosen || undefined} data-shut={shut || undefined}
              aria-label={item.en + ', ' + item.vi + ', ' + state} style={item.slot === 'wall' ? { background: wallColors[item.value] ?? here.wall } : undefined}
              onClick={event => pick(item, event.detail === 0)}>
              <span className="kw-card-art"><Art art={artOf(item, kid, den)} height={size.art} /></span>
              <span className="kw-card-name" lang="en">{item.en}</span>
              <span className="kw-card-state">{on ? <span className="kw-on"><Glyph name="check" size={24} width={3.4} /></span>
                : own ? <span className="kw-own">{item.care ? 'Miễn phí' : 'Đã có'}</span>
                  : withPet ? <span className="kw-with-pet"><Glyph name="lock" size={18} width={2.8} />Chưa có</span>
                  : <><StarIcon size={22} />{item.price}{item.price > stars && !shut && <Meter value={kid.wallet / item.price} className="kw-small" />}</>}</span>
              {hand === 'card' && index === 0 && <Moving calm={calm} anim="hand" className="kw-hand kw-card-hand"><HandIcon size={46} /></Moving>}
            </button>
          })}
        </div>
      </section>
    </div>
  </section>
}

import { useState } from 'react'
import { findPet, thingRatio } from './catalog.js'
import { nearOf, petHomes } from './pet-homes.js'
import { extrasOf, petHeight, petUsing, petWidth } from './scene.js'
import { heightOf, widthOf } from './scale.js'
import { useStroll } from './use-stroll.js'

const flatThings = new Set(['pebbles', 'sea', 'hole', 'carrots', 'slope'])

// Nơi sống của một con thú: thú tự đi ăn, ngủ, chơi như ngoài đời khi bé chạm vào từng chỗ.
export function usePetHome({ pet, owned, calm, onSay }) {
  const home = petHomes[pet], byMe = [home.me[0] + (home.zoom > 27 ? 18 : 15), home.me[1]]
  const [ball, setBall] = useState('')
  const walker = useStroll({ start: home.home, floor: home.floor, calm, onArrive: arrive })
  function arrive(goal) {
    const act = home.acts.find(item => item.id === goal)
    if (goal === 'fetched') {
      setBall('')
      return onSay('Good dog!', 'Cún mang bóng về tận tay con!')
    }
    if (goal === 'pat') return onSay('Good ' + findPet(pet).en + '!', 'Con vuốt ve, bạn ' + findPet(pet).vi + ' thích lắm.')
    if (act?.use.fetch) {
      setBall('back')
      return walker.walkTo(...byMe, 'fetched')
    }
    if (act?.use.path) walker.stay(...petUsing(home, act).at)
    if (act) onSay(act.use.en, act.use.text)
  }
  function go(act) {
    setBall(act.use.fetch ? 'out' : '')
    if (act.use.groom) return walker.walkTo(...byMe, act.id)
    if (act.use.fetch) return walker.walkTo(85, 78, act.id)
    if (walker.using === act.id) return walker.standUp()
    // Có dốc thì thú trèo lên đỉnh trước rồi mới trượt xuống.
    const { at: [x, y], from: [[up, over]] = [[0, 0]] } = petUsing(home, act)
    walker.walkTo(x + up, y + over, act.id, Boolean(act.use.path))
  }
  function pat() {
    setBall('')
    walker.walkTo(...byMe, 'pat')
  }

  // look, acc: ngoại hình của bé và phụ kiện của thú.
  function actors({ kid, look, acc, onPat, onAct }) {
    const list = [], act = owned ? home.acts.find(item => item.id === walker.using) : null, use = act?.at && !act.use.fetch ? act.use : null
    for (const item of home.acts) {
      if (!item.at || item.use.fetch && ball) continue
      const busy = use && item === act, y = item.at[1], layer = flatThings.has(item.art) ? 1 : Math.round(y * 2)
      list.push({ key: item.id, at: item.at, kind: 'thing', item: item.art + (busy && use.itemAnim === 'bat' ? ':free' : ''), layer: busy && use.itemFront ? 240 : layer, label: item.en + ', ' + item.vi,
        anim: busy && use.itemAnim ? use.itemAnim : '', tap: () => onAct(item) })
      if (busy && use.over) list.push({ key: 'over', at: item.at, kind: 'thing', item: item.art + ':' + use.over, still: true, layer: Math.round(y * 2) + 5 })
    }
    const { spot, going } = walker, grooming = act?.use.groom || walker.using === 'pat' || walker.using === 'fetched'
    const near = use ? nearOf(home, act.at[1]) : nearOf(home, spot.y)
    const body = use ? petUsing(home, act) : { at: [spot.x, spot.y, petWidth(pet, false, home.zoom, near)], mood: grooming ? 'happy' : '', flip: spot.right }
    const lies = body.stage === 'lie', layer = body.onItem ? Math.round(act.at[1] * 2) + 3 : Math.round(body.at[1] * 2) + 1
    list.push({ key: 'pet-' + pet, kind: 'pet', item: pet, acc, layer, label: 'Bạn ' + findPet(pet).vi, move: use?.path ? 0 : use ? 300 : spot.time, tap: onPat, ghost: !owned,
      ...body, sleepy: body.mood === 'sleep', anim: going ? home.move : use?.anim ? use.anim : (lies ? 'breathe' : grooming ? 'wag' : '') })
    if (use) for (const extra of extrasOf(use, act, { ...body, near, height: petHeight(body.at[2], lies) }, home.zoom)) list.push({ ...extra, layer: layer + extra.lift })
    if (ball) {
      const width = widthOf({ cm: 16 }, thingRatio('ball'), home.zoom, near), side = spot.right ? 1 : -1
      list.push({ key: 'ball', kind: 'thing', item: 'ball', still: true, layer: 239, ...(ball === 'out' ? { at: [88, 80, width], anim: 'toss', from: [home.me[0] + 8 - 88, home.me[1] - 26 - 80] }
        : { at: [spot.x + side * 5, spot.y - 1, width], move: spot.time }) })
    }
    if (owned) {
      const width = home.zoom * nearOf(home, home.me[1]), brushing = act?.use.groom
      list.push({ key: 'me', kind: 'hero', look: { ...look, ...home.look }, at: [home.me[0], home.me[1], width], layer: Math.round(home.me[1] * 2) + 2, label: kid.name, tap: onPat,
        pose: grooming ? 'floor right' : ball === 'out' ? 'up' : '', prop: brushing ? { item: 'brush', cm: 9, grip: [.2, .3] } : undefined })
    }
    return list
  }
  const height = heightOf(home.zoom, 240 / 370)
  return { home, walker, ball, go, pat, actors, height, reset: () => { walker.reset(); setBall('') } }
}

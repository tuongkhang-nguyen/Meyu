import test from 'node:test'
import assert from 'node:assert/strict'
import { gameStars } from '../src/kid-world/star-rules.js'
import { buy, createKid, earn, growFlowers, inUse, isOpen, owns, petsOf, restoreKids, sampleKids, saveKids, setGender, toggleWish, undo, useItem } from '../src/kid-world/kid-state.js'
import { allItems, findItem, firstPicks, flowerColors, heroGroups, spaces, suits, tabs } from '../src/kid-world/catalog.js'
import { drawing, plainLook } from '../src/kid-world/drawings.js'
import { backdrops } from '../src/kid-world/backdrops.js'
import '../src/kid-world/pet-backdrops.js'
import { canFollow, petHomes, petSizes } from '../src/kid-world/pet-homes.js'
import { childUsing, extrasOf, itemHeight, petUsing } from '../src/kid-world/scene.js'

const times = (count, answer) => Array(count).fill(answer)
const placeholder = JSON.stringify(drawing({ item: 'missing' }).shapes)
const drawn = (item, message) => assert.notEqual(JSON.stringify(drawing({ item }).shapes), placeholder, message ?? item)
const kid = (stars = 100) => createKid({ id: 'k', name: 'Bống', look: { hair: 'buns' }, stars })

test('the star rule rewards right answers, corrections and finishing, never guessing', () => {
  assert.deepEqual(gameStars(times(10, 'first')), { first: 20, fixed: 0, streak: 3, finish: 3, total: 26, capped: false })
  assert.equal(gameStars(times(10, 'wrong')).total, 3)
  assert.equal(gameStars(times(10, 'fixed')).total, 13)
  assert.equal(gameStars(['first', 'first', 'fixed', 'first', 'skipped']).total, 10)
  assert.deepEqual(gameStars(times(30, 'first')), { first: 60, fixed: 0, streak: 10, finish: 3, total: 30, capped: true })
  assert.equal(gameStars(times(10, 'first'), { replay: true }).total, 3)
})

test('buying needs enough stars, spends once and undo returns every star', () => {
  const lamp = findItem('lamp'), start = kid(50), bought = buy(start, lamp)
  assert.equal(bought.wallet, 10)
  assert.equal(bought.total, 50)
  assert.ok(inUse(bought, lamp))
  assert.equal(buy(bought, lamp), bought)
  assert.equal(buy(bought, findItem('rug')), bought)
  const back = undo(earn(bought, 5))
  assert.equal(back.wallet, 55)
  assert.ok(!owns(back, lamp))
  assert.equal(undo(back), back)
})

test('unlimited stars buy and open everything without touching the wallet', () => {
  let state = kid(0)
  for (const item of allItems) state = buy(state, item, 'bedroom', true)
  for (const item of allItems) state = buy(state, item, 'bedroom', true)
  assert.ok(allItems.every(item => owns(state, item)))
  assert.equal(state.wallet, 0)
  assert.equal(undo(state).wallet, 0)
})

test('stars open a space and undo closes it again', () => {
  const kitchen = findItem('space:kitchen')
  assert.equal(isOpen(buy(kid(59), kitchen), 'kitchen'), false)
  const open = buy(kid(60), kitchen)
  assert.ok(isOpen(open, 'kitchen'))
  assert.equal(open.wallet, 0)
  assert.equal(isOpen(undo(open), 'kitchen'), false)
})

test('items in a closed space cannot be bought before the space opens', () => {
  const start = kid(200), kettle = findItem('kettle')
  assert.equal(buy(start, kettle), start)
  assert.ok(owns(buy(buy(start, findItem('space:kitchen')), kettle), kettle))
})

test('saved children come back the same and broken data falls back to the samples', () => {
  const kids = [buy(kid(100), findItem('rug')), ...sampleKids()]
  const back = restoreKids(saveKids({ kids, current: 'minh' }))
  assert.equal(back.current, 'minh')
  assert.deepEqual(back.kids, kids.map(item => ({ ...item, undo: [] })))
  const { flowers, ...older } = kid()
  assert.equal(restoreKids(JSON.stringify({ version: 1, current: 'k', kids: [{ ...older, words: 5 }] })).kids[0].flowers, 5)
  for (const text of [null, '', '{', '{"version":1,"kids":[{}]}', '{"version":9,"kids":[]}'])
    assert.deepEqual(restoreKids(text).kids.map(item => item.name), ['An', 'Minh', 'Bo'])
})

test('clothes, walls and pets apply to the right place', () => {
  let state = buy(kid(400), findItem('hat:cap'))
  assert.equal(state.look.hat, 'cap')
  assert.equal(useItem(state, findItem('hat:cap')).look.hat, 'none')
  assert.equal(useItem(state, findItem('top:dress')), state)
  state = useItem(buy(state, findItem('hair:short')), findItem('hair:buns'))
  assert.equal(state.look.hair, 'buns')
  state = buy(buy(state, findItem('wall:blue'), 'kitchen'), findItem('pet:dog'))
  assert.deepEqual(state.walls, { kitchen: 'blue' })
  state = buy(buy(state, findItem('acc:scarf'), 'dog'), findItem('pet:cat'))
  assert.deepEqual([petsOf(state), state.pal, state.petAcc], [['dog', 'cat'], 'cat', { dog: 'scarf' }])
  assert.equal(useItem(state, findItem('pet:cat')).pal, '')
  assert.deepEqual(useItem(state, findItem('acc:scarf'), 'panda').petAcc, { dog: 'scarf' })
})

test('a wish clears once it is bought and returns on undo', () => {
  const state = buy(toggleWish(kid(100), 'rug'), findItem('rug'))
  assert.equal(state.wish, '')
  assert.equal(undo(state).wish, 'rug')
})

test('flowers only grow, up to the size of the flower bed', () => {
  const start = kid(), grown = growFlowers(start, 3)
  assert.equal(grown.flowers, start.flowers + 3)
  assert.equal(growFlowers(grown, 99).flowers, flowerColors.length)
})

test('wild animals stay in their own home while house pets can go out with the child', () => {
  let state = kid(1000)
  for (const pet of Object.keys(petHomes)) {
    state = buy({ ...state, pal: '' }, findItem('pet:' + pet))
    assert.equal(state.pal, canFollow(pet) ? pet : '', pet)
  }
  assert.deepEqual(petsOf(state).filter(canFollow), ['cat', 'dog', 'bunny'])
  assert.equal(restoreKids(saveKids({ kids: [{ ...state, pal: 'fox' }], current: 'k' })).kids[0].pal, '')
})

test('every item has its own use, drawn completely and inside the scene', () => {
  for (const space of spaces) for (const item of space.items) {
    const { id, use } = item
    assert.ok(use?.en && (use.text || use.clock), id)
    const { at: [x, y, width], prop } = childUsing(space, item, use)
    assert.ok(x - width * .3 >= 0 && x + width * .3 <= 100 && y > 0 && y <= 112, id + ' ' + [x, y, width])
    if (prop) drawn(prop.item, id)
    for (const state of [use.state, use.over, use.light && 'on', use.clock && 'now', ...use.cycle ?? []].filter(Boolean)) drawn(id + ':' + state)
    for (const extra of extrasOf(use, item, { at: [x, y, width], height: 40, near: 1 }, space.me[2])) drawn(extra.item, id)
  }
  assert.notDeepEqual(drawing({ kind: 'hero', pose: 'sit' }).shapes, drawing({ kind: 'hero' }).shapes)
})

test('a child sits on the ground only where there is no chair, and slopes stay inside the scene', () => {
  const seats = new Set(['desk', 'chair', 'table', 'bench', 'swing', 'hammock'])
  for (const { id, use } of spaces.flatMap(space => space.items)) {
    assert.equal(/\bsit\b/.test(use.pose ?? ''), seats.has(id), id)
    if (use.pose?.includes('floor')) assert.equal(use.seat, undefined, id)
  }
  const height = pose => drawing({ kind: 'hero', pose }).view[3]
  assert.ok(height('floor') < height('sit') && height('sit') < height('') && height('kick') === height(''))
  for (const home of Object.values(petHomes)) for (const act of home.acts.filter(item => item.use.path)) {
    const { at: [x, y, width], from } = petUsing(home, act)
    assert.deepEqual(from.at(-1).slice(0, 2), [0, 0])
    for (const [dx, dy] of from) assert.ok(x + dx - width * .5 >= 0 && x + dx + width * .5 <= 100 && y + dy > 20 && y + dy <= 98, act.id)
  }
})

test('a fully furnished space stays tidy: nothing hides another thing', () => {
  // Những cặp cố ý chạm nhau: thang dựa vào cây, ván dựng dưới tán dừa, thiên nga bơi trước cầu.
  const together = new Set(['ladder orangetree', 'palm surfboard', 'bridge swan', 'gazebo reeds', 'beanbag tent'])
  for (const space of spaces) {
    const boxes = space.items.map(item => { const [x, y, width] = item.at; return { id: item.id, left: x - width / 2, right: x + width / 2, top: y - itemHeight(item), bottom: y } })
    const area = ({ left, right, top, bottom }) => Math.max(0, right - left) * Math.max(0, bottom - top)
    boxes.forEach((one, index) => boxes.slice(index + 1).forEach(other => {
      if (together.has([one.id, other.id].sort().join(' '))) return
      const shared = area({ left: Math.max(one.left, other.left), right: Math.min(one.right, other.right), top: Math.max(one.top, other.top), bottom: Math.min(one.bottom, other.bottom) })
      assert.ok(shared / Math.min(area(one), area(other)) <= .15, space.id + ': ' + one.id + ' / ' + other.id)
    }))
  }
})

test('a child who owns an item can always enter the space where it stands', () => {
  const moved = { ...kid(), owned: [...kid().owned, 'mushroom'], rooms: ['bedroom', 'yard'] }
  assert.deepEqual(restoreKids(JSON.stringify({ version: 1, current: 'k', kids: [moved] })).kids[0].rooms, ['bedroom', 'yard', 'park'])
})

test('things keep their real size next to each other', () => {
  const zoomOf = Object.fromEntries(spaces.map(space => [space.id, space.me[2]]))
  const cm = id => { const item = findItem(id); return itemHeight(item) / (800 / 580) / item.near / zoomOf[item.space] * 240 / 2.6 }
  const child = 110
  for (const id of ['cups', 'kettle', 'cake', 'ball', 'duck', 'teddy', 'crab', 'frog', 'robot', 'drum', 'chair', 'desk', 'table']) assert.ok(cm(id) < child, id + ' ' + cm(id))
  for (const id of ['fridge', 'tree', 'swing', 'palm', 'orangetree', 'grapes', 'gazebo', 'flowerarch', 'lighthouse']) assert.ok(cm(id) > child, id + ' ' + cm(id))
  assert.ok(cm('duck') < cm('teddy') && cm('teddy') < cm('chair') && cm('chair') < cm('fridge') && cm('fridge') < cm('tree') && cm('tree') < cm('lighthouse'))
  const { bunny, cat, fox, dog, penguin, panda } = petSizes
  assert.deepEqual([bunny, cat, fox, dog, penguin, panda], [bunny, cat, fox, dog, penguin, panda].toSorted((a, b) => a - b))
})

test('each pet has its own habitat with a place to eat and a place to rest', () => {
  const pets = allItems.filter(item => item.slot === 'pet').map(item => item.value)
  assert.deepEqual(Object.keys(petHomes), pets)
  assert.equal(new Set(pets.map(pet => JSON.stringify(backdrops['home-' + pet]))).size, pets.length)
  for (const pet of pets) {
    const home = petHomes[pet], acts = home.acts
    assert.ok(acts.some(act => act.use.anim === 'nibble') && acts.some(act => act.use.lie && !act.use.awake), pet)
    for (const act of acts) {
      assert.ok(act.use.en && act.use.text, act.id)
      drawn(act.art)
      if (!act.at) continue
      if (act.use.over) drawn(act.art + ':' + act.use.over)
      const [x, , width] = petUsing(home, act).at
      assert.ok(x - width / 2 >= -1 && x + width / 2 <= 101, act.id)
    }
  }
})

test('the garden has several corners, one of them open from the start', () => {
  const garden = spaces.filter(space => space.garden)
  assert.equal(garden.length, 6)
  assert.deepEqual(garden.filter(space => isOpen(kid(), space.id)).map(space => space.id), ['flowers'])
  const places = id => tabs.find(tab => tab.id === id).groups.filter(group => group.space).map(group => group.id)
  assert.deepEqual([...places('home'), ...places('garden')].sort(), spaces.map(space => space.id).sort())
})

test('sample children have consistent stars and first picks fit the first session', () => {
  for (const sample of sampleKids()) {
    const spent = sample.owned.filter(id => sample.id !== 'minh' || id !== 'hair:spiky').filter(id => sample.id !== 'bo' || id !== 'hair:short')
      .reduce((sum, id) => sum + findItem(id).price, 0) + sample.rooms.reduce((sum, id) => sum + (findItem('space:' + id)?.price ?? 0), 0)
    assert.equal(sample.wallet, sample.total - spent, sample.name)
    assert.ok(sample.wallet >= 0)
  }
  assert.ok(firstPicks.every(item => item.price <= 40))
})

test('every item has a unique id, a drawing and a place inside its scene', () => {
  assert.equal(new Set(allItems.map(item => item.id)).size, allItems.length)
  for (const space of spaces) {
    assert.ok(backdrops[space.id].length)
    assert.equal(findItem('space:' + space.id)?.price ?? 0, space.price)
    for (const { id, at: [x, y, width] } of space.items) {
      const picture = drawing({ item: id })
      assert.notEqual(JSON.stringify(picture.shapes), placeholder, id)
      assert.ok(x - width / 2 >= -1 && x + width / 2 <= 101 && y <= 100 && y - width / picture.ratio * 800 / 580 >= 1, id)
    }
  }
  for (const item of tabs.flatMap(tab => tab.groups).flatMap(group => group.items)) {
    if (item.care) drawn(item.care)
    if (Object.hasOwn(plainLook, item.slot))
      for (const mood of ['', 'happy']) assert.ok(drawing({ kind: 'hero', look: { [item.slot]: item.value }, mood }).shapes.length > 10)
  }
  for (const pet of Object.keys(petHomes)) for (const stage of ['', 'lie']) for (const acc of ['', 'scarf', 'bow', 'party', 'crown'])
    assert.ok(drawing({ kind: 'pet', item: pet, acc, stage }).shapes.length > 10, pet)
})

test('every style has its own picture, so no option looks like another', () => {
  const picture = (slot, value) => JSON.stringify(drawing({ kind: 'hero', look: { ...plainLook, ...(slot === 'eyes' ? {} : { eyes: 'round' }), [slot]: value } }).shapes)
  for (const slot of Object.keys(plainLook)) {
    const values = allItems.filter(item => item.slot === slot).map(item => item.value)
    if (slot === 'topColor') continue
    assert.ok(values.length >= 6, slot + ' ' + values.length)
    assert.equal(new Set([...values, plainLook[slot]].map(value => picture(slot, value))).size, new Set([...values, plainLook[slot]]).size, slot)
  }
})

test('new clothes keep their own colour, and trousers are never hidden by a dress', () => {
  let child = { ...createKid({ id: 'k', name: 'Na', gender: 'girl', look: {}, stars: 500 }) }
  child = buy(child, findItem('topDye:#f2a7bd'))
  assert.equal(child.look.topDye, '#f2a7bd')
  child = buy(child, findItem('top:dress'))
  assert.equal(child.look.topDye, 'own')
  child = buy(child, findItem('bottom:jeans'))
  assert.deepEqual([child.look.top, child.look.bottom], ['tee', 'jeans'])
  child = buy(child, findItem('mark:hearts'))
  assert.equal(useItem(child, findItem('mark:hearts')).look.mark, 'none')
  child = buy(child, findItem('mouth:cat'))
  assert.equal(useItem(child, findItem('mouth:cat')).look.mouth, 'cat')
  // Bé lưu từ bản cũ thiếu các phần mới thì nhận kiểu mặc định.
  const { mouth, topDye, neck, ...older } = plainLook
  assert.deepEqual(restoreKids(JSON.stringify({ version: 1, current: 'k', kids: [{ ...child, look: older }] })).kids[0].look, plainLook)
})

test('a child saved before gender existed only sees the styles for them', () => {
  const old = sampleKids().map(({ gender, ...kid }) => ({ ...kid, owned: [...kid.owned, 'hair:spiky'] }))
  const [an, minh, bo] = restoreKids(JSON.stringify({ version: 1, current: 'an', kids: old })).kids
  assert.deepEqual([an, minh, bo].map(kid => kid.gender), ['girl', 'boy', 'boy'])
  for (const kid of [an, minh, bo]) for (const item of heroGroups(kid).flatMap(group => group.items)) assert.ok(suits(kid.gender, item), kid.name + ' ' + item.id)
  assert.equal(an.look.hair, 'bob')
  // Bé cô tự tạo từ trước thì không đoán. Khi cô chọn, kiểu không hợp được thay và trả lại sao.
  const own = { ...createKid({ id: 'kid-1', name: 'Na', look: { hair: 'spiky' }, stars: 100 }), wallet: 50, wish: 'hair:quiff' }
  const saved = restoreKids(JSON.stringify({ version: 1, current: 'kid-1', kids: [{ ...own, gender: undefined }] })).kids[0]
  assert.equal(saved.gender, '')
  const girl = setGender(saved, 'girl')
  assert.equal(girl.look.hair, 'pony')
  assert.equal(girl.wish, '')
  assert.equal(girl.wallet, 80)
  assert.ok(girl.owned.includes('hair:pony') && !girl.owned.includes('hair:spiky'))
  assert.equal(setGender(saved, 'boy').look.hair, 'spiky')
})

test('a boy and a girl only see the styles for them, and keep whatever they already own', () => {
  const styles = (gender, owned = []) => heroGroups({ gender, owned }).flatMap(group => group.items.map(item => item.id))
  const boy = styles('boy'), girl = styles('girl'), all = styles('')
  for (const id of ['hair:pony', 'top:dress', 'bottom:skirt', 'hat:bow', 'eyes:lash']) assert.ok(girl.includes(id) && !boy.includes(id), id)
  for (const id of ['hair:short', 'hair:quiff']) assert.ok(boy.includes(id) && !girl.includes(id), id)
  for (const id of ['hair:curly', 'top:hero', 'bottom:jeans', 'shoes:boots', 'eyes:round']) assert.ok(boy.includes(id) && girl.includes(id), id)
  assert.equal(new Set([...boy, ...girl]).size, all.length)
  assert.ok(styles('boy', ['bottom:skirt']).includes('bottom:skirt'))
  assert.equal(heroGroups({ gender: 'boy', owned: [] }).find(group => group.id === 'bottom').name, 'Quần')
})

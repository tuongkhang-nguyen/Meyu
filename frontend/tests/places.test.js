import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPlaces, createReporter } from '../src/kid-world/place-store.js'
import { isQuiet, placeText, readPlace } from '../src/kid-world/places.js'
import { allItems, spaces } from '../src/kid-world/catalog.js'
import { petHomes } from '../src/kid-world/pet-homes.js'

function reporter(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const state = { now: 0, online: true, sent: [] }
  const report = createReporter(frame => { if (state.online) state.sent.push(frame); return state.online }, () => state.now)
  const pass = time => { for (let i = 0; i < time; i += 20) { state.now += 20; t.mock.timers.tick(20) } }
  return { state, report, pass }
}

test('a child on the move sends only the newest place, a few times a second', t => {
  const { state, report, pass } = reporter(t)
  for (let i = 0; i < 100; i++) { report.move({ t: 'home', x: i }); pass(20) }
  pass(400)
  assert.ok(state.sent.length <= 15, String(state.sent.length))
  assert.equal(state.sent.at(-1).x, 99)
})

test('touching without moving is told rarely, but never delays a new place', t => {
  const { state, report, pass } = reporter(t)
  report.move({ t: 'home' })
  pass(200)
  for (let i = 0; i < 100; i++) { report.touch(); pass(20) }
  assert.equal(state.sent.length, 1)
  report.move({ t: 'garden', c: '' })
  pass(40)
  assert.deepEqual(state.sent.at(-1), { t: 'garden', v: undefined, q: true })
  pass(5000)
  assert.equal(state.sent.length, 2)
})

test('after a dropped connection the latest place is sent again, and leaving is told at once', t => {
  const { state, report, pass } = reporter(t)
  state.online = false
  report.move({ t: 'home' })
  pass(1000)
  report.saved('r2')
  state.online = true
  pass(1000)
  assert.deepEqual(state.sent, [{ t: 'home', v: 'r2' }])
  report.leave()
  pass(3000)
  assert.deepEqual(state.sent.slice(1), [{ o: true }])
})

test('the teacher keeps one place per child and notices when a child stops touching', () => {
  let now = 1000, told = 0
  const places = createPlaces(() => now)
  places.subscribe(() => told++)
  places.set({ p: 'an', a: 0, f: { t: 'home', s: 'kitchen' } })
  places.set({ p: 'bo', a: 19000, f: { t: 'hero' } })
  now += 2000
  const { an, bo } = places.get()
  assert.deepEqual([isQuiet(an, now), isQuiet(bo, now)], [false, true])
  assert.equal(isQuiet({ o: true, touchedAt: 0 }, 1e6), false)
  places.clear()
  places.clear()
  assert.equal(told, 3)
})

test('places are described in words, and unknown names never break the picture', () => {
  assert.equal(placeText({ t: 'home', s: 'kitchen' }), 'đang ở phòng bếp')
  assert.equal(placeText({ t: 'home', s: 'bedroom', c: 'teddy' }), 'đang xem teddy bear')
  assert.equal(placeText({ t: 'pet', d: 'cat' }), 'đang ở với bạn mèo')
  assert.equal(placeText({ o: true }), 'đang ở phòng chờ')
  assert.equal(placeText(undefined), 'đang mở phòng')
  assert.equal(readPlace({ t: 'nowhere' }), null)
  const odd = readPlace({ t: 'home', s: 'moon', d: 'whale', c: 'gold', h: 'gold', l: ['gold', 'lamp'] })
  assert.deepEqual([odd.space, odd.den, odd.selId, odd.carry, odd.lit], ['bedroom', 'cat', '', '', ['lamp']])
})

test('every name fits what the server accepts', () => {
  const names = [...allItems.map(item => item.id), ...spaces.map(space => space.id), ...Object.values(petHomes).flatMap(home => home.acts.map(act => act.id))]
  for (const name of names) assert.match(name, /^[\w:#.-]{0,40}$/)
})

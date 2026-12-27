import assert from 'node:assert/strict'
import test from 'node:test'
import { isKidAvatar, kidLook, kidPicture, pupilAvatar } from '../src/kid-avatar.js'
import { buy, createKid, undo } from '../src/kid-world/kid-state.js'
import { findItem } from '../src/kid-world/catalog.js'
import { catchUp, isPupil, mergeStates, sameState, stateOf, toKid } from '../src/kid-world/pupils.js'

const pupil = (over = {}) => ({ id: 'a', name: 'An', note: '', gender: 'girl', revision: 'r1', earned: 50, games: 2,
  state: stateOf(createKid({ id: 'a', name: 'An', look: { hair: 'bob', topColor: '#5b8ed6' } })), ...over })

test('the avatar text keeps the whole look and has no spaces', () => {
  const { look } = pupil().state, avatar = pupilAvatar(look)
  assert.ok(isKidAvatar(avatar))
  assert.doesNotMatch(avatar, /[\s#]/)
  assert.deepEqual(kidLook(avatar), look)
  // Một hình duy nhất để xe đua không phải vẽ lại từng nét của bé.
  const picture = kidPicture(avatar)
  assert.match(picture, /^data:image\/svg\+xml,/)
  assert.ok(decodeURIComponent(picture).split('<path ').length > 20)
  assert.doesNotMatch(decodeURIComponent(picture), /undefined|null|NaN/)
  assert.equal(kidPicture(avatar), picture)
})

test('a damaged avatar still draws a child', () => {
  assert.equal(kidLook('kid:skin=~zzz;hair=bob;evil=1;;=').hair, 'bob')
  assert.match(kidLook('kid:skin=~zzz;').skin, /^#/)
  assert.match(decodeURIComponent(kidPicture('kid:')), /<path /)
  assert.ok(!isKidAvatar('rabbit') && !isKidAvatar(undefined))
})

test('only shopping spends stars and undo returns them', () => {
  const data = pupil(), kid = toKid(data)
  assert.ok(isPupil(data))
  assert.equal(kid.wallet, 50)
  assert.equal(stateOf(kid).spent, 0)
  const rug = findItem('rug'), bought = buy(kid, rug, 'bedroom')
  assert.equal(stateOf(bought).spent, rug.price)
  assert.ok(stateOf(bought).owned.includes('rug'))
  assert.equal(stateOf(undo(bought)).spent, 0)
})

test('stars earned in class while shopping are added once', () => {
  const bought = buy(toKid(pupil()), findItem('rug'), 'bedroom')
  const later = catchUp(bought, pupil({ earned: 62, games: 3 }))
  assert.equal(later.total, 62)
  assert.equal(stateOf(later).spent, stateOf(bought).spent)
  assert.deepEqual(catchUp(later, pupil({ earned: 62, games: 3 })), later)
})

test('saved states compare by content, not key order', () => {
  const state = pupil().state
  assert.ok(sameState(state, { spent: 0, ...state, look: Object.fromEntries(Object.entries(state.look).reverse()) }))
  assert.ok(!sameState(state, { ...state, spent: 1 }))
})

test('khi cô và bé cùng đổi đồ thì giữ cả hai, và món trùng chỉ tính sao một lần', () => {
  const data = pupil({ earned: 100 }), base = data.state, kid = toKid(data)
  const mine = stateOf(buy(buy(kid, findItem('rug'), 'bedroom'), findItem('teddy'), 'bedroom'))
  const theirs = stateOf({ ...buy(kid, findItem('rug'), 'bedroom'), walls: { bedroom: 'mint' } })
  const both = mergeStates(base, mine, { earned: 100, state: theirs })
  assert.deepEqual([...both.owned].sort(), [...base.owned, 'rug', 'teddy'].sort())
  assert.equal(both.spent, findItem('rug').price + findItem('teddy').price)
  assert.equal(both.walls.bedroom, 'mint')
  // Bé hoàn tác một món đã lưu: sao trở về, đồ cô vừa thêm vẫn còn.
  const saved = mine, undone = { ...base }
  const after = mergeStates(saved, undone, { earned: 100, state: { ...saved, owned: [...saved.owned, 'plant'], spent: saved.spent + findItem('plant').price } })
  assert.ok(after.owned.includes('plant') && !after.owned.includes('rug'))
  assert.equal(after.spent, findItem('plant').price)
  // Không đủ sao cho cả hai thì lấy bản của máy chủ.
  assert.equal(mergeStates(base, mine, { earned: 30, state: theirs }), null)
})

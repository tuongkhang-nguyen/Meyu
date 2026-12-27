import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import test from 'node:test'
import { allItems, spaces } from '../src/kid-world/catalog.js'

// Máy chủ tự tính lại sao theo bảng này. Đổi giá trong catalog.js thì chạy: UPDATE_KID_PRICES=1 node --test tests/kid-prices.test.js
const file = new URL('../../backend/src/main/resources/kid-prices.json', import.meta.url)
const goods = allItems.filter(item => !item.opens && !item.care && !item.act)
const prices = {
  items: Object.fromEntries(goods.map(item => [item.id, item.price])),
  rooms: Object.fromEntries(spaces.map(space => [space.id, space.price])),
  places: Object.fromEntries(goods.filter(item => item.space).map(item => [item.id, item.space])),
}

test('máy chủ và cửa hàng dùng chung một bảng giá', () => {
  if (process.env.UPDATE_KID_PRICES) writeFileSync(file, JSON.stringify(prices, null, 1) + '\n')
  assert.ok(goods.every(item => Number.isInteger(item.price)))
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), prices)
})

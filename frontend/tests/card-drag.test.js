import test from 'node:test'
import assert from 'node:assert/strict'
import { dropIndex } from '../src/card-drag.js'
import { createDraftHistory, draftHistoryReducer as reduce } from '../src/draft-undo.js'

const rows = heights => heights.map((height, index) => ({ height, top: heights.slice(0, index).reduce((sum, value) => sum + value, 0) }))

test('a dragged card lands after passing the middle of its neighbours', () => {
  const boxes = rows([60, 60, 60, 60])
  assert.equal(dropIndex(boxes, 1, 0), 1)
  assert.equal(dropIndex(boxes, 1, 29), 1)
  assert.equal(dropIndex(boxes, 1, 31), 2)
  assert.equal(dropIndex(boxes, 0, 999), 3)
  assert.equal(dropIndex(boxes, 3, -29), 3)
  assert.equal(dropIndex(boxes, 3, -95), 1)
  assert.equal(dropIndex(boxes, 3, -999), 0)
  assert.equal(dropIndex(rows([60, 200, 60]), 0, 90), 0)
  assert.equal(dropIndex(rows([60, 200, 60]), 0, 101), 1)
})

test('dropping across several cards is one undo step', () => {
  const cards = [0, 1, 2, 3].map(key => ({ key, word: 'w' + key, meaning: '', readPrompt: '', picture: null }))
  const keys = state => state.cards.map(card => card.key)
  let state = reduce(createDraftHistory(cards), { type: 'record', action: { type: 'shift', key: 0, offset: 3 }, label: 'di chuyển thẻ' })
  assert.deepEqual(keys(state), [1, 2, 3, 0])
  state = reduce(state, { type: 'undo' })
  assert.deepEqual(keys(state), [0, 1, 2, 3])
  assert.deepEqual(keys(reduce(state, { type: 'redo' })), [1, 2, 3, 0])
})

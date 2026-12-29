import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { roomGuide } from '../src/demo-guide.js'

const view = (room, more = {}) => ({ room: { mode: 'PICTURE_WORD', state: 'ROUND_OPEN', playerCount: 1, submittedCount: 0, ...room }, players: [{}], round: {}, ...more })

test('the room guide follows what the visitor should do next', () => {
  assert.match(roomGuide(view({ state: 'LOBBY' }, { players: [] }))[1], /cửa sổ ẩn danh/)
  assert.match(roomGuide(view({ state: 'LOBBY' }))[1], /Bắt đầu/)
  assert.match(roomGuide(view({}, { intro: {} }))[1], /Bỏ qua giới thiệu/)
  assert.match(roomGuide(view({}))[0], /Đến lượt học sinh/)
  assert.match(roomGuide(view({ submittedCount: 1 }))[1], /Hiện đáp án/)
  assert.match(roomGuide(view({ state: 'ROUND_REVEALED', mode: 'LUCKY_WHEEL' }))[0], /Đáp án đã hiện/)
  assert.match(roomGuide(view({ state: 'FINISHED' }))[1], /đổi trò/)
  assert.match(roomGuide(view({ state: 'LOBBY', spaceOpen: true }))[1], /Đóng không gian của bé/)
})

test('every button named in the guide still exists in the room', () => {
  const root = new URL('../src/', import.meta.url)
  const source = readdirSync(root, { recursive: true }).filter(file => /\.jsx$/.test(file) && !/demo/.test(file))
    .map(file => readFileSync(new URL(file.replaceAll('\\', '/'), root), 'utf8')).join('\n')
  for (const label of ['Bắt đầu', 'Sao chép link mời', 'Bỏ qua giới thiệu', 'Hiện đáp án', 'Công bố đáp án', 'Hiện gợi ý', 'Con trỏ của cô',
    'Điều khiển trò chơi', 'Đóng không gian của bé']) {
    assert.ok(source.includes(label), label)
    assert.ok(readFileSync(new URL('demo-guide.js', root), 'utf8').includes(label), label)
  }
})

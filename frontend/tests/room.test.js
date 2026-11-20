import test from 'node:test'
import assert from 'node:assert/strict'
import { acceptSnapshot, attemptKey, isPlayerName, messageFor, roomReportText, roomRoute, screenRoute } from '../src/room.js'

test('room errors tell the teacher what to try next', () => {
  assert.match(messageFor('ORIGIN_DENIED'), /mở lại link trên địa chỉ web của lớp/)
  assert.match(messageFor('STORAGE_ERROR'), /thử mở hoặc lưu bài lại/)
  assert.match(messageFor('NETWORK'), /Kiểm tra mạng/)
  assert.match(messageFor('UNRECOGNIZED'), /Tải lại trang/)
})

test('a player name contains a visible name that fits on one line', () => {
  for (const name of ['', ' \u00a0 ', '\u200b', 'An\nBảo', 'a'.repeat(33)]) assert.equal(isPlayerName(name), false)
  assert.equal(isPlayerName('  Tú Anh  '), true)
})

const snap = (revision, state, code = 'ABCD2345') => ({ room: { code, revision, state } })

test('out-of-order REST responses cannot replace newer WebSocket snapshots', () => {
  const current = snap(12, 'ROUND_REVEALED')
  assert.equal(acceptSnapshot(current, snap(11, 'ROUND_OPEN')), current)
  assert.equal(acceptSnapshot(current, snap(12, 'ROUND_REVEALED')), current)
  assert.equal(acceptSnapshot(current, snap(99, 'CLOSED', 'ZZZZ2345')), current)
  const ended = snap(13, 'CLOSED')
  assert.equal(acceptSnapshot(current, ended), ended)
})

test('room routes normalize invite codes and reject unrelated paths', () => {
  assert.deepEqual(roomRoute('/join/abcd2345'), { page: 'join', code: 'ABCD2345' })
  assert.deepEqual(roomRoute('/teacher/ABCD2345/'), { page: 'teacher', code: 'ABCD2345' })
  assert.equal(roomRoute('/join/00000000'), null)
  assert.equal(roomRoute('/join/ABCD2345/another-path'), null)
})

test('screen previews have a separate route for the teacher and an individual pupil', () => {
  const playerId = '2ba217b8-a9eb-4a33-aa02-5307846e2292'
  assert.deepEqual(screenRoute('/teacher/abcd2345/screen/' + playerId), { code: 'ABCD2345', playerId })
  assert.equal(screenRoute('/join/abcd2345/screen/' + playerId), null)
  assert.equal(screenRoute('/teacher/abcd2345/screen/other'), null)
})

test('in-flight choices are scoped to their attempt', () => {
  assert.equal(attemptKey(null), 'lobby')
  assert.notEqual(attemptKey({ attemptId: 'first' }), attemptKey({ attemptId: 'second' }))
})
test('the plain-text report includes first answers and meanings of difficult words', () => {
  const red = { word: 'red', meaning: 'Màu đỏ' }
  const report = {
    totalWords: 3, totalRounds: 4,
    players: [
      { name: 'An', firstCorrect: 2, participatedRounds: 4, mistakes: [red] },
      { avatar: 'duck', firstCorrect: 3, participatedRounds: 3, mistakes: [] },
    ],
    hardWords: [{ term: red, mistakenPlayers: 1 }],
  }
  const text = roomReportText({ report, lessonName: 'Colors', nameFor: player => player.name || 'Bạn Vịt' })
  assert.equal(text, 'Tổng kết · Colors\nAn · 2/3 từ đúng ngay lần đầu · 4/4 câu đã tham gia · Từ nhầm: red (Màu đỏ)\n' +
    'Bạn Vịt · 3/3 từ đúng ngay lần đầu · 3/4 câu đã tham gia\nTừ khó của cả lớp: red (Màu đỏ)')
})

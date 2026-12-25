import test from 'node:test'
import assert from 'node:assert/strict'
import { acceptSnapshot, attemptKey, completeSentence, isPlayerName, messageFor, roomReportText, roomRoute, teachingBoardView } from '../src/room.js'

test('room errors tell the teacher what to try next', () => {
  assert.match(messageFor('ORIGIN_DENIED'), /mở lại link trên địa chỉ web của lớp/)
  assert.match(messageFor('STORAGE_ERROR'), /thử mở hoặc lưu bài lại/)
  assert.match(messageFor('NETWORK'), /kiểm tra Internet/)
  assert.match(messageFor('UNRECOGNIZED'), /kiểm tra lại trạng thái/)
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

test('the teaching board takes the attempt, order, selection and result from the same snapshot', () => {
  const live = {
    room: { ...snap(14, 'ROUND_REVEALED').room, mode: 'PICTURE_WORD' },
    round: { attemptId: 'new', options: ['b', 'a', 'c'] },
    players: [{ avatar: 'rabbit', selection: 'a', correct: false }],
    answer: 'b', revealedCard: { word: 'book', meaning: 'sách' },
  }
  const stale = { ...live, ...snap(13, 'ROUND_OPEN'), round: { attemptId: 'old', options: ['a', 'b'] } }
  const board = teachingBoardView(acceptSnapshot(live, stale))
  assert.equal(board.round, live.round)
  assert.equal(board.selection, 'a')
  assert.equal(board.correct, false)
  assert.equal(board.answerMeaning, 'sách')
})

test('room routes normalize invite codes and reject unrelated paths', () => {
  assert.deepEqual(roomRoute('/join/abcd2345'), { page: 'join', code: 'ABCD2345' })
  assert.deepEqual(roomRoute('/teacher/ABCD2345/'), { page: 'teacher', code: 'ABCD2345' })
  assert.equal(roomRoute('/join/00000000'), null)
  assert.equal(roomRoute('/join/ABCD2345/another-path'), null)
})

test('the retired student monitor URL does not resolve as a room', () => {
  assert.equal(roomRoute('/teacher/abcd2345/screen/2ba217b8-a9eb-4a33-aa02-5307846e2292'), null)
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

test('a one-to-one report names the words to review without class wording', () => {
  const report = { totalWords: 1, totalRounds: 1,
    players: [{ name: 'An', firstCorrect: 0, participatedRounds: 1, mistakes: [{ word: 'red' }] }],
    hardWords: [{ term: { word: 'red' }, mistakenPlayers: 1 }] }
  const text = roomReportText({ report, lessonName: 'Colors', nameFor: player => player.name, solo: true })
  assert.match(text, /\nTừ cần ôn: red$/)
  assert.doesNotMatch(text, /cả lớp/)
})

test('a revealed example sentence is completed only when it has one blank', () => {
  assert.equal(completeSentence('A ___ can swim.', 'duck'), 'A duck can swim.')
  assert.equal(completeSentence('It costs ____.', '$&5'), 'It costs $&5.')
  assert.equal(completeSentence('A ___ and a ___.', 'duck'), 'A ___ and a ___.')
  assert.equal(completeSentence('A ___ can swim.', undefined), 'A ___ can swim.')
  assert.equal(completeSentence(null, 'duck'), null)
})

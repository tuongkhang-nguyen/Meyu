import test from 'node:test'
import assert from 'node:assert/strict'
import { acceptSnapshot, attemptKey, roomRoute } from '../src/room.js'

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

test('in-flight choices are scoped to their attempt', () => {
  assert.equal(attemptKey(null), 'lobby')
  assert.notEqual(attemptKey({ attemptId: 'first' }), attemptKey({ attemptId: 'second' }))
})

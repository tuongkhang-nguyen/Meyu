import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actionErrorMessage, fetchJson, generationOf, isCancelledRequest, isRecoverableReadError, isRejectedOperation, isUnconfirmedMutation, requestJson, RequestError, storageGenerationHeader } from '../src/room.js'

const json = (data, init) => Response.json(data, init)

test('classifies HTML gateways and preserves mutation uncertainty and HTTP status', async t => {
  t.mock.method(globalThis, 'fetch', async path => new Response('<html>private infrastructure message</html>', { status: Number(path) }))
  for (const [status, code] of [[502, 'GATEWAY_ERROR'], [503, 'SERVICE_UNAVAILABLE'], [504, 'GATEWAY_ERROR']]) {
    await assert.rejects(fetchJson(String(status), {}), error => error instanceof RequestError && error.status === status &&
      error.code === code && isUnconfirmedMutation(error) && !actionErrorMessage(error).includes('infrastructure'))
    await assert.rejects(fetchJson(String(status)), error => isRecoverableReadError(error) && !isUnconfirmedMutation(error))
  }
})

test('rejects malformed JSON and unexpected 2xx shapes before confirming a write', async t => {
  t.mock.method(globalThis, 'fetch', async path => path === '/invalid' ? new Response('broken') : json({ revision: 1 }))
  for (const path of ['/invalid', '/unexpected']) {
    await assert.rejects(fetchJson(path, {}, undefined, undefined, { expected: data => typeof data?.id === 'string' }),
      error => error.code === 'BAD_RESPONSE' && error.status === 200 && isUnconfirmedMutation(error))
  }
})

test('distinguishes cancellation, timeout, an offline preflight, and a lost network response', async t => {
  const mocked = t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  }))
  const controller = new AbortController()
  const pending = fetchJson('/save', {}, controller.signal)
  controller.abort()
  await assert.rejects(pending, error => isCancelledRequest(error) && isUnconfirmedMutation(error) && actionErrorMessage(error) === '')
  await assert.rejects(requestJson('/save', { method: 'POST' }, { timeout: 5 }),
    error => error.kind === 'timeout' && isUnconfirmedMutation(error))
  const online = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } })
  try {
    await assert.rejects(fetchJson('/save', {}), error => error.kind === 'offline' && error.outcome === 'not-sent')
    assert.equal(mocked.mock.callCount(), 2)
  } finally {
    if (online) Object.defineProperty(globalThis, 'navigator', online)
    else delete globalThis.navigator
  }
  mocked.mock.mockImplementation(async () => { throw new TypeError('Failed to fetch') })
  await assert.rejects(fetchJson('/save', {}), error => error.kind === 'network' && isUnconfirmedMutation(error))
})

test('preserves conflict issues, storage generation, and known backup rollback', async t => {
  const issues = [{ sheet: 'Vocabulary', row: 2, column: 'word', message: 'Thiếu từ.' }]
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    if (path === '/list') return json([], { headers: { [storageGenerationHeader]: 'current-generation' } })
    if (path === '/rollback') return json({ code: 'BACKUP_ROLLED_BACK' }, { status: 500 })
    assert.equal(options.headers[storageGenerationHeader], 'current-generation')
    return json({ code: path === '/conflict' ? 'STORAGE_GENERATION_CONFLICT' : 'CURRICULUM_INVALID', issues },
      { status: path === '/conflict' ? 409 : 400 })
  })
  const list = await fetchJson('/list')
  const generation = generationOf(list)
  assert.equal(generation, 'current-generation')
  await assert.rejects(fetchJson('/save', {}, undefined, generation), error =>
    error.kind === 'validation' && isRejectedOperation(error) && assert.deepEqual(error.issues, issues) === undefined)
  await assert.rejects(fetchJson('/conflict', {}, undefined, generation), error =>
    error.code === 'STORAGE_GENERATION_CONFLICT' && isRejectedOperation(error))
  await assert.rejects(fetchJson('/rollback', {}), error => error.code === 'BACKUP_ROLLED_BACK' && isRejectedOperation(error))
})

test('read-like previews and authentication/rate-limit responses do not invite mutation replay', async t => {
  t.mock.method(globalThis, 'fetch', async path => new Response(null, { status: Number(path) }))
  await assert.rejects(fetchJson('503', {}, undefined, undefined, { readOnly: true }),
    error => isRecoverableReadError(error) && !isUnconfirmedMutation(error))
  for (const [status, kind] of [[401, 'authentication'], [403, 'permission'], [429, 'rate-limit']]) {
    await assert.rejects(fetchJson(String(status), {}), error => error.kind === kind && isRejectedOperation(error))
  }
})

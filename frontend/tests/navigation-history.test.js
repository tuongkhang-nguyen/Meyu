import test from 'node:test'
import assert from 'node:assert/strict'

// Simulated browser history; real DOM integration is covered by the E2E spec.
// Deliberately keep popstate asynchronous like a browser traversal.
test('navigation preserves the origin, rejects a dirty traversal once and restores entry scroll', async () => {
  const origin = 'https://meyu.test'
  let address = new URL('/lessons?q=hello', origin)
  let index = 0
  let confirmations = 0
  let allow = false
  const stack = [{ address, state: null }]
  const window = new EventTarget()
  window.scrollY = 0
  window.innerHeight = 640
  window.scrollTo = (_, y) => { window.scrollY = y }
  window.confirm = () => { confirmations++; return allow }
  const document = new EventTarget()
  document.documentElement = { scrollHeight: 3000 }
  document.querySelectorAll = () => []
  const history = {
    get state() { return stack[index].state },
    replaceState(state, _, url = address.href) {
      address = new URL(url, origin); stack[index] = { address, state }
    },
    pushState(state, _, url) {
      address = new URL(url, origin); stack.splice(index + 1); stack.push({ address, state }); index++
    },
    go(delta) {
      setImmediate(() => {
        index += delta; address = stack[index].address
        const event = new Event('popstate'); Object.defineProperty(event, 'state', { value: stack[index].state }); window.dispatchEvent(event)
      })
    },
  }
  const location = { get pathname() { return address.pathname }, get search() { return address.search }, origin }
  Object.assign(globalThis, { window, document, history, location, requestAnimationFrame: callback => setImmediate(callback) })
  const nav = await import('../src/navigation.js')
  const flush = () => new Promise(resolve => setTimeout(resolve, 20))
  const lesson = '/lessons/ab123456-0000-4000-8000-000000000017'
  window.scrollY = 720
  assert.equal(nav.go(lesson), true)
  await flush()
  assert.equal(window.scrollY, 0)
  assert.equal(nav.lessonLibraryPath(), '/lessons?q=hello')
  const release = nav.registerNavigationGuard()
  let changes = 0
  window.addEventListener('quest:navigate', () => changes++)
  history.go(-1)
  await flush()
  assert.equal(address.pathname, lesson)
  assert.equal(confirmations, 1)
  assert.equal(changes, 0)
  assert.equal(nav.go('/website-settings'), false)
  assert.equal(confirmations, 2)
  allow = true
  history.go(-1)
  await flush()
  assert.equal(address.pathname + address.search, '/lessons?q=hello')
  assert.equal(window.scrollY, 720)
  assert.equal(changes, 1)
  release()
  release() // cleanup is idempotent
  history.go(1)
  await flush()
  assert.equal(address.pathname, lesson)
  assert.equal(nav.go(nav.lessonLibraryPath(), { restore: true }), true)
  await flush()
  assert.equal(window.scrollY, 720)
  assert.equal(confirmations, 3)
})

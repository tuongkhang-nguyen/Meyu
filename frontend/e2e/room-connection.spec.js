import { expect, test } from '@playwright/test'
import { endGame, nameChild, openTeacherMenu } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

const checking = 'Đang kiểm tra kết nối…'
const fallback = 'Phòng vẫn hoạt động · Đang cập nhật định kỳ'
const button = (page, name) => page.getByRole('button', { name, exact: true })

test('a missing room offers each role a next step without opening a socket', async ({ page, baseURL }) => {
  const sockets = []
  page.on('websocket', socket => sockets.push(socket.url()))
  await page.goto('/teacher/ZZZZ2345')
  await expect(page.getByRole('heading', { name: 'Phòng không còn hoạt động' })).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.getByRole('link', { name: 'Mở buổi học mới' })).toBeVisible()
  await page.getByRole('link', { name: 'Về trang chủ' }).click()
  await expect(page).toHaveURL(baseURL + '/')
  await page.goto('/join/ZZZZ2345')
  const missing = page.getByRole('heading', { name: 'Chưa tìm thấy phòng học' })
  await expect(missing).toBeVisible()
  await expect(page.getByRole('link', { name: 'Về trang chủ' })).toHaveCount(0)
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Thử lại' }).click()])
  await expect(missing).toBeVisible()
  await page.goto('/khong-co')
  await expect(page.getByRole('heading', { name: 'Không tìm thấy trang' })).toBeVisible()
  expect(sockets.filter(url => url.includes('/ws/rooms/'))).toHaveLength(0)
})

test('the teacher can go back to the room from its own invite link', async ({ page, baseURL }) => {
  const created = await page.request.post('/api/rooms', { headers: apiHeaders(baseURL), data: { teacherName: 'Mai' } })
  const { room } = await created.json()
  await page.goto('/join/' + room.code)
  await expect(page.getByRole('heading', { name: 'Cô đang mở link dành cho bé' })).toBeVisible()
  await page.getByRole('link', { name: 'Quay lại phòng của cô' }).click()
  await expect(page.locator('.teacher-page')).toBeVisible()
})

test('a child who arrives after a game gets in when the teacher returns to the lobby', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage(), late = await browser.newPage()
  try {
    const created = await teacher.request.post('/api/rooms', { headers: apiHeaders(baseURL), data: { teacherName: 'Mai' } })
    const { room } = await created.json()
    await child.request.post(baseURL + '/api/rooms/' + room.code + '/join', { headers: apiHeaders(baseURL), data: { avatar: 'rabbit', name: 'An' } })
    await teacher.goto('/teacher/' + room.code)
    await button(teacher, 'Bắt đầu').click()
    await endGame(teacher)
    await late.goto(baseURL + '/join/' + room.code)
    await expect(late.getByRole('heading', { name: 'Con chờ cô một chút nhé!' })).toBeVisible()
    await button(teacher, 'Về phòng chờ').click()
    await expect(late.getByRole('heading', { name: 'Chào con!' })).toBeVisible()
  } finally {
    await Promise.all([child.close(), late.close()])
  }
})

async function classroom(browser, baseURL, intercept, play) {
  const teacher = await browser.newPage()
  const child = await browser.newPage()
  try {
    const created = await teacher.request.post(baseURL + '/api/rooms', {
      headers: apiHeaders(baseURL), data: { teacherName: 'Mai' },
    })
    expect(created.status()).toBe(201)
    const { room } = await created.json()
    const api = baseURL + '/api/rooms/' + room.code
    await intercept(child, api, teacher)
    await teacher.goto(baseURL + '/teacher/' + room.code)
    await child.goto(baseURL + '/join/' + room.code)
    await nameChild(child, 'An')
    await button(child, 'Chọn Thỏ').click()
    await button(teacher, 'Bắt đầu').click()
    await expect(button(child, 'Vịt')).toBeEnabled()
    await play(teacher, child, api)
  } finally {
    await child.close()
    await teacher.close()
  }
}

function holdFrames(page, shouldHold, lag = () => 0) {
  return page.routeWebSocket('**/ws/rooms/**', route => {
    const server = route.connectToServer()
    server.onMessage(async message => {
      if (shouldHold()) return
      const milliseconds = lag()
      if (milliseconds) await new Promise(resolve => setTimeout(resolve, milliseconds))
      if (!shouldHold()) route.send(message)
    })
  })
}

test('switching between two windows keeps a healthy room socket', async ({ browser, baseURL }) => {
  let sockets = 0
  let snapshots = 0
  await classroom(browser, baseURL, (child, api) => {
    child.on('websocket', () => sockets++)
    child.on('request', request => {
      if (request.method() === 'GET' && request.url() === api) snapshots++
    })
  }, async (teacher, child, api) => {
    const initial = { sockets, snapshots }
    for (let switchCount = 0; switchCount < 3; switchCount++) {
      await teacher.bringToFront()
      await child.bringToFront()
      await child.evaluate(() => {
        window.dispatchEvent(new Event('focus'))
        document.dispatchEvent(new Event('visibilitychange'))
      })
    }
    await openTeacherMenu(teacher, 'Thêm')
    await button(teacher, 'Bỏ qua câu').click()
    await expect(child.getByText('Câu 2/3', { exact: true })).toBeVisible()
    expect({ sockets, snapshots }).toEqual(initial)
  })
})

test('returning to a stale hidden tab probes the open socket once', async ({ browser, baseURL }) => {
  let hold = false
  let sockets = 0
  let snapshots = 0
  let syncs = 0
  await classroom(browser, baseURL, async (child, api) => {
    child.on('websocket', () => sockets++)
    child.on('request', request => {
      if (request.method() === 'GET' && request.url() === api) snapshots++
    })
    await child.routeWebSocket('**/ws/rooms/**', route => {
      const server = route.connectToServer()
      route.onMessage(message => {
        if (message === 'sync') syncs++
        server.send(message)
      })
      server.onMessage(message => { if (!hold) route.send(message) })
    })
  }, async (teacher, child) => {
    hold = true
    await child.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    const initial = { sockets, snapshots }
    await openTeacherMenu(teacher, 'Thêm')
    await button(teacher, 'Bỏ qua câu').click()
    await expect(child.getByText('Câu 1/3', { exact: true })).toBeVisible()
    const before = syncs
    hold = false
    await child.evaluate(() => {
      // Simulate the elapsed time of a throttled renderer without sleeping through the real watchdog.
      const realNow = Date.now
      Date.now = () => realNow() + 25_000
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
      Date.now = realNow
    })
    await expect(child.getByText('Câu 2/3', { exact: true })).toBeVisible()
    expect(syncs - before).toBe(1)
    expect({ sockets, snapshots }).toEqual(initial)
  })
})

test('both rooms resume over REST when frames stop and return to the socket', async ({ browser, baseURL }) => {
  let silent = false
  const pending = new Set()
  let concurrent = 0
  let choices = 0
  await classroom(browser, baseURL, async (child, api, teacher) => {
    for (const page of [child, teacher]) {
      await page.addInitScript(() => Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' }))
    }
    child.on('request', request => {
      if (request.url() === api + '/choices') choices++
      if (request.url() !== api || request.method() !== 'GET') return
      pending.add(request)
      concurrent = Math.max(concurrent, pending.size)
    })
    child.on('requestfinished', request => pending.delete(request))
    child.on('requestfailed', request => pending.delete(request))
    await holdFrames(child, () => silent)
    await holdFrames(teacher, () => silent)
  }, async (teacher, child, api) => {
    silent = true
    const reveal = button(teacher, 'Hiện đáp án')
    await expect(child.locator('.connection[data-connection="checking"]')).toHaveText('MeYu đang kết nối lại với cô giáo.', { timeout: 12_000 })
    await expect(teacher.locator('.teacher-connection')).toHaveText(checking)
    await expect(button(child, 'Vịt')).toBeDisabled()
    await expect(reveal).toBeDisabled()
    await expect(child.locator('.connection[data-connection="fallback"]')).toHaveText('MeYu đang cập nhật phòng của con.', { timeout: 16_000 })
    await expect(teacher.locator('.teacher-connection')).toHaveText(fallback)
    const pause = button(teacher, 'Cô đang nói')
    const heartbeat = teacher.waitForResponse(response => response.url() === api + '/heartbeat' && response.ok())
    await pause.click()
    await expect(pause).toHaveAttribute('aria-pressed', 'true')
    await heartbeat
    expect((await child.request.post(api + '/heartbeat', { headers: apiHeaders(baseURL), data: {} })).status()).toBe(403)
    await pause.click()
    await button(child, 'Vịt').click()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('Bé đã chọn')
    await expect(reveal).toBeEnabled({ timeout: 10_000 })
    silent = false
    await expect(child.locator('.connection[data-connection="fallback"]')).toHaveCount(0, { timeout: 12_000 })
    await expect(teacher.locator('.teacher-connection')).toHaveCount(0, { timeout: 12_000 })
    expect(concurrent).toBe(1)
    expect(choices).toBe(1)
  })
})

test('an attempt rejected on a silent socket fetches the current round over REST', async ({ browser, baseURL }) => {
  let silent = false
  await classroom(browser, baseURL, child => holdFrames(child, () => silent), async (teacher, child, api) => {
    silent = true
    await openTeacherMenu(teacher, 'Thêm')
    await button(teacher, 'Bỏ qua câu').click()
    await expect(teacher.getByText('Câu 2/3', { exact: true })).toBeVisible()
    const refresh = child.waitForResponse(response => response.url() === api && response.request().method() === 'GET')
    await button(child, 'Vịt').click()
    const updated = await (await refresh).json()
    expect(updated.round.number).toBe(2)
    expect(updated.selection).toBeUndefined()
    await expect(child.getByText('Câu 2/3', { exact: true })).toBeVisible()
    await expect(child.getByText('Cô vừa sang lượt mới. Mình tiếp tục ở màn hiện tại nhé!', { exact: true })).toBeVisible()
    await expect(child.locator('.connection[data-connection="checking"]')).toHaveText('MeYu đang kết nối lại với cô giáo.')
    silent = false
  })
})

test('a child recovers the same round after a complete outage', async ({ browser, baseURL }) => {
  await classroom(browser, baseURL, async () => {}, async (teacher, child) => {
    await button(teacher, 'Thưởng sao cho An').click()
    await expect(child.getByText('1 sao buổi học', { exact: true })).toBeVisible()
    await child.context().setOffline(true)
    await expect(child.locator('.connection[data-connection="offline"]')).toHaveText('MeYu đang kết nối lại với cô giáo.')
    await expect(button(child, 'Vịt')).toBeDisabled()
    await expect(child.getByText('1 sao buổi học', { exact: true })).toBeVisible()
    await child.context().setOffline(false)
    await expect(button(child, 'Vịt')).toBeEnabled()
    await button(child, 'Vịt').click()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('Bé đã chọn')
  })
})

test('teacher keeps the last roster and invitation while offline', async ({ browser, baseURL }) => {
  await classroom(browser, baseURL, async () => {}, async (teacher, child, api) => {
    let commands = 0
    teacher.on('request', request => { if (request.url() === api + '/commands' && request.method() === 'POST') commands++ })
    await teacher.context().setOffline(true)
    await expect(teacher.getByText('Danh sách đang chờ đồng bộ.')).toBeVisible()
    await expect(teacher.locator('.roster-count')).toHaveCount(0)
    await expect(teacher.locator('.roster').getByText('An', { exact: true })).toBeVisible()
    await expect(button(teacher, 'Sao chép link')).toBeEnabled()
    await expect(button(teacher, 'Hiện đáp án')).toBeDisabled()
    await expect(button(child, 'Vịt')).toBeEnabled()
    expect(commands).toBe(0)
    await teacher.context().setOffline(false)
    await expect(teacher.getByText('Danh sách đang chờ đồng bộ.')).toHaveCount(0)
    await expect(teacher.locator('.roster-count')).toContainText('1/')
  })
})

test('a lost confirmation reconciles the accepted choice without sending it again', async ({ browser, baseURL }) => {
  let silent = false
  await classroom(browser, baseURL, child => holdFrames(child, () => silent), async (teacher, child, api) => {
    let submissions = 0
    await child.route(api + '/choices', async route => {
      submissions++
      const accepted = await route.fetch()
      expect(accepted.ok()).toBeTruthy()
      silent = false
      await route.abort()
    })
    silent = true
    await button(child, 'Vịt').click()
    await expect(button(child, 'Vịt, con đã chọn')).toBeDisabled()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('Bé đã chọn')
    expect(submissions).toBe(1)
    await expect(child.getByText('MeYu chưa xác nhận được.', { exact: false })).toHaveCount(0)
  })
})

test('slow heartbeat stays usable and a resumed tab checks the latest attempt', async ({ browser, baseURL }) => {
  let received = 0
  let snapshots = 0
  let sockets = 0
  await classroom(browser, baseURL, child => holdFrames(child, () => { received++; return false }, () => 1300), async (teacher, child, api) => {
    const socket = await child.context().newCDPSession(child)
    await child.evaluate(() => {
      window.connectionChecks = 0
      new MutationObserver(() => {
        if (document.querySelector('.connection')) window.connectionChecks++
      }).observe(document.body, { childList: true, subtree: true })
    })
    const before = received
    await expect.poll(() => received, { timeout: 12_000 }).toBeGreaterThan(before + 1)
    await expect(button(child, 'Vịt')).toBeEnabled()
    expect(await child.evaluate(() => window.connectionChecks)).toBe(0)
    child.on('websocket', () => sockets++)
    child.on('request', request => {
      if (request.url() === api && request.method() === 'GET') snapshots++
    })
    await socket.send('Page.setWebLifecycleState', { state: 'frozen' })
    await openTeacherMenu(teacher, 'Thêm')
    await button(teacher, 'Bỏ qua câu').click()
    await socket.send('Page.setWebLifecycleState', { state: 'active' })
    // CDP resumes the renderer without giving the window focus.
    await child.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(child.getByText('Câu 2/3', { exact: true })).toBeVisible()
    expect({ snapshots, sockets }).toEqual({ snapshots: 0, sockets: 0 })
  })
})

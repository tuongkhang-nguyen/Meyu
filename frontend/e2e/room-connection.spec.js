import { expect, test } from '@playwright/test'
import { nameChild, openTeacherMenu } from './room-entry.js'

const checking = 'Đang kiểm tra kết nối…'
const reconnecting = 'Mất kết nối · Đang nối lại…'
const button = (page, name) => page.getByRole('button', { name, exact: true })

async function classroom(browser, baseURL, intercept, play) {
  const teacher = await browser.newPage()
  const child = await browser.newPage()
  try {
    const created = await teacher.request.post(baseURL + '/api/rooms', {
      headers: { Origin: baseURL }, data: { teacherName: 'Mai' },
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

test('both rooms lock at the checking stage and then reconnect when frames stop', async ({ browser, baseURL }) => {
  let silent = false
  await classroom(browser, baseURL, async (child, api, teacher) => {
    await holdFrames(child, () => silent)
    await holdFrames(teacher, () => silent)
  }, async (teacher, child) => {
    silent = true
    const reveal = button(teacher, 'Hiện đáp án')
    await expect(child.getByText(checking, { exact: true })).toBeVisible({ timeout: 12_000 })
    await expect(teacher.locator('.teacher-connection')).toHaveText(checking)
    await expect(button(child, 'Vịt')).toBeDisabled()
    await expect(reveal).toBeDisabled()
    await expect(child.getByText(reconnecting, { exact: true })).toBeVisible({ timeout: 16_000 })
    await expect(teacher.locator('.teacher-connection')).toHaveText(reconnecting)
    silent = false
    await expect(button(child, 'Vịt')).toBeEnabled({ timeout: 10_000 })
    await expect(reveal).toBeEnabled({ timeout: 10_000 })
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
    await expect(child.getByText('Vòng 2/3', { exact: true })).toBeVisible()
    await expect(child.getByText('Cô vừa sang lượt mới. Mình tiếp tục ở màn hiện tại nhé!', { exact: true })).toBeVisible()
    await expect(child.getByText(checking, { exact: true })).toBeVisible()
    silent = false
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
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/1 bé đã chọn')
    expect(submissions).toBe(1)
    await expect(child.getByText('Chưa nhận được xác nhận.', { exact: false })).toHaveCount(0)
  })
})

test('slow heartbeat stays usable and a resumed tab checks the latest attempt', async ({ browser, baseURL }) => {
  let received = 0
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
    await socket.send('Page.setWebLifecycleState', { state: 'frozen' })
    await openTeacherMenu(teacher, 'Thêm')
    await button(teacher, 'Bỏ qua câu').click()
    const refreshed = child.waitForResponse(response => response.url() === api && response.request().method() === 'GET',
      { timeout: 8000 })
    await socket.send('Page.setWebLifecycleState', { state: 'active' })
    // CDP resumes the renderer without giving the window focus.
    await child.evaluate(() => window.dispatchEvent(new Event('focus')))
    await refreshed
    await expect(child.getByText('Vòng 2/3', { exact: true })).toBeVisible()
  })
})

import { expect, test } from '@playwright/test'
import { createFarmRoom, nameChild } from '../e2e/room-entry.js'

test('one HTTPS origin serves the built app, validates requests and carries a class over WSS', async ({ page: teacher, browser, baseURL }) => {
  const accessCode = process.env.TEACHER_ACCESS_CODE
  expect(accessCode, 'Use the same test teacher code in the launcher and test shell.').toBeTruthy()
  const child = await browser.newPage({ ignoreHTTPSErrors: true, isMobile: true, hasTouch: true, viewport: { width: 360, height: 740 } })
  const frames = []
  const sockets = []
  child.on('websocket', socket => {
    sockets.push(socket.url())
    socket.on('framereceived', frame => {
      if (typeof frame.payload === 'string' && frame.payload.startsWith('{')) frames.push(JSON.parse(frame.payload))
    })
  })
  try {
    for (const path of ['/api', '/api/missing', '/ws', '/ws/missing']) {
      const response = await teacher.request.get(path)
      expect(response.status()).toBe(404)
      expect(await response.text()).not.toContain('<div id="root">')
    }
    const denied = await teacher.request.post('/api/teacher-session', {
      headers: {
        Origin: 'https://foreign.invalid',
        Forwarded: 'host=foreign.invalid;proto=https',
        'X-Forwarded-Host': 'foreign.invalid',
        'X-Forwarded-Proto': 'https',
      },
      data: { accessCode },
    })
    expect(denied.status()).toBe(403)
    expect(await denied.json()).toEqual({ code: 'ORIGIN_DENIED' })

    await teacher.goto('/website-settings')
    await teacher.getByLabel('Mã giáo viên').fill(accessCode)
    await teacher.getByRole('button', { name: 'Xác nhận mã' }).click()
    await teacher.getByRole('tab', { name: 'Âm thanh', exact: true }).click()
    await teacher.getByRole('button', { name: 'Nghe thử hiệu ứng đúng' }).click()
    await expect(teacher.getByText('Đã phát hiệu ứng đúng.')).toBeVisible()
    await createFarmRoom(teacher)
    await teacher.waitForURL('**/teacher/*')
    const session = (await teacher.context().cookies()).find(cookie => cookie.name === 'JSESSIONID')
    expect(session).toMatchObject({ secure: true, httpOnly: true, sameSite: 'Lax' })
    const expectedInvite = teacher.url().replace('/teacher/', '/join/')
    const copy = teacher.getByRole('button', { name: 'Sao chép link mời', exact: true })
    await teacher.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await copy.click()
    await expect.poll(() => teacher.evaluate(() => navigator.clipboard.readText())).toBe(expectedInvite)
    expect(new URL(expectedInvite).origin).toBe(baseURL)

    const socketUrl = expectedInvite.replace('https:', 'wss:').replace('/join/', '/ws/rooms/')
    await child.goto(expectedInvite)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).tap()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect.poll(() => sockets).toContain(socketUrl)
    await child.getByRole('button', { name: 'Vịt', exact: true }).tap()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/1 bé đã chọn')
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
    await expect(child.getByText('Vòng 2/3', { exact: true })).toBeVisible()
    await expect.poll(() => frames.some(frame => frame.round?.number === 2)).toBe(true)

    await child.reload()
    await teacher.reload()
    await expect(child.getByText('Vòng 2/3', { exact: true })).toBeVisible()
    const code = new URL(expectedInvite).pathname.split('/').at(-1)
    expect((await (await teacher.request.get('/api/rooms/' + code)).json()).role).toBe('teacher')
    expect((await (await child.request.get('/api/rooms/' + code)).json()).role).toBe('child')
  } finally {
    await child.close()
  }
})

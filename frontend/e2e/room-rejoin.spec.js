import { expect, test } from '@playwright/test'
import { nameChild } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

test('a teacher hands off a seat in a full room while the first browser is connected', async ({ page: teacher, browser, playwright, baseURL }) => {
  const headers = apiHeaders(baseURL)
  const old = await browser.newPage()
  const child = await browser.newPage({ viewport: { width: 360, height: 720 } })
  const seats = []
  try {
    const created = await teacher.request.post('/api/rooms', { headers, data: { teacherName: 'Mai' } })
    const { room } = await created.json()
    const api = baseURL + '/api/rooms/' + room.code
    const invite = baseURL + '/join/' + room.code
    await teacher.goto('/teacher/' + room.code)
    await old.goto(invite)
    await nameChild(old, 'An')
    await old.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    for (let i = 1; i <= 5; i++) {
      const seat = await playwright.request.newContext({ extraHTTPHeaders: headers })
      seats.push(seat)
      expect((await seat.post(api + '/join', { data: { avatar: 'duck', name: 'Bé ' + i } })).ok()).toBe(true)
    }
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await old.getByRole('button', { name: 'Vịt', exact: true }).click()
    await teacher.getByRole('button', { name: 'Tùy chọn của An' }).click()
    await expect(teacher.locator('#edit-player-title')).toBeHidden()
    await teacher.getByRole('button', { name: 'Tạo mã vào lại', exact: true }).click()
    const dialog = teacher.getByRole('dialog', { name: 'Mã vào lại' })
    const number = dialog.locator('.teacher-rejoin-code')
    await expect(number).toHaveText(/^[A-Z2-9]{6}$/)
    const ticket = await number.innerText()
    await dialog.getByRole('button', { name: 'Đóng', exact: true }).click()
    await expect(teacher.getByRole('button', { name: 'Tùy chọn của An' })).toBeFocused()

    await child.goto(invite)
    await expect(child.getByRole('heading', { name: 'Phòng đã đủ 6 bé. Hãy báo cô nhé!' })).toBeVisible()
    await child.getByText('Con có mã vào lại', { exact: true }).click()
    await child.getByRole('textbox', { name: 'Mã vào lại' }).fill(ticket.toLowerCase())
    await child.getByRole('button', { name: 'Vào lại chỗ của con', exact: true }).click()
    await expect(child.locator('.avatar-tag')).toHaveText('An')
    await expect(child.getByRole('button', { name: 'Vịt, con đã chọn', exact: true })).toBeDisabled()
    await expect(old.getByText(/Cô đã mời con ra khỏi phòng/)).toBeVisible()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/6 bé đã chọn')
    const reuse = await old.request.post(api + '/rejoin', { headers, data: { code: ticket } })
    expect(await reuse.json()).toEqual({ code: 'REJOIN_INVALID' })
  } finally {
    await Promise.all(seats.map(seat => seat.dispose()))
    await child.close()
    await old.close()
  }
})

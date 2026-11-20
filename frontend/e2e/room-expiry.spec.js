import { expect, test } from '@playwright/test'
import { nameChild } from './room-entry.js'

test('the teacher extends a room in one click and the warning clears for both screens', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 360, height: 720 } })
  try {
    const created = await teacher.request.post('/api/rooms', {
      headers: { Origin: baseURL }, data: { teacherName: 'Mai' },
    })
    expect(created.ok()).toBeTruthy()
    const { room } = await created.json()
    const nearExpiry = new Date(Date.parse(room.expiresAt) - 9 * 60_000)
    await Promise.all([teacher.clock.setFixedTime(nearExpiry), child.clock.setFixedTime(nearExpiry)])
    await teacher.goto('/teacher/' + room.code)
    await child.goto(baseURL + '/join/' + room.code)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await expect(teacher.getByText('Phòng còn khoảng 9 phút.', { exact: true })).toBeVisible()
    const reminder = child.getByText('Phòng sắp đóng. Con cứ chơi cùng cô nhé!', { exact: true })
    await expect(reminder).toBeVisible()
    const extend = teacher.getByRole('button', { name: 'Gia hạn', exact: true })
    await extend.click()
    await expect(extend).toHaveCount(0)
    await expect(reminder).toHaveCount(0)
    const snapshot = await (await child.request.get(baseURL + '/api/rooms/' + room.code)).json()
    expect(Date.parse(snapshot.room.expiresAt) - Date.parse(room.expiresAt)).toBe(3_600_000)
    await expect(child.getByRole('list', { name: 'Các bạn trong phòng' })).toBeVisible()
  } finally {
    await child.close()
  }
})

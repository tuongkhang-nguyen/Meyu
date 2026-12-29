import { expect, test } from '@playwright/test'
import { nameChild } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

test('a room in use extends itself without asking the teacher or alarming the child', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 360, height: 720 } })
  try {
    const created = await teacher.request.post('/api/rooms', {
      headers: apiHeaders(baseURL), data: { teacherName: 'Mai' },
    })
    expect(created.ok()).toBeTruthy()
    const { room } = await created.json()
    const nearExpiry = new Date(Date.parse(room.expiresAt) - 9 * 60_000)
    await Promise.all([teacher.clock.setFixedTime(nearExpiry), child.clock.setFixedTime(nearExpiry)])
    await teacher.goto('/teacher/' + room.code)
    await child.goto(baseURL + '/join/' + room.code)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await expect(teacher.getByText('An', { exact: true }).first()).toBeVisible()
    await expect(child.getByRole('heading', { name: 'Phòng học của cô Mai' })).toBeVisible()
    await expect(teacher.getByText(/Phòng còn khoảng/)).toHaveCount(0)
    await expect(teacher.getByRole('button', { name: 'Gia hạn', exact: true })).toHaveCount(0)
    await expect(child.getByText(/Phòng sắp đóng/)).toHaveCount(0)
    await expect(child.getByRole('heading', { name: 'Phòng học của cô Mai' })).toBeVisible()
  } finally {
    await child.close()
  }
})

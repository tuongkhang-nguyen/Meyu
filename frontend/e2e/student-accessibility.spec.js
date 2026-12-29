import { expect, test } from '@playwright/test'
import { nameChild } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

test('pupil controls have large touch targets, keyboard focus and recoverable offline guidance', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true })
  try {
    const response = await teacher.request.post('/api/rooms', { headers: apiHeaders(baseURL), data: { teacherName: 'Mai' } })
    expect(response.ok()).toBeTruthy()
    const { room } = await response.json()
    await teacher.goto('/teacher/' + room.code)
    await child.goto(baseURL + '/join/' + room.code)
    const root = child.locator('[data-student-accessibility]')
    await expect(root).toBeVisible()
    await nameChild(child, 'An')
    const category = child.locator('.avatar-categories button').first()
    await expect(category).toBeVisible()
    expect((await category.boundingBox()).height).toBeGreaterThanOrEqual(56)
    const avatar = child.getByRole('button', { name: 'Chọn Thỏ', exact: true })
    await avatar.focus()
    await child.keyboard.press('Tab')
    await child.keyboard.press('Shift+Tab')
    await expect(avatar).toBeFocused()
    expect(await avatar.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid')
    await avatar.press('Enter')
    await expect(child.getByText('Chào mừng An!')).toBeVisible()
    const rename = child.getByRole('button', { name: 'Đặt tên của con', exact: true })
    expect((await rename.boundingBox()).height).toBeGreaterThanOrEqual(56)
    await child.context().setOffline(true)
    await expect(child.locator('.connection')).toContainText('MeYu đang kết nối lại với cô giáo.')
    await expect(child.locator('.lobby-wait-status')).toContainText('Mình chờ kết nối lại nhé!')
    await expect(rename).toBeDisabled()
    await child.context().setOffline(false)
    await expect(child.locator('.connection')).toHaveCount(0)
    await expect(rename).toBeEnabled()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    const choices = child.locator('.option-grid button.animal-button')
    await expect(choices.first()).toBeEnabled()
    for (const choice of await choices.all()) {
      const size = await choice.boundingBox()
      expect(size.height).toBeGreaterThanOrEqual(56)
      expect(size.width).toBeGreaterThanOrEqual(56)
    }
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await choices.first().press('Enter')
    await expect(choices.first()).toHaveAttribute('aria-pressed', 'true')
  } finally {
    await child.close()
  }
})

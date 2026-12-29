import { expect, test } from '@playwright/test'
import { apiHeaders } from './storage-generation.js'

const id = 'ab123456-0000-4000-8000-000000000024'
test('saved lesson deep link goes directly to room setup; advanced options remain available', async ({ page, baseURL }) => {
  expect((await page.request.post('/api/teacher-session', { headers: apiHeaders(baseURL), data: {} })).ok()).toBeTruthy()
  await page.route('**/api/lessons/' + id, route => route.fulfill({ json: { id, revision: 1, draft: { name: 'Workflow demo', note: '', cards: [
    { word: 'cat', meaning: 'mèo', picture: { kind: 'EMOJI', value: '🐱' } },
    { word: 'dog', meaning: 'chó', picture: { kind: 'EMOJI', value: '🐶' } },
    { word: 'apple', meaning: 'táo', picture: { kind: 'EMOJI', value: '🍎' } },
  ] } } }))
  await page.goto('/lessons?view=study&source=lessons&saved=' + id + '&game=MEANING_WORD')
  await expect(page.getByRole('list', { name: 'Tiến trình chuẩn bị buổi học' }).locator('[aria-current="step"]')).toContainText('Mở phòng')
  await expect(page.getByRole('button', { name: 'Mở phòng', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Chọn trò chơi', exact: true })).toHaveCount(0)
  const advanced = page.locator('.study-advanced-options')
  await expect(advanced).not.toHaveAttribute('open', '')
  await advanced.locator('summary').click()
  await expect(advanced.getByLabel('Giới thiệu từ trước khi chơi')).toBeVisible()
  await advanced.getByLabel('Giới thiệu từ trước khi chơi').uncheck()
  await advanced.locator('summary').click()
  await expect(advanced.locator('summary')).toContainText('Không giới thiệu từ')
  await advanced.locator('summary').click()
  await expect(advanced.getByLabel('Giới thiệu từ trước khi chơi')).not.toBeChecked()
  await page.setViewportSize({ width: 360, height: 740 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})

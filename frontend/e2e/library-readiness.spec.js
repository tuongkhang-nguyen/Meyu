import { expect, test } from '@playwright/test'

test('the editor explains missing content and the library remembers the display mode', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 360, height: 720 })
  const headers = { Origin: baseURL }
  const session = await page.request.post(baseURL + '/api/teacher-session', { headers, data: {} })
  expect(session.ok()).toBeTruthy()
  const name = 'Bài nháp kiểm tra điều kiện'
  const existing = await (await page.request.get(baseURL + '/api/lessons')).json()
  expect(existing.some(lesson => lesson.name === name)).toBe(false)
  const saved = await page.request.post(baseURL + '/api/lessons', { headers, data: {
    name, cards: [
      { word: 'apple', picture: { kind: 'EMOJI', value: '🍎' }, meaning: 'Quả táo' },
      { word: 'pear' },
    ],
  } })
  expect(saved.ok()).toBeTruthy()
  const lesson = await saved.json()
  await page.goto(baseURL + '/lessons/' + lesson.id)
  const relay = page.locator('.game-choice').filter({ has: page.getByRole('radio', { name: 'Tiếp sức thắp đèn' }) })
  await expect(relay).toHaveAttribute('data-ready', 'false')
  await expect(relay).toContainText('Thiếu 2 thẻ')
  await expect(relay).toContainText('Cần ít nhất hai bé để bắt đầu tiếp sức.')
  const checklist = page.locator('.editor-checklist')
  await checklist.locator('summary').click()
  await checklist.getByRole('button', { name: 'Thiếu nghĩa · 1 thẻ' }).click()
  const meaning = page.locator('#card-1-meaning')
  await expect(meaning).toBeFocused()
  await meaning.fill('Quả lê')
  await page.getByRole('radio', { name: 'Đọc nghĩa, chọn từ' }).check()
  await page.getByRole('button', { name: 'Lưu bài', exact: true }).click()
  await expect(page.locator('.saved-status')).toHaveText('Đã lưu · Sẵn sàng tạo phòng')
  await page.getByRole('link', { name: 'Về thư viện' }).click()
  const item = page.locator('.lesson-list-item').filter({ has: page.getByRole('link', { name: 'Mở bài ' + name }) })
  await expect(item.locator('.lesson-mode-label')).toContainText('Đọc nghĩa, chọn từ')
  await expect(item.locator('.lesson-cover')).toContainText('🍎')
  await expect(page.locator('.button.primary:visible')).toHaveCount(1)
  await item.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
  await expect(item.getByLabel('Kiểu chơi')).toHaveValue('MEANING_WORD')
  await expect(page.locator('.button.primary:visible')).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

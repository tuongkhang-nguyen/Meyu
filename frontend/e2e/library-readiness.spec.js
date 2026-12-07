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
  const relay = page.locator('.game-choice').filter({ has: page.getByRole('radio', { name: 'Tìm hình tiếp sức' }) })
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

test('the library delete option can be tapped outside its lesson card', async ({ page, baseURL }) => {
  const headers = { Origin: baseURL }
  await page.setViewportSize({ width: 360, height: 720 })
  expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  const otherName = 'Bài bên cạnh'
  const name = 'Bài kiểm thử menu xóa'
  for (const title of [otherName, name]) {
    const created = await page.request.post('/api/lessons', { headers, data: { name: title, cards: [{ word: 'apple' }, { word: 'pear' }] } })
    expect(created.ok()).toBe(true)
  }
  await page.goto('/lessons')
  const item = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Mở bài ' + name, exact: true }) })
  const trigger = item.getByRole('button', { name: 'Thao tác bài ' + name })
  const menu = item.getByRole('group', { name: 'Thao tác bài ' + name })
  const otherTrigger = page.getByRole('button', { name: 'Thao tác bài ' + otherName })
  await trigger.click()
  await expect(menu.getByRole('link', { name: 'Chơi Tìm đồ vật' })).toBeInViewport({ ratio: 1 })
  await otherTrigger.click()
  await expect(menu).toBeHidden()
  await expect(page.locator('.lesson-action-popup:popover-open')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('.lesson-action-popup:popover-open')).toHaveCount(0)
  await trigger.click()
  await page.getByRole('heading', { name: 'Thư viện bài học' }).click()
  await expect(menu).toBeHidden()
  await trigger.click()
  const remove = item.getByRole('button', { name: 'Xóa', exact: true })
  await expect(remove).toBeInViewport({ ratio: 1 })
  expect(await remove.evaluate(button => {
    const { x, y, width, height } = button.getBoundingClientRect()
    return button.contains(document.elementFromPoint(x + width / 2, y + height / 2))
  })).toBe(true)

  page.once('dialog', dialog => dialog.dismiss())
  await remove.click()
  await expect(item).toBeVisible()
  await expect(menu).toBeHidden()
  await trigger.click()
  page.once('dialog', dialog => dialog.accept())
  await remove.click()
  await expect(item).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Mở bài ' + otherName, exact: true })).toBeVisible()
})

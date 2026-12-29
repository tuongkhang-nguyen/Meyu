import { expect, test } from '@playwright/test'
import { apiHeaders } from './storage-generation.js'

test('the library opens directly when a teacher code is not required', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Bài học của tôi' }).click()
  await expect(page.getByRole('button', { name: 'Bài học mới', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Phiên giáo viên' })).toHaveCount(0)
  await expect(page.getByLabel('Mã giáo viên')).toHaveCount(0)
  const session = await (await page.request.get('/api/teacher-settings')).json()
  expect(session.teacher).toBe(true)
})

test('the teacher sees when to retry a temporarily limited access code', async ({ page }) => {
  let attempts = 0
  await page.route('**/api/teacher-settings', route => route.fulfill({
    json: { requiresAccessCode: true, supportsLibrary: true, teacher: false, child: false },
  }))
  await page.route('**/api/teacher-session', route => {
    attempts++
    return route.fulfill({ status: 429, json: { code: 'TEACHER_ACCESS_LIMIT' } })
  })
  await page.goto('/lessons')
  await page.getByLabel('Mã giáo viên').fill('test-code')
  expect(attempts).toBe(0)
  await expect(page.getByRole('heading', { name: 'Phiên giáo viên' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Xác nhận mã', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Cô chờ một phút rồi nhập lại mã giáo viên nhé.')
  expect(attempts).toBe(1)
})

test('every menu item asks for the teacher code in the same place and way', async ({ page }) => {
  await page.route('**/api/teacher-settings', route => route.fulfill({
    json: { requiresAccessCode: true, supportsLibrary: true, teacher: false, child: false },
  }))
  await page.route('**/api/teacher-session', route => route.fulfill({ status: 403, json: { code: 'TEACHER_ACCESS_CODE' } }))
  const menu = [['/lessons?view=study', 'Bắt đầu buổi học'], ['/lessons?view=curricula', 'Giáo trình'], ['/lessons', 'Bài học của tôi'],
    ['/lessons?view=world', 'Không gian của bé'], ['/website-settings', 'Cài đặt']]
  for (const [width, height] of [[1280, 720], [360, 720]]) {
    await page.setViewportSize({ width, height })
    let first
    for (const [url, label] of menu) {
      await page.goto(url)
      const gate = page.getByRole('region', { name: label })
      await gate.getByLabel('Mã giáo viên').fill('wrong')
      await gate.getByRole('button', { name: 'Xác nhận mã', exact: true }).click()
      await expect(gate.getByRole('alert')).toHaveText('Mã giáo viên chưa đúng. Cô kiểm tra lại nhé.')
      const boxes = await Promise.all([gate, gate.getByLabel('Mã giáo viên'), gate.getByRole('alert'),
        gate.getByRole('button', { name: 'Xác nhận mã' })].map(async item => {
        const { x, y, width: w } = await item.boundingBox()
        return [x, y, w].map(Math.round)
      }))
      first ??= boxes
      expect(boxes, label).toEqual(first)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
  }
  await page.goto('/lessons?view=world')
  await page.getByRole('button', { name: 'Xem bé mẫu, không cần mã' }).click()
  await expect(page.getByLabel('Mã giáo viên')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Làm lại bản xem thử' })).toBeVisible()
})

test('a pupil session cannot start a teacher session from the library', async ({ browser, page, baseURL }) => {
  const teacher = await browser.newPage()
  try {
    const headers = apiHeaders(baseURL)
    const created = await teacher.request.post('/api/rooms', { headers, data: { teacherName: 'Mai' } })
    expect(created.ok()).toBeTruthy()
    const { room } = await created.json()
    const joined = await page.request.post('/api/rooms/' + room.code + '/join', {
      headers, data: { avatar: 'rabbit', name: 'An' },
    })
    expect(joined.ok()).toBeTruthy()
    let unlocks = 0
    page.on('request', request => { if (request.url().endsWith('/api/teacher-session')) unlocks++ })
    await page.goto('/lessons')
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Bài học mới' })).toHaveCount(0)
    await expect(page.getByLabel('Mã giáo viên')).toHaveCount(0)
    expect(unlocks).toBe(0)
  } finally {
    await teacher.close()
  }
})

test('opening a teacher link from another browser explains how to resume control', async ({ page, browser, baseURL }) => {
  const other = await browser.newPage({ viewport: { width: 360, height: 720 } })
  try {
    const created = await page.request.post('/api/rooms', {
      headers: apiHeaders(baseURL), data: { teacherName: 'Mai' },
    })
    expect(created.ok()).toBeTruthy()
    const { room } = await created.json()
    await other.goto(baseURL + '/teacher/' + room.code)
    await expect(other.getByRole('heading', {
      name: 'Phòng này mở ở trình duyệt khác',
    })).toBeVisible()
    await expect(other.getByRole('link', { name: 'Mở buổi học mới' })).toBeVisible()
  } finally {
    await other.close()
  }
})

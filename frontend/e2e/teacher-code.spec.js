import { expect, test } from '@playwright/test'

test('the teacher sees when to retry a temporarily limited access code', async ({ page }) => {
  await page.route('**/api/teacher-settings', route => route.fulfill({
    json: { requiresAccessCode: true, supportsLibrary: true, teacher: false, child: false },
  }))
  await page.route('**/api/teacher-session', route => route.fulfill({
    status: 429, json: { code: 'TEACHER_ACCESS_LIMIT' },
  }))
  await page.goto('/lessons')
  await page.getByLabel('Mã giáo viên').fill('test-code')
  await page.getByRole('button', { name: 'Mở thư viện', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Cô chờ một phút rồi nhập lại mã giáo viên nhé.')
})

test('opening a teacher link from another browser explains how to resume control', async ({ page, browser, baseURL }) => {
  const other = await browser.newPage({ viewport: { width: 360, height: 720 } })
  try {
    const created = await page.request.post('/api/rooms', {
      headers: { Origin: baseURL }, data: { teacherName: 'Mai' },
    })
    expect(created.ok()).toBeTruthy()
    const { room } = await created.json()
    await other.goto(baseURL + '/teacher/' + room.code)
    await expect(other.getByRole('heading', {
      name: 'Cô mở link điều khiển trong trình duyệt đã dùng để tạo phòng nhé.',
    })).toBeVisible()
    await expect(other.getByRole('link', { name: 'Về thư viện bài học' })).toBeVisible()
  } finally {
    await other.close()
  }
})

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

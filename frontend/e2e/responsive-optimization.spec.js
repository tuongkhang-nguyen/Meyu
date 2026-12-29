import { expect, test } from '@playwright/test'
import { apiHeaders } from './storage-generation.js'

const viewports = [[280, 640], [320, 568], [390, 844], [740, 360], [768, 1024], [1024, 576], [1280, 720], [1920, 1080]]
async function fit(page, width, height) {
  await page.setViewportSize({ width, height })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
}
async function unlock(page, baseURL) {
  expect((await page.request.post('/api/teacher-session', { headers: apiHeaders(baseURL), data: {} })).ok()).toBeTruthy()
}

test('home navigation and lesson catalog reflow without hiding links', async ({ page, baseURL }) => {
  await unlock(page, baseURL)
  await page.route('**/api/lessons', route => route.fulfill({ json: [
    { id: 'ux23-responsive', name: 'Bài học tiếng Anh rất dài dành cho lớp học', cardCount: 4 },
  ] }))
  await page.goto('/')
  const home = page.getByRole('navigation', { name: 'Khu giáo viên' })
  await expect(home.getByRole('link')).toHaveCount(5)
  for (const [width, height] of viewports) {
    await fit(page, width, height)
    await expect(page.getByRole('link', { name: 'Bắt đầu buổi học', exact: true })).toBeVisible()
  }
  await page.goto('/lessons')
  await expect(page.locator('.catalog-managed-lesson')).toHaveCount(1)
  const nav = page.getByRole('navigation', { name: 'Điều hướng giáo viên' })
  await expect(nav.getByRole('link')).toHaveCount(5)
  for (const [width, height] of viewports) {
    await fit(page, width, height)
    for (const link of await nav.getByRole('link').all()) {
      await expect(link).toBeVisible()
      const rect = await link.boundingBox()
      expect(rect.x).toBeGreaterThanOrEqual(0)
      expect(rect.x + rect.width).toBeLessThanOrEqual(width + 1)
      expect(rect.height).toBeGreaterThanOrEqual(44)
    }
  }
})

test('resizing an open lesson menu keeps its actions inside the viewport', async ({ page, baseURL }) => {
  await unlock(page, baseURL)
  await page.route('**/api/lessons', route => route.fulfill({ json: [{ id: 'ux23-menu', name: 'UX2.3 Menu', cardCount: 4 }] }))
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/lessons')
  const trigger = page.getByRole('button', { name: 'Thao tác bài UX2.3 Menu' })
  await trigger.click()
  const menu = page.getByRole('group', { name: 'Thao tác bài UX2.3 Menu' })
  for (const [width, height] of [[320, 568], [740, 360], [1280, 720]]) {
    await fit(page, width, height)
    await expect(menu).toBeInViewport({ ratio: .99 })
  }
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
})

test('a draft survives resize and the toolbar does not cover short editing screens', async ({ page, baseURL }) => {
  await unlock(page, baseURL)
  const id = 'ab123456-0000-4000-8000-000000000023'
  await page.route('**/api/lessons/' + id, route => route.fulfill({ json: { id, revision: 1,
    draft: { name: 'UX2.3 Draft', note: '', cards: [] } } }))
  await page.goto('/lessons/' + id)
  const field = page.getByRole('textbox', { name: /Tên bài/ })
  await field.fill('Bản soạn cần giữ nguyên')
  for (const [width, height] of viewports) {
    await fit(page, width, height)
    await expect(field).toHaveValue('Bản soạn cần giữ nguyên')
    if (width <= 620 || height <= 520) await expect(page.locator('.editor-toolbar')).toHaveCSS('position', 'static')
    await field.scrollIntoViewIfNeeded()
    await expect(field).toBeInViewport()
  }
})

test('settings use document scrolling on short screens and keep the footer reachable', async ({ page, baseURL }) => {
  await unlock(page, baseURL)
  await page.goto('/website-settings')
  await page.getByRole('tab', { name: 'Thương hiệu' }).click()
  const name = page.getByLabel('Tên website', { exact: true })
  const save = page.getByRole('button', { name: 'Lưu thay đổi', exact: true })
  for (const [width, height] of [[320, 568], [740, 360], [1024, 576], [1280, 720]]) {
    await fit(page, width, height)
    await name.scrollIntoViewIfNeeded()
    await expect(name).toBeInViewport()
    await save.scrollIntoViewIfNeeded()
    await expect(save).toBeInViewport({ ratio: .99 })
  }
})

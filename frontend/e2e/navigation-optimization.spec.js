import { expect, test } from '@playwright/test'
import { backToLibrary } from './editor.js'
import { apiHeaders } from './storage-generation.js'

const id = 'ab123456-0000-4000-8000-000000000017'
const lessons = Array.from({ length: 30 }, (_, index) => ({ id: index === 29 ? id : `ab123456-0000-4000-8001-${String(index).padStart(12, '0')}`, name: `Navigation ${index + 1}`, cardCount: 3 }))
const nav = page => page.getByRole('navigation', { name: 'Điều hướng giáo viên' })

async function fixture(page, baseURL) {
  expect((await page.request.post('/api/teacher-session', { headers: apiHeaders(baseURL), data: {} })).ok()).toBeTruthy()
  await page.route('**/api/lessons', route => route.fulfill({ json: lessons }))
  await page.route('**/api/lessons/' + id, route => route.fulfill({ json: { id, revision: 1, draft: { name: 'Navigation 30', note: '', cards: [] } } }))
}

test('search, active navigation, contextual title and explicit return preserve the list', async ({ page, baseURL }) => {
  await fixture(page, baseURL)
  await page.goto('/lessons')
  let documents = 0
  page.on('request', request => { if (request.resourceType() === 'document') documents++ })
  const search = page.getByLabel('Tìm bài học của tôi')
  await search.fill('Navigation')
  const listUrl = page.url()
  const target = page.getByRole('link', { name: 'Mở bài Navigation 30', exact: true })
  await target.scrollIntoViewIfNeeded()
  const scroll = await page.evaluate(() => scrollY)
  await target.click()
  await expect(nav(page).getByRole('link', { name: 'Bài học của tôi' })).toHaveAttribute('aria-current', 'page')
  await expect(page).toHaveTitle(/Soạn bài: Navigation 30/)
  await backToLibrary(page)
  await expect(page).toHaveURL(listUrl)
  await expect(search).toHaveValue('Navigation')
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThanOrEqual(Math.max(0, scroll - 180))
  expect(documents).toBe(0)
  await page.reload()
  await expect(search).toHaveValue('Navigation')
})

test('rejected Back keeps the draft; accepted Back and Forward restore the correct route', async ({ page, baseURL }) => {
  await fixture(page, baseURL)
  await page.goto('/lessons?q=30')
  const listUrl = page.url()
  await page.getByRole('link', { name: 'Mở bài Navigation 30', exact: true }).click()
  const editorUrl = page.url()
  const field = page.getByRole('textbox', { name: /Tên bài/ })
  await field.fill('Bản nháp phải giữ nguyên')
  let prompts = 0
  const dismiss = dialog => { prompts++; return dialog.dismiss() }
  page.on('dialog', dismiss)
  await page.evaluate(() => history.back())
  await expect.poll(() => prompts).toBe(1)
  await expect(page).toHaveURL(editorUrl)
  await expect(field).toHaveValue('Bản nháp phải giữ nguyên')
  page.off('dialog', dismiss)
  page.once('dialog', dialog => dialog.accept())
  await page.evaluate(() => history.back())
  await expect(page).toHaveURL(listUrl)
  await expect(page.getByLabel('Tìm bài học của tôi')).toHaveValue('30')
  await page.evaluate(() => history.forward())
  await expect(page).toHaveURL(editorUrl)
  await expect(field).toHaveValue('Navigation 30')
})

test('route changes close transient menus and mobile navigation stays reachable', async ({ page, baseURL }) => {
  await fixture(page, baseURL)
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/lessons?q=30')
  await page.getByRole('button', { name: 'Thao tác bài Navigation 30' }).click()
  await expect(page.getByRole('group', { name: 'Thao tác bài Navigation 30' })).toBeVisible()
  await page.evaluate(() => document.querySelector('.workspace-nav a[href*="view=games"]').click())
  await expect(nav(page).getByRole('link', { name: 'Trò chơi' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('group', { name: 'Thao tác bài Navigation 30' })).toHaveCount(0)
  await expect(nav(page).getByRole('link')).toHaveCount(5)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

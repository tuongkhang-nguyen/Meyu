import { expect, test } from '@playwright/test'
import { apiHeaders } from './storage-generation.js'

async function unlock(page, baseURL) {
  expect((await page.request.post('/api/teacher-session', { headers: apiHeaders(baseURL), data: {} })).ok()).toBeTruthy()
}

// A controllable route avoids relying on arbitrary network speed or production delays.
function gate() {
  let release
  const wait = new Promise(resolve => { release = resolve })
  return { wait, release }
}

test('slow lesson catalog shows skeleton then switches to the existing empty state', async ({ page, baseURL }) => {
  await unlock(page, baseURL)
  const hold = gate()
  await page.route('**/api/lessons', async route => { await hold.wait; await route.fulfill({ json: [] }) })
  try {
    await page.goto('/lessons?view=manual')
    const skeleton = page.locator('.meyu-loading[data-variant="catalog"]')
    await expect(skeleton).toHaveAttribute('data-visible', 'true')
    await expect(skeleton.locator('.meyu-skeleton-card')).toHaveCount(6)
    await expect(page.getByText('Bắt đầu bằng một bài học mới.')).toHaveCount(0)
    hold.release()
    await expect(page.getByText('Bắt đầu bằng một bài học mới.')).toBeVisible()
    await expect(skeleton).toHaveCount(0)
  } finally { hold.release() }
})

test('slow catalog failure clears skeleton and offers a safe retry', async ({ page, baseURL }) => {
  await unlock(page, baseURL)
  const hold = gate()
  let calls = 0
  await page.route('**/api/lessons', async route => {
    if (++calls === 1) { await hold.wait; await route.fulfill({ status: 503, contentType: 'text/html', body: 'Unavailable' }) }
    else await route.fulfill({ json: [] })
  })
  try {
    await page.goto('/lessons?view=manual')
    await expect(page.locator('.meyu-loading[data-variant="catalog"]')).toHaveAttribute('data-visible', 'true')
    hold.release()
    await expect(page.getByRole('alert')).toContainText('MeYu')
    await expect(page.locator('.meyu-loading')).toHaveCount(0)
    await page.getByRole('button', { name: 'Thử tải lại', exact: true }).click()
    await expect(page.getByText('Bắt đầu bằng một bài học mới.')).toBeVisible()
    expect(calls).toBe(2)
  } finally { hold.release() }
})

test('reduced motion disables the loading spinner animation', async ({ page, baseURL }) => {
  await unlock(page, baseURL)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const hold = gate()
  await page.route('**/api/lessons', async route => { await hold.wait; await route.fulfill({ json: [] }) })
  try {
    await page.goto('/lessons?view=manual')
    const spinner = page.locator('.meyu-loading[data-variant="catalog"] .meyu-loading-spinner')
    await expect(spinner).toBeVisible()
    await expect(spinner).toHaveCSS('animation-name', 'none')
  } finally { hold.release() }
})

test('pending lesson save keeps the draft and prevents a second click', async ({ page, baseURL }) => {
  await unlock(page, baseURL)
  const id = 'ab123456-0000-4000-8000-000000000013'
  const original = { id, revision: 1, draft: { name: 'Bài đã lưu', note: '', cards: [] } }
  const hold = gate()
  let writes = 0
  await page.route('**/api/lessons/' + id, async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: original })
    writes++
    await hold.wait
    await route.fulfill({ status: 409, json: { code: 'LESSON_CHANGED' } })
  })
  try {
    await page.goto('/lessons/' + id)
    const name = page.getByRole('textbox', { name: /Tên bài/ })
    await name.fill('Bản soạn đang lưu')
    const save = page.getByRole('button', { name: 'Lưu bài', exact: true })
    await save.click()
    const pending = page.getByRole('button', { name: 'Đang lưu…', exact: true })
    await expect(pending).toBeDisabled()
    await pending.evaluate(button => button.click())
    expect(writes).toBe(1)
    hold.release()
    await expect(name).toHaveValue('Bản soạn đang lưu')
    await expect(page.getByRole('button', { name: 'Lưu bài', exact: true })).toBeDisabled()
  } finally { hold.release() }
})

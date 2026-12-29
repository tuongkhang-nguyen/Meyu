import { expect, test } from '@playwright/test'
import { apiHeaders } from './storage-generation.js'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const navigation = page => page.getByRole('navigation', { name: 'Điều hướng giáo viên' })

test('an offline feature download keeps navigation and recovers with one deliberate reload', async ({ page, context }) => {
  let documents = 0
  page.on('request', request => { if (request.resourceType() === 'document') documents++ })
  await page.goto('/')
  await context.setOffline(true)
  await page.getByRole('link', { name: 'Trò chơi', exact: true }).click()
  await expect(navigation(page)).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Thiết bị đang mất kết nối')
  await expect(button(page, 'Thử tải lại')).toBeDisabled()
  await expect(page.getByText('Phần nhập chưa lưu', { exact: false })).toHaveCount(0)
  const originalUrl = page.url()
  await page.getByRole('link', { name: 'Về trang chủ', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Cô dạy sáng tạo/ })).toBeVisible()
  expect(documents).toBe(1)
  await page.getByRole('link', { name: 'Trò chơi', exact: true }).click()
  await context.setOffline(false)
  await button(page, 'Thử tải lại').click()
  await expect(page).toHaveURL(originalUrl)
  await expect(page.getByRole('heading', { name: 'Trò chơi' })).toBeVisible()
  expect(documents).toBe(2)
})

test('a missing feature chunk while online shows the same recoverable error', async ({ page }) => {
  await page.route('**/src/teaching.jsx*', route => route.abort('failed'))
  await page.goto('/lessons?view=games')
  await expect(navigation(page)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'MeYu chưa tải được nội dung' })).toBeVisible()
  await page.unroute('**/src/teaching.jsx*')
  await button(page, 'Thử tải lại').click()
  await expect(page.getByRole('heading', { name: 'Trò chơi' })).toBeVisible()
})

test('workspace navigation and a readable home link remain available while offline', async ({ page, context }) => {
  let documents = 0
  page.on('request', request => { if (request.resourceType() === 'document') documents++ })
  await page.goto('/')
  await context.setOffline(true)
  for (const label of ['Giáo trình', 'Bài học của tôi', 'Cài đặt']) {
    await page.getByRole('link', { name: label, exact: true }).click()
    await expect(navigation(page)).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('mất kết nối Internet')
    const home = page.getByRole('link', { name: 'Về trang chủ', exact: true })
    for (const palette of ['GARDEN', 'MINT', 'MOON', 'CHRISTMAS']) {
      const contrast = await home.evaluate((link, name) => {
        document.documentElement.dataset.websitePalette = name
        function luminance(color) {
          const channels = color.match(/[\d.]+/g).slice(0, 3).map(value => {
            const channel = Number(value) / 255
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
          })
          return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
        }
        const { color, backgroundColor } = getComputedStyle(link)
        const values = [luminance(color), luminance(backgroundColor)].sort((a, b) => b - a)
        return (values[0] + 0.05) / (values[1] + 0.05)
      }, palette)
      expect(contrast).toBeGreaterThanOrEqual(4.5)
    }
    await home.click()
    await expect(page.getByRole('heading', { name: /Cô dạy sáng tạo/ })).toBeVisible()
  }
  expect(documents).toBe(1)
})

test('declining local navigation while offline preserves the active lesson draft', async ({ page, context, baseURL }) => {
  const session = await page.request.post('/api/teacher-session', { headers: apiHeaders(baseURL), data: {} })
  expect(session.ok()).toBeTruthy()
  const id = 'ab123456-0000-4000-8000-000000000013'
  await page.route('**/api/lessons/' + id, route => route.fulfill({
    json: { id, revision: 1, draft: { name: 'Bài đã lưu', note: '', cards: [] } },
  }))
  await page.goto('/lessons/' + id)
  const draft = page.getByRole('textbox', { name: /Tên bài/ })
  await draft.fill('Bản soạn còn mở')
  await context.setOffline(true)
  const prompt = page.waitForEvent('dialog')
  const home = page.locator('header a.brand').click()
  const confirmation = await prompt
  expect(confirmation.message()).toContain('thay đổi chưa lưu')
  await confirmation.dismiss()
  await home
  await expect(draft).toHaveValue('Bản soạn còn mở')
})

test('logo falls back from custom to local to text, then restores custom on reconnect', async ({ page, context }) => {
  await page.route('**/api/website-settings', route => route.fulfill({ json: {
    name: 'Lớp của cô', welcome: 'Xin chào', logoUrl: '/api/website-settings/logo?v=test', palette: 'GARDEN', theme: 'DEFAULT',
  } }))
  let localAvailable = true
  let customAvailable = false
  await page.route('**/art/brand/meyu-icon.webp', route => localAvailable ? route.fallback() : route.abort('failed'))
  await page.route('**/api/website-settings/logo?*', route => customAvailable ? route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44"><rect width="44" height="44" fill="green"/></svg>',
  }) : route.abort('failed'))
  await page.goto('/')
  const brand = page.locator('header .brand-mark')
  await expect(page.locator('header .brand-name')).toHaveText('Lớp của cô')
  await expect(brand.locator('img')).toHaveAttribute('src', '/art/brand/meyu-icon.webp')
  localAvailable = false
  await page.reload()
  await expect(brand.locator('.brand-mark-fallback')).toHaveText('M')
  await expect(brand.locator('img')).toHaveCount(0)
  customAvailable = true
  await context.setOffline(true)
  await context.setOffline(false)
  await expect(brand).toHaveAttribute('data-custom', 'true')
  await expect.poll(() => brand.locator('img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0)
})

for (const [url, api, pageTitle] of [
  ['/lessons', '/api/lessons', 'Thư viện bài học'],
  ['/lessons?view=curricula', '/api/curricula', 'Giáo trình'],
  ['/website-settings', '/api/website-settings/manage', 'Cài đặt website'],
]) {
  test(pageTitle + ' retries a failed read without reloading the page', async ({ page, baseURL }) => {
    const session = await page.request.post('/api/teacher-session', { headers: apiHeaders(baseURL), data: {} })
    expect(session.ok()).toBeTruthy()
    let reads = 0
    let documents = 0
    page.on('request', request => { if (request.resourceType() === 'document') documents++ })
    await page.route('**' + api, route => {
      reads++
      return reads === 1 ? route.fulfill({ status: 503, body: '<html>Unavailable</html>' }) : route.fallback()
    })
    await page.goto(url)
    const error = page.getByRole('region', { name: 'MeYu chưa tải được nội dung' })
    await expect(error).toBeVisible()
    const retry = button(error, 'Thử tải lại')
    const bounds = await retry.boundingBox()
    expect(bounds.width).toBeLessThan(250)
    await retry.evaluate(element => { element.click(); element.click() })
    await expect(error).toHaveCount(0)
    await expect(page.getByRole('heading', { name: pageTitle, exact: true })).toBeVisible()
    expect(reads).toBe(2)
    expect(documents).toBe(1)
  })
}

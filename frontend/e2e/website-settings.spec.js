import { expect, test } from '@playwright/test'
import { BRAND_ICON, BRAND_NAME } from '../src/brand.js'

const manage = '/api/website-settings/manage'

test('website settings preserve drafts and reset only the active group', async ({ page, request, baseURL }) => {
  const headers = { Origin: baseURL }
  const post = (path, data) => page.request.post(manage + path, { headers, data })
  const save = page.getByRole('button', { name: 'Lưu thay đổi', exact: true })
  const identity = page.getByRole('tab', { name: 'Cá nhân hóa' })
  const general = page.getByRole('tab', { name: 'Tổng quan' })
  const appearance = page.getByRole('tab', { name: 'Giao diện' })
  const name = page.getByLabel('Tên website')
  const motion = page.getByLabel('Giảm hiệu ứng chuyển động')
  const preview = page.locator('.theme-preview')
  const reset = page.getByRole('button', { name: 'Khôi phục mặc định' })
  try {
    expect((await request.get(manage)).status()).toBe(403)
    expect((await request.post(manage + '/reset', { headers, data: { group: 'appearance' } })).status()).toBe(403)
    await page.goto('/website-settings')
    await expect(save).toBeDisabled()
    await appearance.focus()
    await appearance.press('ArrowRight')
    await expect(identity).toBeFocused()
    await page.getByLabel('Lời chào ở trang chủ').fill('Học vui cùng cô!')
    await general.click()
    await name.fill('Bàn học của cô Mai')
    await appearance.click()
    await page.getByRole('button', { name: 'Xanh biển', exact: true }).click()
    await motion.check()
    await expect(preview).toHaveAttribute('data-website-palette', 'SKY')
    await expect(preview).toHaveAttribute('data-reduce-motion', 'true')
    await expect(page.locator('html')).toHaveAttribute('data-website-palette', 'GARDEN')
    await expect(preview.getByText('Bàn học của cô Mai')).toBeVisible()
    await page.getByRole('button', { name: 'Màn hình cô' }).click()
    await expect(preview.getByText('Hiện đáp án')).toBeVisible()
    await page.getByRole('button', { name: 'Màn hình bé' }).click()
    await expect(preview.getByText('Chưa đúng')).toBeVisible()

    const navigationPrompt = page.waitForEvent('dialog')
    const leave = page.evaluate(() => document.querySelector('a[href="/"]').click())
    const warning = await navigationPrompt
    expect(warning.message()).toContain('chưa lưu')
    await warning.dismiss()
    await leave
    await expect(page).toHaveURL(/\/website-settings$/)

    let attempts = 0
    await page.route('**/manage/appearance', route => {
      attempts++
      return route.continue()
    })
    await save.evaluate(button => { button.click(); button.click() })
    await expect(page.getByRole('status')).toHaveText('Đã lưu thay đổi')
    expect(attempts).toBe(1)
    await expect(page.locator('html')).toHaveAttribute('data-website-palette', 'SKY')
    await general.click()
    await expect(name).toHaveValue('Bàn học của cô Mai')
    await save.click()
    await expect(page.getByRole('status')).toHaveText('Đã lưu thay đổi')
    await identity.click()
    await expect(page.getByLabel('Lời chào ở trang chủ')).toHaveValue('Học vui cùng cô!')

    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 32
      canvas.height = 16
      canvas.getContext('2d').fillRect(0, 0, 8, 8)
      return canvas.toDataURL().split(',')[1]
    })
    await page.getByLabel('Logo website').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
    const logo = page.locator('.website-preview img')
    await expect(logo).toHaveAttribute('src', /\/manage\/logos\//)
    const uploaded = await logo.getAttribute('src')
    await page.getByLabel('Logo website').setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('invalid') })
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(logo).toHaveAttribute('src', uploaded)
    await save.click()
    await expect(page.getByRole('status')).toHaveText('Đã lưu thay đổi')
    await page.reload()
    await expect(motion).toBeChecked()
    await general.click()
    await expect(name).toHaveValue('Bàn học của cô Mai')
    await identity.click()

    await page.getByRole('button', { name: 'Dùng logo mặc định' }).click()
    await expect(logo).toHaveAttribute('src', BRAND_ICON)
    await page.getByRole('button', { name: 'Hủy thay đổi' }).click()
    await expect(logo).toHaveAttribute('src', uploaded)
    await expect(save).toBeDisabled()
    page.once('dialog', dialog => dialog.dismiss())
    await reset.click()
    await expect(logo).toHaveAttribute('src', uploaded)
    page.once('dialog', dialog => dialog.accept())
    await reset.click()
    await expect(logo).toHaveAttribute('src', BRAND_ICON)
    await expect(page.getByRole('status')).toHaveText('Đã khôi phục mặc định')
    await general.click()
    await expect(name).toHaveValue('Bàn học của cô Mai')
    page.once('dialog', dialog => dialog.accept())
    await reset.click()
    await expect(name).toHaveValue(BRAND_NAME)
    await expect(page.getByRole('status')).toHaveText('Đã khôi phục mặc định')
    await appearance.click()
    await expect(motion).toBeChecked()
    page.once('dialog', dialog => dialog.accept())
    await reset.click()
    await expect(motion).not.toBeChecked()
    expect((await page.request.get(uploaded)).ok()).toBe(true)
    await page.getByRole('link', { name: 'Trò chơi', exact: true }).click()
    await expect(page.getByRole('link', { name: /Điền chữ còn thiếu/ })).toBeVisible()
  } finally {
    await post('/reset', { group: 'appearance' })
    await post('/reset', { group: 'identity' })
  }
})

test('settings center fits desktop viewports and browser defaults are used by new preparations', async ({ page, baseURL }) => {
  const save = page.getByRole('button', { name: 'Lưu thay đổi', exact: true })
  const tab = name => page.getByRole('tab', { name, exact: true })
  await page.goto('/website-settings')
  await expect(tab('Giao diện')).toBeVisible()
  for (const [width, height] of [[1280, 720], [1366, 768], [1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height })
    expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([width, height])
    const bounds = await save.boundingBox()
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(height)
    expect((await page.locator('.settings-workspace').boundingBox()).width).toBeGreaterThan(1100)
    expect(await page.locator('.theme-choice').evaluateAll(cards => new Set(cards.map(card => card.offsetTop)).size)).toBe(1)
  }
  await page.setViewportSize({ width: 360, height: 780 })
  await page.getByRole('button', { name: 'Thu gọn', exact: true }).click()
  await expect(page.locator('.theme-preview')).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)

  await tab('Tổng quan').click()
  const website = page.getByLabel('Tên website', { exact: true })
  await website.fill(' ')
  await expect(save).toBeDisabled()
  await page.getByRole('button', { name: 'Hủy thay đổi' }).click()
  await page.getByLabel('Tên giáo viên mặc định').fill('Chloe')
  await page.getByLabel('Hình thức dạy mặc định').selectOption('true')
  await save.click()
  await expect(page.getByRole('status')).toHaveText('Đã lưu thay đổi')
  await tab('Âm thanh').click()
  await page.getByLabel('Âm thanh vòng quay và phần thưởng').uncheck()
  await page.getByLabel('Hiệu ứng phần thưởng').selectOption('off')
  await save.click()
  await expect(page.getByRole('status')).toHaveText('Đã lưu thay đổi')
  await page.reload()
  await tab('Âm thanh').click()
  await expect(page.getByLabel('Âm thanh vòng quay và phần thưởng')).not.toBeChecked()
  await expect(page.getByLabel('Hiệu ứng phần thưởng')).toHaveValue('off')
  await page.goto('/lessons?view=games&game=LUCKY_WHEEL')
  await expect(page.getByRole('button', { name: 'Âm thanh vòng quay' })).toHaveAttribute('aria-pressed', 'false')

  const lesson = await page.request.post('/api/lessons', { headers: { Origin: baseURL }, data: {
    name: 'Bài thử cấu hình', cards: ['cat', 'dog', 'fish'].map(word => ({ word, meaning: word })),
  } })
  expect(lesson.ok()).toBe(true)
  await page.goto('/lessons?view=study&source=lessons&game=MEANING_WORD&configure=1&saved=' + (await lesson.json()).id)
  await expect(page.getByLabel('Tên giáo viên', { exact: true })).toHaveValue('Mai')
  await expect(page.getByRole('radio', { name: 'Một cô – một bé' })).toBeChecked()
})

test('audio diagnostics run independently in two teacher browser sessions', async ({ browser, baseURL }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()])
  try {
    for (const context of contexts) {
      const page = await context.newPage()
      await page.addInitScript(() => {
        const engine = new EventTarget()
        engine.getVoices = () => []
        engine.cancel = () => {}
        engine.speak = utterance => {
          if (!navigator.userActivation.isActive || utterance.lang !== 'en-US') utterance.onerror({ error: 'not-allowed' })
          else utterance.onend()
        }
        Object.defineProperty(window, 'speechSynthesis', { value: engine })
        window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text } }
      })
      expect((await page.request.post(baseURL + '/api/teacher-session', { headers: { Origin: baseURL }, data: {} })).ok()).toBeTruthy()
      await page.goto(baseURL + '/website-settings')
      await page.getByRole('tab', { name: 'Âm thanh', exact: true }).click()
      await page.getByRole('button', { name: 'Phát âm thử Hello' }).click()
      await expect(page.getByText('Đã phát âm Hello.')).toBeVisible()
      await page.getByRole('button', { name: 'Nghe thử hiệu ứng đúng' }).click()
      await expect(page.getByText('Đã phát hiệu ứng đúng.')).toBeVisible()
      await page.getByRole('button', { name: 'Nghe thử hiệu ứng sai' }).click()
      await expect(page.getByText('Đã phát hiệu ứng sai.')).toBeVisible()
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
})

import { expect, test } from '@playwright/test'
import { BRAND_ICON, BRAND_NAME } from '../src/brand.js'
import { nameChild } from './room-entry.js'
import { apiHeaders, generationPost } from './storage-generation.js'

const manage = '/api/website-settings/manage'

test('website settings preserve drafts and reset only the active group', async ({ page, request, baseURL }) => {
  const headers = apiHeaders(baseURL)
  const send = generationPost(page.request, baseURL)
  const post = (path, data) => send(manage + path, data)
  const save = page.getByRole('button', { name: 'Lưu thay đổi', exact: true })
  const identity = page.getByRole('tab', { name: 'Thương hiệu' })
  const sound = page.getByRole('tab', { name: 'Âm thanh' })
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
    await appearance.press('ArrowLeft')
    await expect(identity).toBeFocused()
    await page.getByLabel('Lời chào ở trang chủ').fill('Học vui cùng cô!')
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
    await page.getByRole('button', { name: 'Đang chơi' }).click()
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
    await identity.click()
    await expect(page).toHaveURL(/\?tab=brand$/)
    await expect(name).toHaveValue('Bàn học của cô Mai')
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
    await expect(identity).toHaveAttribute('aria-selected', 'true')
    await expect(name).toHaveValue('Bàn học của cô Mai')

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
    await expect(name).toHaveValue(BRAND_NAME)
    await sound.click()
    await page.getByLabel('Nhạc nền trò chơi').uncheck()
    await save.click()
    await expect(page.getByRole('status')).toHaveText('Đã lưu thay đổi')
    page.once('dialog', dialog => dialog.accept())
    await reset.click()
    await expect(page.getByLabel('Nhạc nền trò chơi')).toBeChecked()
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
    await post('/reset', { group: 'sound' })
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
    const pane = page.locator('.website-settings-content')
    expect(await pane.evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(0)
    expect(await page.locator('.theme-choice').evaluateAll(cards => new Set(cards.map(card => card.offsetTop)).size)).toBe(1)
  }
  await page.setViewportSize({ width: 360, height: 780 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)

  await tab('Thương hiệu').click()
  const website = page.getByLabel('Tên website', { exact: true })
  await website.fill(' ')
  await expect(save).toBeDisabled()
  await expect(website).toHaveAttribute('aria-invalid', 'true')
  await expect(website).toHaveAccessibleDescription('Cô nhập tên website để lưu.')
  await page.getByRole('button', { name: 'Hủy thay đổi' }).click()
  await expect(website).toHaveAttribute('aria-invalid', 'false')
  await tab('Lớp học').click()
  await expect(page.getByLabel('Hình thức dạy mặc định')).toHaveValue('true')
  await page.getByLabel('Hình thức dạy mặc định').selectOption('false')
  await save.click()
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Khôi phục mặc định: Lớp học' }).click()
  await expect(page.getByLabel('Hình thức dạy mặc định')).toHaveValue('true')
  await page.getByLabel('Tên giáo viên mặc định').fill('Chloe')
  await save.click()
  await expect(page.getByRole('status')).toHaveText('Đã lưu thay đổi')
  await tab('Âm thanh').click()
  await page.getByLabel('Âm thanh vòng quay và phần thưởng').uncheck()
  await page.getByLabel('Hiệu ứng phần thưởng').selectOption('OFF')
  await save.click()
  await expect(page.getByRole('status')).toHaveText('Đã lưu thay đổi')
  await page.reload()
  await tab('Âm thanh').click()
  await expect(page.getByLabel('Âm thanh vòng quay và phần thưởng')).not.toBeChecked()
  await expect(page.getByLabel('Hiệu ứng phần thưởng')).toHaveValue('OFF')
  await page.goto('/lessons?view=games&game=LUCKY_WHEEL')
  await expect(page.locator('.wheel-face').first()).toBeVisible()
  await expect(page.locator('.wheel-sound')).toHaveCount(0)

  const post = generationPost(page.request, baseURL)
  expect((await post(manage + '/reset', { group: 'sound' })).ok()).toBe(true)
  const lesson = await post('/api/lessons', {
    name: 'Bài thử cấu hình', cards: ['cat', 'dog', 'fish'].map(word => ({ word, meaning: word })),
  })
  expect(lesson.ok()).toBe(true)
  await page.goto('/lessons?view=study&source=lessons&game=MEANING_WORD&configure=1&saved=' + (await lesson.json()).id)
  await expect(page.getByLabel('Tên giáo viên', { exact: true })).toHaveValue('Chloe')
  await expect(page.locator('.room-format strong')).toHaveText('Lớp 1–1')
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
      expect((await page.request.post(baseURL + '/api/teacher-session', { headers: apiHeaders(baseURL), data: {} })).ok()).toBeTruthy()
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

test('a pupil gets the sound chosen for the room and cannot turn it off', async ({ page: teacher, browser, baseURL }) => {
  const post = generationPost(teacher.request, baseURL)
  const child = await browser.newPage()
  try {
    expect((await post('/api/teacher-session', {})).ok()).toBe(true)
    const wheelRoom = async () => {
      const lesson = await (await post('/api/lessons', { name: 'Sound', cards: ['cat', 'dog', 'fish', 'duck'].map(word => ({ word, meaning: word })) })).json()
      const opened = await post('/api/lessons/' + lesson.id + '/rooms', { teacherName: 'Mai', mode: 'LUCKY_WHEEL', choiceCount: 2, oneToOne: true,
        wheel: { mode: 'WORD_CHALLENGE', permission: 'TEACHER', size: 4, acceptFewer: true, prompt: 'Can you read it?' } })
      expect(opened.status()).toBe(201)
      return (await opened.json()).room
    }
    const quiet = { effects: false, music: false, rewardMotion: 'LIGHT' }
    const before = await wheelRoom()
    expect((await post(manage + '/sound', quiet)).ok()).toBe(true)
    expect((await teacher.request.post(manage + '/sound', { headers: { Origin: baseURL }, data: quiet })).status()).toBe(409)
    const after = await wheelRoom()
    expect(before.sound).toEqual({ effects: true, music: true, rewardMotion: 'FULL' })
    expect(after.sound).toEqual(quiet)
    for (const room of [before, after]) {
      const joined = child.waitForResponse(response => response.url().includes('/api/rooms/' + room.code) && response.request().method() === 'POST' && response.ok())
      await child.goto(baseURL + '/join/' + room.code)
      await nameChild(child, 'An')
      await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
      expect((await (await joined).json()).room.sound).toEqual(room.sound)
      expect((await post('/api/rooms/' + room.code + '/commands', { command: 'START', gameId: room.gameId })).ok()).toBe(true)
      await expect(child.locator('.wheel-face').first()).toBeVisible()
      await expect(child.locator('.wheel-sound')).toHaveCount(0)
      await teacher.goto('/teacher/' + room.code)
      await expect(teacher.locator('.wheel-face').first()).toBeVisible()
      await expect(teacher.locator('.wheel-sound')).toHaveCount(room.sound.effects ? 1 : 0)
    }
    expect((await child.request.post(baseURL + manage + '/sound', { headers: apiHeaders(baseURL), data: quiet })).status()).toBe(403)
  } finally {
    await post(manage + '/reset', { group: 'sound' })
    await child.close()
  }
})

test('the saved theme appears after the server recovers from a failed first read', async ({ page }) => {
  let reads = 0
  await page.route('**/api/website-settings', async route => {
    if (++reads <= 2) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"code":"BACKUP_BUSY"}' })
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ name: 'Meyu', welcome: 'Hi', logoUrl: null,
      palette: 'CHRISTMAS', theme: 'CHRISTMAS', reduceMotion: false, sound: { effects: true, music: true, rewardMotion: 'FULL' } }) })
  })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-website-palette', 'GARDEN')
  await expect(page.locator('html')).toHaveAttribute('data-website-palette', 'CHRISTMAS', { timeout: 15_000 })
})

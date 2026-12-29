import { expect, test } from '@playwright/test'
import { apiHeaders } from './storage-generation.js'

test('shared teacher controls keep keyboard focus, disabled actions and compact menus', async ({ page, baseURL }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/website-settings')
  const save = page.getByRole('button', { name: 'Lưu thay đổi', exact: true })
  await expect(save).toBeDisabled()
  await page.getByRole('tab', { name: 'Thương hiệu' }).click()
  const name = page.getByLabel('Tên website')
  await name.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(name).toBeFocused()
  await expect(name).toHaveCSS('outline-style', 'solid')
  await expect(name).toHaveCSS('border-radius', '12px')
  await expect(save).toHaveCSS('border-radius', '12px')
  await expect(save).toHaveCSS('font-weight', '800')

  const lessons = ['UX2.1 Shapes', 'UX2.1 Colors'].map((name, index) => ({ id: 'ux21-' + index, name, cardCount: 4 }))
  await page.route('**/api/lessons', route => route.fulfill({ json: lessons }))
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/lessons')
    const trigger = page.getByRole('button', { name: 'Thao tác bài UX2.1 Shapes' })
    await trigger.press('Enter')
    const menu = page.getByRole('group', { name: 'Thao tác bài UX2.1 Shapes' })
    await expect(menu).toBeVisible()
    const find = menu.getByRole('link', { name: 'Chơi Tìm đồ vật' })
    await expect(find).toBeInViewport({ ratio: 1 })
    await expect(find).toHaveCSS('min-block-size', '44px')
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(trigger).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  expect(errors).toEqual([])
})

test('the Word Race preview keeps its student controls and advances after a correct answer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/lessons?view=games&game=WORD_RACE')
  const cloud = page.getByRole('button', { name: 'Cloud', exact: true })
  const progress = page.getByRole('progressbar', { name: 'Tiến độ đường đua' })
  await expect(cloud).toBeDisabled()
  expect(await cloud.evaluate(button => button.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
  await page.getByRole('button', { name: 'Xuất phát' }).click()
  await expect(cloud).toBeEnabled({ timeout: 12_000 })
  await cloud.click()
  await expect(progress).not.toHaveAttribute('aria-valuenow', '0')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  expect(errors).toEqual([])
})

test('Adventure steering keeps its student touch size in a live room', async ({ page: teacher, browser, baseURL }) => {
  const headers = apiHeaders(baseURL)
  const child = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  child.on('pageerror', error => errors.push(error.message))
  async function post(page, url, data) {
    const response = await page.request.post(url, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    return response.json()
  }
  try {
    await post(teacher, '/api/teacher-session', {})
    const catalog = await teacher.request.get('/api/lessons')
    const generation = catalog.headers()['x-storage-generation']
    expect(generation).toBeTruthy()
    headers['X-Storage-Generation'] = generation
    const lesson = await post(teacher, '/api/lessons', { name: 'UX2.1 Adventure', cards: [
      { word: 'cloud', meaning: 'đám mây', picture: { kind: 'EMOJI', value: '☁️' } },
      { word: 'sun', meaning: 'mặt trời', picture: { kind: 'EMOJI', value: '☀️' } },
      { word: 'tree', meaning: 'cái cây', picture: { kind: 'EMOJI', value: '🌳' } },
      { word: 'flower', meaning: 'bông hoa', picture: { kind: 'EMOJI', value: '🌼' } },
      { word: 'apple', meaning: 'quả táo', picture: { kind: 'EMOJI', value: '🍎' } },
    ] })
    const { room } = await post(teacher, '/api/lessons/' + lesson.id + '/rooms', {
      mode: 'WORD_RACE', choiceCount: 3, raceSettings: { gameplay: 'ADVENTURE', mode: 'MIXED' }, raceQuestions: 5,
    })
    await post(child, baseURL + '/api/rooms/' + room.code + '/join', { avatar: 'rabbit', name: 'An' })
    await child.goto(baseURL + '/join/' + room.code)
    await teacher.goto('/teacher/' + room.code)
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    const left = child.getByRole('button', { name: 'Trái', exact: true })
    const right = child.getByRole('button', { name: 'Phải', exact: true })
    await expect(left).toBeEnabled({ timeout: 15_000 })
    await expect(right).toBeInViewport({ ratio: 1 })
    expect(await left.evaluate(button => button.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    for (const [width, height] of [[390, 844], [740, 360], [1280, 720]]) {
      await child.setViewportSize({ width, height })
      await expect.poll(() => child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      await expect.poll(() => child.locator('.adventure-road').evaluate(road => road.getBoundingClientRect().height)).toBeGreaterThanOrEqual(80)
      await right.scrollIntoViewIfNeeded()
      await expect(right).toBeInViewport({ ratio: .99 })
      expect(await left.evaluate(button => button.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    }
    await left.click()
    await expect(left).toBeDisabled()
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280)

    await teacher.getByRole('button', { name: 'Ghé trạm ngay', exact: true }).click()
    const answers = child.locator('.adventure-question .wr-answers button')
    await expect(answers.first()).toBeVisible({ timeout: 15_000 })
    const publish = teacher.getByRole('button', { name: 'Công bố đáp án', exact: true })
    const confirm = teacher.getByRole('dialog', { name: 'Hiện đáp án ngay?' })
    await publish.click()
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: 'Chờ thêm' }).click()
    await expect(child.locator('.wr-answers [data-correct]')).toHaveCount(0)
    await answers.first().click()
    await expect(answers.first()).toHaveAttribute('aria-pressed', 'true')
    await expect(child.locator('.wr-answers :is([data-student-answer-cue], .student-answer-mark)')).toHaveCount(0)
    await expect(teacher.getByText('Bé chưa chọn đáp án', { exact: true })).toHaveCount(0)
    await publish.click()
    await expect(child.locator('.wr-answers [data-correct]')).toHaveCount(1)
    expect(errors).toEqual([])
  } finally {
    await child.close()
  }
})

test('Missing Letters accepts a touch choice and Lucky Wheel still spins in their previews', async ({ page }) => {
  await page.goto('/lessons?view=games&game=MISSING_LETTERS')
  const letter = page.getByRole('button', { name: 'P', exact: true })
  expect(await letter.evaluate(button => button.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
  await letter.click()
  await expect(page.locator('.letter-blank[data-filled]')).toHaveText('P')
  await page.getByRole('button', { name: 'Màn hình cô', exact: true }).click()
  await page.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
  await expect(page.getByText('Bé điền đúng.', { exact: true })).toBeVisible()

  await page.goto('/lessons?view=games&game=LUCKY_WHEEL')
  await page.getByRole('button', { name: 'Chọn bé mẫu', exact: true }).click()
  const spin = page.getByRole('button', { name: 'Quay vòng quay', exact: true })
  await spin.click()
  await expect(page.locator('.wheel-face')).toBeVisible()
  await expect(spin).toBeHidden()
  await expect(page.getByRole('button', { name: 'Bé trả lời đúng', exact: true })).toBeEnabled()
})

test('local palette previews and backup confirmations retain distinct styles and native behavior', async ({ page }) => {
  await page.route('**/api/admin/backup/cloud/status', route => route.fulfill({ json: {
    configuration: 'READY', state: 'READY', busy: false, connection: 'CONNECTED', quota: { usage: 95, limit: 100, available: 5 },
    history: [{ id: 'test', name: 'Class backup.zip', bytes: 100, createdAt: '2026-12-01T00:00:00Z' }],
  } }))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/website-settings')
  const preview = page.locator('.theme-preview')
  await page.getByRole('button', { name: 'Màn hình cô', exact: true }).click()
  await expect(preview).toHaveAttribute('data-website-palette', 'GARDEN')
  const example = preview.locator('.button.primary')
  await expect(example).toHaveCSS('background-color', 'rgb(40, 86, 65)')
  await page.getByRole('button', { name: 'Xanh bạc hà' }).click()
  await expect(example).toHaveCSS('background-color', 'rgb(23, 96, 82)')
  await page.getByRole('button', { name: 'Vàng ấm' }).click()
  await expect(example).toHaveCSS('background-color', 'rgb(116, 80, 21)')
  await expect(page.locator('html')).toHaveAttribute('data-website-palette', 'GARDEN')
  await expect.poll(async () => parseFloat(await example.evaluate(button => getComputedStyle(button).transitionDuration)))
    .toBeLessThan(.001)
  for (const [label, theme, palette] of [
    ['Tết', 'TET', 'TET'], ['Trung Thu', 'MID_AUTUMN', 'MOON'],
    ['Halloween dễ thương', 'HALLOWEEN', 'PUMPKIN'], ['Giáng sinh', 'CHRISTMAS', 'CHRISTMAS'],
  ]) {
    await page.getByRole('button', { name: label, exact: true }).click()
    await expect(preview).toHaveAttribute('data-room-theme', theme)
    await expect(preview).toHaveAttribute('data-website-palette', palette)
    await expect(preview.locator('.theme-motifs use')).toHaveCount(3)
  }
  await page.getByRole('tab', { name: 'Sao lưu' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Đã kết nối' })).toHaveAttribute('data-tone', 'success')
  await expect(page.getByRole('status').filter({ hasText: '95%' })).toHaveAttribute('data-tone', 'danger')
  const remove = page.getByRole('button', { name: 'Xóa vĩnh viễn', exact: true })
  await remove.click()
  const dialog = page.getByRole('dialog', { name: 'Xóa vĩnh viễn bản sao lưu?' })
  await expect(dialog).toHaveCSS('border-radius', '16px')
  const confirm = dialog.getByRole('button', { name: 'Xóa vĩnh viễn' })
  await expect(confirm).toBeDisabled()
  await dialog.getByRole('checkbox').check()
  await expect(confirm).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(remove).toBeFocused()
})

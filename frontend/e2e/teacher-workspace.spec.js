import { expect, test } from '@playwright/test'
import { pictureAction } from './editor.js'
import { inviteLink, nameChild, roomOptions, tryOut } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

const row = (fields, lessons = []) => ({ fields, lessons })
const words = ['apple', 'banana', 'carrot', 'duck', 'eagle', 'flower', 'goat', 'hat', 'ice', 'jacket',
  'kite', 'lemon', 'moon', 'nest', 'orange', 'pencil', 'queen', 'rabbit', 'sun', 'tree', 'umbrella', 'van',
  'water', 'box', 'yellow', 'zebra', 'cloud', 'train', 'shell']

async function studyData(page, baseURL, teaching = false, imageKey) {
  const headers = apiHeaders(baseURL)
  const units = Array.from({ length: 16 }, (_, index) => row({
    unit_code: 'u' + (index + 1), unit_number: String(index + 1), title: index ? 'Chủ đề ' + (index + 1) : 'Khởi động',
    unit_type: index ? 'STANDARD' : 'STARTER', sort_order: String(index + 1), topic: index ? '' : 'Từ quen thuộc',
    ...(index === 0 && imageKey ? { image_key: imageKey } : {}),
  }))
  const context = { revision: 0, info: row({
    curriculum_code: teaching ? 'workspace-study' : imageKey ? 'workspace-portrait' : 'workspace-course',
    title: teaching ? 'Teaching Steps' : imageKey ? 'Portrait English' : 'English Steps', edition: 'Bản 2', level: 'Starter' }),
    tables: {
      Units: units,
      Lessons: ['Bài đầu', 'Bài sau'].map((title, index) => row({
        lesson_code: 'study-' + index, unit_code: 'u1', title, lesson_type: 'WORDS', sort_order: String(index + 1),
      })),
      Vocabulary: words.map((word, index) => row({ vocabulary_code: 'v' + index, word, meaning: 'Từ ' + (index + 1),
        ...(word === 'umbrella' && imageKey ? { image_key: imageKey, read_prompt: 'Touch the umbrella.' } : {}) },
        [index < 15 ? 'study-0' : 'study-1'])),
    },
  }
  expect((await page.request.post('/api/curricula', { headers, data: context })).ok()).toBe(true)
  if (!teaching && !imageKey) expect((await page.request.post('/api/curricula', { headers, data: { revision: 0,
    info: row({ curriculum_code: 'workspace-extra', title: 'Another English Level', level: 'Level 2' }), tables: {},
  } })).ok()).toBe(true)
  if (teaching) expect((await page.request.post('/api/lessons', { headers, data: { name: 'Bài của Mai', cards: [
    { word: 'apple', picture: { kind: 'EMOJI', value: '🍎' } },
    { word: 'pear', picture: { kind: 'EMOJI', value: '🍐' } },
  ] } })).ok()).toBe(true)
}

test('teacher workspace keeps management separate and fits 16 units and 29 compact vocabulary rows', async ({ page, baseURL }) => {
  await page.goto('/lessons?view=curricula')
  await expect(page.getByRole('button', { name: 'Tạo giáo trình' })).toBeEnabled()
  await studyData(page, baseURL)
  await page.goto('/')
  const home = page.getByRole('navigation', { name: 'Khu giáo viên' })
  await expect(home.getByRole('link')).toHaveCount(5)
  await home.getByRole('link', { name: 'Giáo trình', exact: true }).click()
  await page.getByLabel('Tìm giáo trình, chủ đề').fill('english')
  await expect(page.locator('.curriculum-card')).toHaveCount(2)
  await page.getByLabel('Cấp độ').selectOption('Starter')
  await expect(page.locator('.curriculum-card')).toHaveCount(1)
  await page.getByRole('link', { name: 'Mở giáo trình English Steps' }).click()
  await expect(page.locator('.curriculum-card')).toHaveCount(16)
  await expect(page.getByRole('button', { name: 'Thêm chủ đề', exact: true })).toBeVisible()
  await page.getByLabel('Tìm chủ đề', { exact: true }).fill('Unit 2')
  await expect(page.locator('.unit-item')).toHaveCount(1)
  await expect(page.getByText('1/16 chủ đề')).toBeVisible()
  await page.getByLabel('Tìm chủ đề', { exact: true }).fill('khong-ton-tai')
  await expect(page.getByText('Không tìm thấy chủ đề phù hợp')).toBeVisible()
  await page.getByRole('button', { name: 'Xóa từ khóa' }).click()
  await page.getByLabel('Sắp xếp').selectOption('number-desc')
  await expect(page.locator('.unit-open').first()).toHaveAccessibleName('Mở chủ đề Chủ đề 16')
  await page.getByLabel('Sắp xếp').selectOption('number-asc')
  await page.getByLabel('Kiểu hiển thị').selectOption('list')
  await page.reload()
  await expect(page.locator('.unit-items')).toHaveAttribute('data-unit-view', 'list')
  await page.getByLabel('Kiểu hiển thị').selectOption('grid')
  await expect(page.getByRole('button', { name: /Đưa lên|Đưa xuống/ })).toHaveCount(0)
  for (const [width, columns] of [[1280, 4], [800, 3], [360, 1]]) {
    await page.setViewportSize({ width, height: 760 })
    await expect.poll(() => page.locator('.curriculum-cards').evaluate(grid =>
      getComputedStyle(grid).gridTemplateColumns.split(' ').length)).toBe(columns)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await page.getByRole('link', { name: 'Mở chủ đề Chủ đề 2' }).click()
  const path = page.getByRole('navigation', { name: 'Đường dẫn giáo trình' })
  await path.getByRole('link', { name: 'English Steps' }).click()
  await page.getByRole('link', { name: 'Mở chủ đề Khởi động' }).click()
  await page.getByRole('button', { name: 'Từ vựng', exact: true }).click()
  await expect(page.locator('.curriculum-content-row')).toHaveCount(29)
  await expect(page.getByRole('button', { name: 'Chọn trò chơi' })).toHaveCount(0)
  await page.getByLabel('Tìm từ vựng').fill('UMBRELLA')
  await expect(page.locator('.curriculum-content-row')).toHaveCount(1)
  await page.getByLabel('Lọc theo bài học').selectOption({ label: 'Bài đầu' })
  await expect(page.getByText('Không tìm thấy nội dung phù hợp.')).toBeVisible()
  await page.getByLabel('Tìm từ vựng').clear()
  await expect(page.locator('.curriculum-content-row')).toHaveCount(15)
  await page.getByLabel('Lọc theo bài học').selectOption('')
  await expect(page.locator('.curriculum-content-row')).toHaveCount(29)
  const action = page.getByLabel('Thao tác · shell')
  await action.scrollIntoViewIfNeeded()
  await action.click()
  const scroll = await page.evaluate(() => scrollY)
  await page.getByRole('button', { name: 'Sửa · shell', exact: true }).click()
  const drawer = page.getByRole('dialog', { name: 'Chỉnh sửa từ vựng' })
  await expect(drawer).toBeVisible()
  await expect(page.locator('.curriculum-content-row')).toHaveCount(29)
  await drawer.getByLabel('Nghĩa tiếng Việt').fill('Vỏ sò')
  await drawer.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(drawer).toBeHidden()
  await expect(page.getByText('Vỏ sò', { exact: true })).toBeVisible()
  await expect(action).toBeFocused()
  expect(Math.abs(await page.evaluate(() => scrollY) - scroll)).toBeLessThan(4)
})

test('wide covers keep Unit menus clickable and teachers can save lessons without rooms', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 745, height: 760 })
  await page.goto('/lessons?view=curricula')
  await expect(page.getByRole('button', { name: 'Tạo giáo trình' })).toBeEnabled()
  const coverImage = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1600
    canvas.height = 120
    const brush = canvas.getContext('2d')
    brush.fillStyle = '#734fa1'
    brush.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL().split(',')[1]
  })
  const upload = await page.request.post('/api/curricula/images', { headers: apiHeaders(baseURL), multipart: {
    name: 'Ảnh bìa ngang', image: { name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(coverImage, 'base64') },
  } })
  expect(upload.ok()).toBe(true)
  const asset = await upload.json()
  await studyData(page, baseURL, false, asset.key)
  await page.reload()
  await page.getByRole('link', { name: 'Mở giáo trình Portrait English' }).click()
  const card = page.locator('.curriculum-card').filter({ has: page.getByRole('link', { name: 'Mở chủ đề Khởi động' }) })
  const cover = card.locator('.unit-cover img')
  await expect.poll(() => cover.evaluate(img => img.naturalWidth / img.naturalHeight)).toBeGreaterThan(10)
  const menu = card.getByLabel('Thao tác · Khởi động')
  for (const width of [1051, 741, 461, 360]) {
    await page.setViewportSize({ width, height: 760 })
    await menu.scrollIntoViewIfNeeded()
    expect(await menu.evaluate(button => {
      const box = button.getBoundingClientRect()
      const card = button.closest('.curriculum-card').getBoundingClientRect()
      return box.right < card.right && box.bottom < card.bottom && box.width >= 44 && box.height >= 44 &&
        button.contains(document.elementFromPoint(box.right - 5, box.bottom - 5))
    })).toBe(true)
  }
  await page.setViewportSize({ width: 745, height: 760 })
  await menu.click({ timeout: 5000 })
  const editAction = card.getByRole('button', { name: 'Sửa · Khởi động' })
  await expect.poll(() => editAction.evaluate(button => {
    const box = button.getBoundingClientRect()
    return button.contains(document.elementFromPoint(box.x + box.width / 2, box.bottom - 4))
  })).toBe(true)
  await editAction.click({ timeout: 5000 })
  const editor = page.getByRole('dialog', { name: 'Chỉnh sửa chủ đề' })
  await expect(editor.getByLabel('Tên chủ đề')).toHaveValue('Khởi động')
  await expect(editor.getByLabel('Số chủ đề')).toBeVisible()
  await expect(editor.getByLabel('Chủ điểm')).toBeVisible()
  await expect(editor.getByRole('button', { name: 'Đóng', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 360, height: 760 })
  await editor.getByLabel('Mô tả (không bắt buộc)').fill('Ôn từ trước khi chơi')
  await expect(editor.getByRole('button', { name: 'Thay đổi ảnh', exact: true })).toBeVisible()
  await editor.getByRole('button', { name: 'Chọn từ kho ảnh' }).click()
  const grid = editor.getByRole('group', { name: 'Kho ảnh' })
  await expect(grid.getByRole('button', { name: 'Ảnh bìa ngang' })).toHaveAttribute('aria-pressed', 'true')
  await grid.getByLabel('Tìm ảnh').fill('không có kết quả')
  await expect(grid.getByText('Không tìm thấy ảnh.')).toBeVisible()
  await grid.getByRole('button', { name: 'Hủy', exact: true }).click()
  await expect(editor.getByLabel('Mô tả (không bắt buộc)')).toHaveValue('Ôn từ trước khi chơi')
  await editor.getByRole('button', { name: 'Gỡ ảnh', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await editor.getByRole('button', { name: 'Thêm ảnh', exact: true }).click()
  await (await chooser).setFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: Buffer.from(coverImage, 'base64') })
  await expect(editor.getByRole('button', { name: 'Thay đổi ảnh', exact: true })).toBeEnabled()
  await editor.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click()
  await expect(editor).toBeHidden()
  const book = await (await page.request.get('/api/curricula/workspace-portrait')).json()
  expect(book.tables.Units.find(unit => unit.fields.unit_code === 'u1').fields).toMatchObject({
    unit_number: '1', sort_order: '1', unit_type: 'STARTER', topic: 'Từ quen thuộc',
    description: 'Ôn từ trước khi chơi', image_key: expect.any(String),
  })
  expect(book.tables.Units.find(unit => unit.fields.unit_code === 'u1').fields.image_key).not.toBe(asset.key)
  await menu.click()
  await card.getByRole('button', { name: 'Tạo bài học', exact: true }).click()
  const lessonForm = page.getByRole('dialog', { name: 'Thêm bài học' })
  await expect(lessonForm.getByLabel('Mã chủ đề')).toHaveValue('u1')
  await lessonForm.getByLabel('Tên', { exact: true }).fill('Bài mới trong Unit')
  await lessonForm.getByRole('button', { name: 'Lưu', exact: true }).click()
  await card.getByRole('link', { name: 'Mở chủ đề Khởi động' }).click()
  await expect(page.getByRole('link', { name: 'Bài mới trong Unit' })).toBeVisible()

  const roomRequests = []
  page.on('request', request => {
    if (request.method() === 'POST' && /\/api\/.*\/rooms(?:\/|$)/.test(new URL(request.url()).pathname)) roomRequests.push(request.url())
  })
  await page.getByRole('link', { name: 'Dạy chủ đề này' }).click()
  await page.getByText('Chọn riêng nội dung', { exact: true }).click()
  await page.getByRole('checkbox', { name: 'Chọn tất cả từ vựng' }).uncheck()
  await page.getByRole('checkbox', { name: 'umbrella', exact: true }).check()
  const saved = page.waitForResponse(response => response.request().method() === 'POST' &&
    new URL(response.url()).pathname === '/api/lessons')
  await page.getByRole('button', { name: 'Lưu thành bài học' }).click()
  const response = await saved
  expect(response.status()).toBe(201)
  const lesson = await response.json()
  expect(lesson.draft).toMatchObject({ name: 'Khởi động', cards: [
    { word: 'umbrella', picture: { kind: 'UPLOAD', value: asset.id }, readPrompt: 'Touch the umbrella.' },
  ] })
  await expect(page).toHaveURL(new RegExp('/lessons/' + lesson.id + '$'))
  await pictureAction(page.locator('.lesson-card').first(), 'Chọn từ kho ảnh')
  const library = page.getByRole('group', { name: 'Kho ảnh' })
  await library.getByLabel('Tìm ảnh').fill('Khởi động')
  await library.getByRole('button', { name: 'Khởi động', exact: true }).click()
  await library.getByRole('button', { name: 'Sử dụng ảnh' }).click()
  await page.getByRole('button', { name: 'Lưu bài', exact: true }).click()
  const updated = book.tables.Units.find(unit => unit.fields.unit_code === 'u1').fields.image_key
  const assets = await (await page.request.get('/api/curricula/images')).json()
  const replacement = assets.find(item => item.key === updated)
  await expect.poll(async () => (await (await page.request.get('/api/lessons/' + lesson.id)).json())
    .draft.cards[0].picture.value).toBe(replacement.id)
  expect(roomRequests).toEqual([])
})

test('both teaching sources and an explicit game use the same room setup and retain pupils', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000)
  const child = await browser.newPage()
  try {
    await page.goto('/lessons?view=curricula')
    await expect(page.getByRole('button', { name: 'Tạo giáo trình' })).toBeEnabled()
    await studyData(page, baseURL, true)
    await page.goto('/')
    await page.getByRole('link', { name: 'Bắt đầu buổi học', exact: true }).click()
    await expect(page.getByRole('link', { name: 'Học theo giáo trình', exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Dùng bài học của tôi', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Tạo giáo trình' })).toHaveCount(0)
    await page.getByRole('link', { name: 'Học theo giáo trình', exact: true }).click()
    await page.getByLabel('Tìm giáo trình').fill('steps')
    await page.getByRole('link', { name: /^Teaching Steps/ }).click()
    await page.getByRole('link', { name: /^Khởi động/ }).click()
    await expect(page.getByText('29 mục đã chọn', { exact: true })).toBeVisible()
    await expect(page.getByRole('checkbox', { name: 'Toàn bộ chủ đề' })).toBeChecked()
    await expect(page.getByRole('checkbox', { name: 'Bài đầu' })).toBeChecked()
    await expect(page.getByRole('checkbox', { name: 'Bài sau' })).toBeChecked()
    await page.getByRole('checkbox', { name: 'Bài sau' }).uncheck()
    await expect(page.getByText('15 mục đã chọn', { exact: true })).toBeVisible()
    await page.getByText('Chọn riêng nội dung', { exact: true }).click()
    await page.getByRole('checkbox', { name: 'Chọn tất cả từ vựng' }).uncheck()
    await page.getByRole('checkbox', { name: 'flower', exact: true }).check()
    await expect(page.getByText('1 mục đã chọn', { exact: true })).toBeVisible()
    await expect(page.getByRole('checkbox', { name: 'Bài đầu' })).toHaveJSProperty('indeterminate', true)
    await page.reload()
    await expect(page.getByText('1 mục đã chọn', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Chọn trò chơi', exact: true }).click()
    await page.getByRole('combobox', { name: 'Kiểu chơi' }).selectOption('MISSING_LETTERS')
    await page.getByLabel('Tên giáo viên').fill('Mai')
    await tryOut(page)
    await page.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    const invite = await inviteLink(page)
    const roomApi = invite.replace('/join/', '/api/rooms/')
    await child.goto(invite)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).click()
    const previous = await (await page.request.get(roomApi)).json()

    await page.goBack()
    await page.getByRole('navigation', { name: 'Điều hướng giáo viên' }).getByRole('link', { name: 'Trò chơi', exact: true }).click()
    await expect(page.locator('.workspace-game-grid')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Nhập Excel', exact: true })).toHaveCount(0)
    await page.getByRole('link', { name: /^Điền chữ còn thiếu/ }).click()
    await page.getByRole('link', { name: 'Sử dụng trò chơi' }).click()
    await page.getByRole('link', { name: 'Dùng bài học của tôi' }).click()
    await page.getByLabel('Tìm bài học của tôi').fill('Mai')
    await page.getByRole('link', { name: /^Bài của Mai/ }).click()
    await expect(page.getByRole('combobox', { name: 'Kiểu chơi' })).toHaveValue('MISSING_LETTERS')
    await page.locator('.study-advanced-options > summary').click()
    await roomOptions(page, { intro: false, autoReveal: false })
    await page.getByRole('button', { name: /^Dùng phòng hiện tại/ }).click()
    await expect.poll(async () => (await (await page.request.get(roomApi)).json()).room.gameId).not.toBe(previous.room.gameId)
    const next = await (await page.request.get(roomApi)).json()
    expect(next.players.map(player => player.id)).toEqual(previous.players.map(player => player.id))
    expect(await inviteLink(page)).toBe(invite)
    await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(child.getByRole('region', { name: 'Điền chữ còn thiếu' })).toBeVisible()
  } finally {
    await child.close()
  }
})

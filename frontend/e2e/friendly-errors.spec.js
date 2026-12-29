import { expect, test } from '@playwright/test'
import { nameChild } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const unlock = (page, baseURL) => page.request.post('/api/teacher-session', { headers: apiHeaders(baseURL), data: {} })

test('a lesson catalog retries a safe read after an HTML 503', async ({ page, baseURL }) => {
  expect((await unlock(page, baseURL)).ok()).toBeTruthy()
  let reads = 0
  await page.route('**/api/lessons', route => {
    reads++
    if (reads === 1) return route.fulfill({ status: 503, contentType: 'text/html', body: '<html>Private gateway details</html>' })
    return route.fulfill({ json: [], headers: { 'X-Storage-Generation': 'test-generation' } })
  })
  await page.goto('/lessons?view=manual')
  await expect(page.getByRole('alert')).toContainText('MeYu')
  await expect(page.getByText('Private gateway details')).toHaveCount(0)
  expect(reads).toBe(1)
  await button(page, 'Thử tải lại').click()
  await expect(page.getByText('Bắt đầu bằng một bài học mới.')).toBeVisible()
  expect(reads).toBe(2)
})

test('lesson save preserves the draft after a revision conflict', async ({ page, baseURL }) => {
  expect((await unlock(page, baseURL)).ok()).toBeTruthy()
  const generation = (await page.request.get('/api/lessons')).headers()['x-storage-generation']
  const headers = { Origin: baseURL, 'X-Storage-Generation': generation }
  const created = await page.request.post('/api/lessons', { headers, data: { name: 'Bản gốc', cards: [] } })
  expect(created.ok()).toBeTruthy()
  const saved = await created.json()
  await page.goto('/lessons/' + saved.id)
  const name = page.getByRole('textbox', { name: /Tên bài/ })
  await name.fill('Bản soạn của cô')
  const changed = await page.request.post('/api/lessons/' + saved.id, {
    headers, data: { revision: saved.revision, draft: { ...saved.draft, name: 'Phiên bản mới hơn' } },
  })
  expect(changed.ok()).toBeTruthy()
  await button(page, 'Lưu bài').click()
  await expect(name).toHaveValue('Bản soạn của cô')
  await expect(page.getByRole('link', { name: 'Tải phiên bản mới trong tab khác' })).toHaveAttribute('target', '_blank')
  await expect(button(page, 'Lưu bài')).toBeDisabled()
  const latest = await (await page.request.get('/api/lessons/' + saved.id)).json()
  expect(latest.draft.name).toBe('Phiên bản mới hơn')
})

test('a lost reward response keeps the same request id and awards one star', async ({ page: teacher, browser, baseURL }) => {
  const created = await teacher.request.post('/api/rooms', { headers: apiHeaders(baseURL), data: { teacherName: 'Mai' } })
  expect(created.status()).toBe(201)
  const { room } = await created.json()
  const child = await browser.newPage()
  try {
    await teacher.goto('/teacher/' + room.code)
    await child.goto(baseURL + '/join/' + room.code)
    await nameChild(child, 'An')
    await button(child, 'Chọn Thỏ').click()
    const attempts = []
    await teacher.route('**/api/rooms/' + room.code + '/players/*/reward', async route => {
      attempts.push(route.request().postDataJSON().requestId)
      const result = await route.fetch()
      expect(result.ok()).toBeTruthy()
      if (attempts.length === 1) await route.fulfill({ status: 502, contentType: 'text/html', body: '<html>Gateway</html>' })
      else await route.fulfill({ response: result })
    })
    const reward = button(teacher, 'Thưởng sao cho An')
    await reward.click()
    await expect(child.locator('.reward-strip').getByText('1 sao buổi học', { exact: true })).toBeVisible()
    await expect(teacher.getByText('Chưa xác nhận được kết quả.', { exact: false })).toBeVisible()
    expect(attempts).toHaveLength(1)
    await reward.click()
    await expect(teacher.getByText('Đã thưởng sao cho An', { exact: true })).toBeVisible()
    expect(attempts).toEqual([attempts[0], attempts[0]])
    const view = await (await child.request.get(baseURL + '/api/rooms/' + room.code)).json()
    expect(view.rewards.sessionStars).toBe(1)
  } finally {
    await child.close()
  }
})

test('backup refuses a malformed download ticket and can retry a safe status read', async ({ page }) => {
  let reads = 0
  await page.route('**/api/admin/backup/status', route => {
    reads++
    return reads === 1 ? route.fulfill({ json: {} }) : route.fallback()
  })
  await page.route('**/api/admin/backup/prepare-download', route => route.fulfill({ json: {} }))
  await page.goto('/website-settings')
  await page.getByRole('tab', { name: 'Sao lưu' }).click()
  await expect(page.getByRole('alert')).toContainText('MeYu')
  await button(page, 'Thử tải lại').click()
  await expect(page.getByText('Đang tải thống kê…')).toHaveCount(0)
  expect(reads).toBe(2)
  await button(page, 'Tải bản sao lưu ZIP').click()
  await expect(page.getByRole('alert')).toContainText('MeYu')
  await expect(page.getByText('Đã gửi yêu cầu tải xuống.', { exact: false })).toHaveCount(0)
})

test('a confirmed backup rollback remains distinct from an uncertain restore', async ({ page }) => {
  const counts = { curriculumCount: 0, lessonCount: 0, vocabularyCount: 0, imageCount: 0, totalUncompressedBytes: 0 }
  await page.route('**/api/admin/backup/preview', route => route.fulfill({
    json: { token: 'test-ticket', filename: 'restore.zip', createdAt: '2026-12-01T00:00:00Z', applicationVersion: '1.0',
      data: counts, compatible: true, warnings: [] },
  }))
  let restores = 0
  await page.route('**/api/admin/backup/restore', route => {
    restores++
    return route.fulfill({ status: 500, json: { code: 'BACKUP_ROLLED_BACK' } })
  })
  await page.goto('/website-settings')
  await page.getByRole('tab', { name: 'Sao lưu' }).click()
  await page.locator('.backup-drop input').setInputFiles({ name: 'restore.zip', mimeType: 'application/zip', buffer: Buffer.from('zip') })
  await button(page, 'Kiểm tra tệp').click()
  await button(page, 'Khôi phục dữ liệu').click()
  const dialog = page.getByRole('dialog', { name: 'Xác nhận khôi phục dữ liệu' })
  await dialog.getByRole('checkbox').check()
  await button(dialog, 'Xác nhận khôi phục').click()
  await expect(page.getByRole('alert')).toContainText('Máy chủ đã trả lại dữ liệu cũ.')
  await expect(page.getByText('Chưa xác nhận được kết quả khôi phục.', { exact: false })).toHaveCount(0)
  await expect(page.getByText('restore.zip', { exact: false })).toBeVisible()
  expect(restores).toBe(1)
})

test('a workspace render failure has a controlled recovery button', async ({ page, baseURL }) => {
  expect((await unlock(page, baseURL)).ok()).toBeTruthy()
  const id = 'a12a12a1-0000-4000-8000-000000000013'
  await page.route('**/api/lessons/' + id, route => route.fulfill({
    json: { id, revision: 1, draft: { name: 'Bài kiểm thử', note: '', cards: [] } },
  }))
  await page.addInitScript(() => {
    const getItem = Storage.prototype.getItem
    Storage.prototype.getItem = function (key) {
      if (key === 'little-english-quest.teacherName' && !window.allowTeacherName) throw new Error('Simulated UI failure')
      return getItem.call(this, key)
    }
  })
  await page.goto('/lessons/' + id)
  await expect(page.getByRole('alert')).toContainText('MeYu chưa hiển thị được màn hình này.')
  await expect(page.getByRole('navigation')).toBeVisible()
  await page.evaluate(() => { window.allowTeacherName = true })
  await button(page, 'Mở lại màn hình').click()
  await expect(page.getByRole('textbox', { name: /Tên bài/ })).toHaveValue('Bài kiểm thử')
})

async function curriculumFixture(page, baseURL, code) {
  expect((await unlock(page, baseURL)).ok()).toBeTruthy()
  const generation = (await page.request.get('/api/curricula')).headers()['x-storage-generation']
  const row = (fields, lessons = []) => ({ fields, lessons })
  const created = await page.request.post('/api/curricula', {
    headers: { Origin: baseURL, 'X-Storage-Generation': generation },
    data: { revision: 0, info: row({ curriculum_code: code, title: 'Giáo trình kiểm thử' }), tables: {
      Units: [row({ unit_code: 'one', title: 'Động vật', unit_number: '1', unit_type: 'STANDARD', sort_order: '1' })],
      Lessons: [row({ lesson_code: 'word-list', unit_code: 'one', title: 'Từ vựng', lesson_type: 'WORDS', sort_order: '1' })],
      Vocabulary: [
        row({ vocabulary_code: 'cat', word: 'cat', meaning: 'con mèo', sort_order: '1' }, ['word-list']),
        row({ vocabulary_code: 'dog', word: 'dog', meaning: 'con chó', sort_order: '2' }, ['word-list']),
      ],
    } },
  })
  expect(created.ok()).toBeTruthy()
  return '/lessons?view=curricula&book=' + code
}

test('an unknown image upload stays blocked; a confirmed upload can be associated again', async ({ page, baseURL }) => {
  const book = await curriculumFixture(page, baseURL, 'friendly-images')
  const associations = []
  let uploads = 0
  await page.route('**/api/curricula/images', async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    uploads++
    if (uploads === 1) return route.fulfill({ status: 503, contentType: 'text/html', body: '<html>Lost upload</html>' })
    return route.fallback()
  })
  await page.route('**/api/curricula', route => {
    if (route.request().method() !== 'POST') return route.fallback()
    associations.push(route.request().postDataJSON().tables.Vocabulary.find(row => row.fields.vocabulary_code === 'dog').fields.image_key)
    if (associations.length === 1) return route.fulfill({ status: 400, json: { code: 'CURRICULUM_INVALID' } })
    return route.fallback()
  })
  await page.goto(book + '&unit=one&tab=Vocabulary')
  const open = button(page, 'Chỉnh ảnh · cat')
  const panel = page.getByRole('dialog', { name: 'Chỉnh ảnh · cat' })
  await open.click()
  const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
  const image = { name: 'cat.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }
  await panel.locator('input[type=file]').setInputFiles(image)
  await expect(panel.getByRole('alert')).toContainText('cat.png')
  await expect(button(panel, 'Chọn, kéo thả hoặc dán ảnh')).toBeDisabled()
  await expect(button(panel, 'Thử tải ảnh lại')).toHaveCount(0)
  expect(uploads).toBe(1)
  await button(panel, 'Xong').click()
  await open.click()
  await expect(button(panel, 'Chọn, kéo thả hoặc dán ảnh')).toBeDisabled()
  await button(panel, 'Xong').click()
  await button(page, 'Chỉnh ảnh · dog').click()
  const dog = page.getByRole('dialog', { name: 'Chỉnh ảnh · dog' })
  await dog.locator('input[type=file]').setInputFiles(image)
  await button(dog, 'Thử gắn lại ảnh đã tải').click()
  await expect(dog.locator('img')).toHaveAttribute('src', /\/api\/lessons\/images\//)
  expect(uploads).toBe(2)
  expect(associations).toEqual([associations[0], associations[0]])
  expect(associations[0]).toBeTruthy()
})

test('PDF analysis reports progress and keeps the selected PDF when the gateway fails', async ({ page, baseURL }) => {
  const book = await curriculumFixture(page, baseURL, 'friendly-pdf')
  await page.route('**/pdf-imports/progress/*', route => route.fulfill({ json: { totalPages: 3, pagesRead: 1 } }))
  let release
  const waitForProgress = new Promise(resolve => { release = resolve })
  await page.route('**/pdf-imports?*', async route => {
    await waitForProgress
    await route.fulfill({ status: 504, contentType: 'text/html', body: '<html>Gateway</html>' })
  })
  await page.goto(book)
  await page.locator('.curriculum-heading .curriculum-menu summary').click()
  await button(page, 'Import ảnh từ PDF').click()
  const dialog = page.getByRole('dialog', { name: 'Import ảnh từ PDF' })
  const file = dialog.locator('input[type=file]')
  await file.setInputFiles({ name: 'analysis.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
  try {
    await button(dialog, 'Tìm ảnh').click()
    await expect(dialog.getByRole('status')).toContainText('1/3 trang PDF')
  } finally {
    release()
  }
  await expect(dialog.getByRole('alert')).toContainText('PDF')
  await expect(file).toHaveJSProperty('value', 'C:\\fakepath\\analysis.pdf')
  await expect(button(dialog, 'Tìm ảnh')).toBeEnabled()
})

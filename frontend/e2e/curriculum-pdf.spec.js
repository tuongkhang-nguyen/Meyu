import { expect, test } from '@playwright/test'
import { deflateSync } from 'node:zlib'
import { inviteLink, nameChild } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

function worksheet() {
  const stream = (dict, data) => Buffer.concat([
    Buffer.from('<< ' + dict + ' /Length ' + data.length + ' >>\nstream\n'), data, Buffer.from('\nendstream'),
  ])
  const parts = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 420] /Resources << /Font << /F1 5 0 R >> /XObject << /Art 6 0 R >> >> /Contents 7 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 420] /Resources << /XObject << /Art 6 0 R >> >> /Contents 8 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    stream('/Type /XObject /Subtype /Image /Width 24 /Height 24 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode',
      deflateSync(Buffer.from(Array.from({ length: 24 * 24 * 3 }, (_, index) => [218, 123, 66][index % 3])))),
    stream('', Buffer.from('BT /F1 14 Tf 35 385 Td (Unit 1 PDF Animals) Tj ET q 100 0 0 100 120 200 cm /Art Do Q BT /F1 12 Tf 148 186 Td (toy car) Tj ET')),
    stream('', Buffer.from('q 350 0 0 400 5 10 cm /Art Do Q')),
  ]
  const chunks = [Buffer.from('%PDF-1.5\n')]
  const offsets = []
  let size = chunks[0].length
  for (const [index, part] of parts.entries()) {
    offsets.push(size)
    const object = Buffer.concat([Buffer.from(index + 1 + ' 0 obj\n'), Buffer.from(part), Buffer.from('\nendobj\n')])
    chunks.push(object)
    size += object.length
  }
  chunks.push(Buffer.from('xref\n0 ' + (parts.length + 1) + '\n0000000000 65535 f \n' +
    offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + (parts.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + size + '\n%%EOF\n'))
  return Buffer.concat(chunks)
}

async function openCurriculumAction(page, label) {
  const menu = page.locator('.curriculum-heading .curriculum-menu')
  await expect(menu.getByRole('button', { name: label })).toBeHidden()
  await menu.locator('summary').click()
  await menu.getByRole('button', { name: label }).click()
}

test('curriculum import actions fit in the existing menu at phone width', async ({ page, baseURL }) => {
  const headers = apiHeaders(baseURL)
  expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  const response = await page.request.post('/api/curricula', { headers, data: { revision: 0, tables: {},
    info: { fields: { curriculum_code: 'menu-sample', title: 'Giáo trình thử' }, lessons: [] },
  } })
  expect(response.ok()).toBe(true)
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/lessons?view=curricula&book=menu-sample')
  await expect(page.getByRole('button', { name: 'Thêm chủ đề' })).toBeVisible()
  const menu = page.locator('.curriculum-heading .curriculum-menu')
  await menu.locator('summary').click()
  const { x, width } = await menu.locator('.lesson-menu-actions').boundingBox()
  expect(x).toBeGreaterThanOrEqual(0)
  expect(x + width).toBeLessThanOrEqual(360)
  await expect(menu.getByRole('button', { name: /Cập nhật thông tin nguồn ảnh/ })).toHaveCount(0)
  await menu.getByRole('button', { name: 'Import ảnh từ PDF' }).click()
  await expect(page.getByRole('dialog', { name: 'Import ảnh từ PDF' })).toBeVisible()
})

test('teacher previews PDF images, cancels, saves selected files and uses an imported image in a room', async ({ page: teacher, browser, baseURL }, testInfo) => {
  test.setTimeout(150_000)
  const headers = apiHeaders(baseURL)
  const row = (fields, lessons = []) => ({ fields, lessons })
  expect((await teacher.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  const saved = await teacher.request.post('/api/curricula', { headers, data: { revision: 0,
    info: row({ curriculum_code: 'pdf-browser', title: 'PDF Lesson' }),
    tables: {
      Units: [row({ unit_code: 'animals', unit_number: '1', title: 'PDF Animals', unit_type: 'STANDARD', sort_order: '1' }),
        row({ unit_code: 'starter', unit_number: '0', title: 'Starter', unit_type: 'STARTER', sort_order: '0' })],
      Lessons: [row({ lesson_code: 'words', title: 'Words', unit_code: 'animals', lesson_type: 'WORDS', sort_order: '1' }),
        row({ lesson_code: 'hello', title: 'Hello', unit_code: 'starter', lesson_type: 'WORDS', sort_order: '1' })],
      Vocabulary: [row({ vocabulary_code: 'car', word: 'toy car', meaning: 'Xe đồ chơi', pdf_page: '1',
        crop_x: '.29', crop_y: '.25', crop_width: '.36', crop_height: '.285' }, ['words']),
        row({ vocabulary_code: 'bag', word: 'bag' }, ['words']),
        row({ vocabulary_code: 'hello', word: 'hello', pdf_page: '2' }, ['hello'])],
    },
  } })
  expect(saved.ok(), await saved.text()).toBe(true)
  await teacher.setViewportSize({ width: 1280, height: 720 })
  await teacher.goto('/lessons?view=curricula&book=pdf-browser&unit=animals')
  const dialog = teacher.getByRole('dialog', { name: 'Import ảnh từ PDF' })
  const preview = async () => {
    await openCurriculumAction(teacher, 'Import ảnh từ PDF')
    await dialog.getByLabel('Tệp PDF của giáo trình').setInputFiles({ name: 'worksheet.pdf', mimeType: 'application/pdf', buffer: worksheet() })
    // The whole curriculum is searched, whichever Unit is open.
    await expect(dialog.getByText(/cho 3 từ chưa có ảnh/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Tìm ảnh' }).click()
    await expect(dialog.getByRole('button', { name: 'Tất cả (3)' })).toBeVisible()
  }
  await preview()
  await expect(dialog.getByRole('img', { name: 'Ảnh bìa từ trang đầu PDF' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()
  const current = async () => (await (await teacher.request.get('/api/curricula/pdf-browser')).json())
  expect((await current()).tables.Vocabulary[0].fields.image_key).toBe('')
  expect((await current()).info.fields.image_key ?? '').toBe('')
  await preview()
  await dialog.getByRole('button', { name: 'Tất cả (3)' }).click()
  const car = dialog.getByRole('listitem').filter({ hasText: 'toy car' })
  const bag = dialog.getByRole('listitem').filter({ hasText: 'bag' })
  const hello = dialog.getByRole('listitem').filter({ hasText: 'hello' })
  await expect(car).toContainText('Sẽ lưu')
  await expect(bag).toContainText('Chưa có ảnh')
  await car.getByRole('button', { name: 'Sửa ảnh' }).click()
  const carEditor = dialog.getByRole('complementary', { name: 'Ảnh cho toy car' })
  function topLeftAlpha(image) {
    return image.evaluate(node => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const brush = canvas.getContext('2d')
      brush.drawImage(node, 0, 0, 1, 1, 0, 0, 1, 1)
      return brush.getImageData(0, 0, 1, 1).data[3]
    })
  }
  const original = carEditor.getByRole('img', { name: 'Ảnh gốc của toy car' })
  const cleaned = carEditor.getByRole('img', { name: 'Ảnh đã xóa nền của toy car' })
  await expect.poll(() => original.evaluate(node => node.naturalWidth)).toBeGreaterThan(24)
  await expect.poll(() => cleaned.evaluate(node => node.naturalWidth)).toBeGreaterThan(24)
  expect(await topLeftAlpha(original)).toBe(255)
  expect(await topLeftAlpha(cleaned)).toBe(0)
  await carEditor.getByRole('button', { name: 'Dùng ảnh gốc' }).click()
  await expect(carEditor.getByRole('button', { name: 'Dùng ảnh gốc' })).toHaveAttribute('aria-pressed', 'true')
  await carEditor.getByRole('button', { name: 'Dùng ảnh đã xóa nền' }).click()
  await carEditor.getByRole('button', { name: 'Xong', exact: true }).click()
  await car.getByRole('button', { name: 'Sai', exact: true }).click()
  await expect(car).toContainText('Không dùng')
  await car.getByRole('button', { name: 'Dùng ảnh này' }).click()
  await expect(car).toContainText('Sẽ lưu')
  await car.getByRole('button', { name: 'Sửa ảnh' }).click()
  await carEditor.getByRole('button', { name: 'Cắt lại từ trang PDF' }).click()
  const region = carEditor.locator('.pdf-crop-region')
  await expect(region).toBeVisible()
  const originalRegion = await region.getAttribute('style')
  await teacher.setViewportSize({ width: 800, height: 760 })
  await expect(region).toHaveAttribute('style', originalRegion)
  await teacher.setViewportSize({ width: 1280, height: 720 })
  async function drag(cropElement, dx, dy) {
    await cropElement.scrollIntoViewIfNeeded()
    const { x, y, width, height } = await cropElement.boundingBox()
    await teacher.mouse.move(x + width / 2, y + height / 2)
    await teacher.mouse.down()
    await teacher.mouse.move(x + width / 2 + dx, y + height / 2 + dy, { steps: 5 })
    await teacher.mouse.up()
  }
  await drag(region, 4, 4)
  await expect(region).not.toHaveAttribute('style', originalRegion)
  const moved = await region.getAttribute('style')
  await drag(region.locator('[data-crop-action=se]'), -5, 4)
  await expect(region).not.toHaveAttribute('style', moved)
  await carEditor.getByRole('button', { name: 'Cắt ảnh này' }).click()
  await expect(cleaned).toBeVisible()
  await expect(car).toContainText('Sẽ lưu')
  await carEditor.getByRole('button', { name: 'Xong', exact: true }).click()
  await bag.getByRole('button', { name: 'Cắt ảnh từ PDF' }).click()
  await dialog.getByRole('button', { name: 'Trang sau', exact: true }).click()
  const pageImage = dialog.getByRole('img', { name: 'Trang PDF 2' })
  await expect.poll(() => pageImage.evaluate(node => node.naturalWidth)).toBeGreaterThan(0)
  await pageImage.scrollIntoViewIfNeeded()
  const box = await pageImage.boundingBox()
  const visible = await dialog.locator('.pdf-import-page').boundingBox()
  const x = Math.max(visible.x, box.x) + 20
  const y = Math.max(visible.y, box.y) + 15
  await teacher.mouse.move(x, y)
  await teacher.mouse.down()
  await teacher.mouse.move(x + 55, y + 50, { steps: 6 })
  await teacher.mouse.up()
  await dialog.getByRole('button', { name: 'Cắt ảnh này' }).click()
  await expect(bag).toContainText('Sẽ lưu')
  await dialog.screenshot({ path: testInfo.outputPath('pdf-import-1280.png') })
  const refuse = hello.getByRole('button', { name: 'Sai', exact: true })
  if (await refuse.isVisible()) await refuse.click()
  await teacher.setViewportSize({ width: 1366, height: 768 })
  await dialog.getByRole('button', { name: 'Lưu 2 ảnh', exact: true }).click()
  await expect(dialog.getByText('Đã lưu 2 ảnh. Đã lưu ảnh bìa giáo trình.')).toBeVisible({ timeout: 100_000 })
  await dialog.getByRole('button', { name: 'Xong', exact: true }).click()
  const book = await current()
  const coverUrl = '/api/lessons/images/' + book.info.fields.image_key
  expect(book.info.fields.image_key).toHaveLength(36)
  expect(book.tables.Vocabulary.slice(0, 2).every(item => item.fields.image_key.length === 36)).toBe(true)
  expect(book.tables.Vocabulary[0].fields.meaning).toBe('Xe đồ chơi')
  expect(book.tables.Vocabulary[0].fields.crop_x).not.toBe('.29')
  expect(book.tables.Vocabulary[0].fields.pdf_source_sha256).toMatch(/^[a-f0-9]{64}$/)
  const created = await teacher.request.post('/api/curricula/rooms', { headers, data: {
    selection: { curriculum: 'pdf-browser', unit: 'animals', lessons: ['words'], items: [{ table: 'Vocabulary', code: 'car' }] },
    mode: 'GUESS_PICTURE', choiceCount: 2, teacherName: 'Mai', introduceWords: false, oneToOne: true,
    mystery: { auto: false, gridSize: 3, durationSeconds: 30, answerMode: 'SPOKEN' },
  } })
  expect(created.ok(), await created.text()).toBe(true)
  const child = await browser.newPage()
  try {
    await teacher.goto('/teacher/' + (await created.json()).room.code)
    await child.goto(await inviteLink(teacher))
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).click()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    const gameImage = child.locator('.mystery-image img')
    await expect.poll(() => gameImage.evaluate(node => node.naturalWidth)).toBeGreaterThan(24)
    expect(await topLeftAlpha(gameImage)).toBe(0)
  } finally { await child.close() }

  // Finished words and the cover are left alone the next time.
  await teacher.goto('/lessons?view=curricula&book=pdf-browser')
  await openCurriculumAction(teacher, 'Import ảnh từ PDF')
  await dialog.getByLabel('Tệp PDF của giáo trình').setInputFiles({ name: 'worksheet.pdf', mimeType: 'application/pdf', buffer: worksheet() })
  await dialog.getByRole('button', { name: 'Tìm ảnh' }).click()
  await expect(dialog.getByRole('button', { name: 'Tất cả (1)' })).toBeVisible()
  await expect(dialog.getByRole('img', { name: 'Ảnh bìa từ trang đầu PDF' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()
  expect((await current()).tables.Vocabulary[0].fields.image_key).toBe(book.tables.Vocabulary[0].fields.image_key)
  expect((await current()).info.fields.image_key).toBe(book.info.fields.image_key)
  await teacher.goto('/lessons?view=curricula')
  await expect(teacher.locator('.curriculum-book-card').filter({ has: teacher.getByRole('link', { name: /Mở giáo trình PDF/ }) })
    .locator('.catalog-cover img')).toHaveAttribute('src', coverUrl)
  await teacher.goto('/lessons?view=study&source=curriculum')
  await expect(teacher.getByRole('link', { name: /PDF Lesson/ }).locator('img')).toHaveAttribute('src', coverUrl)
})

test('image recovery scopes low resolution rows, previews before replacement and retains previous image', async ({ page, baseURL }, testInfo) => {
  const headers = apiHeaders(baseURL)
  expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  await page.goto('/lessons?view=curricula')
  const lowPng = Buffer.from(await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 172; canvas.height = 109
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#da7b42'; ctx.fillRect(0, 0, 172, 109)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    return [...new Uint8Array(await blob.arrayBuffer())]
  }))
  const uploaded = await page.request.post('/api/curricula/images', { headers, multipart: {
    name: 'toy car', image: { name: 'toy-small.png', mimeType: 'image/png', buffer: lowPng },
  } })
  expect(uploaded.ok()).toBeTruthy()
  const old = await uploaded.json()
  const generation = (await page.request.get('/api/curricula')).headers()['x-storage-generation']
  const row = (fields, lessons = []) => ({ fields, lessons })
  const created = await page.request.post('/api/curricula', { headers: { ...headers, ...(generation ? { 'X-Storage-Generation': generation } : {}) }, data: {
    revision: 0, info: row({ curriculum_code: 'pdf-recovery-test', title: 'PDF Recovery' }), tables: {
      Units: [row({ unit_code: 'animals', unit_number: '1', title: 'PDF Animals', unit_type: 'STANDARD', sort_order: '1' })],
      Lessons: [row({ lesson_code: 'words', unit_code: 'animals', title: 'Words', lesson_type: 'WORDS', sort_order: '1' })],
      Vocabulary: [row({ vocabulary_code: 'car', word: 'toy car', meaning: 'Xe đồ chơi', image_key: old.key, pdf_page: '1',
        crop_x: '.29', crop_y: '.25', crop_width: '.36', crop_height: '.285' }, ['words']),
        row({ vocabulary_code: 'bag', word: 'bag' }, ['words'])],
    },
  } })
  expect(created.ok(), await created.text()).toBeTruthy()
  await page.goto('/lessons?view=curricula&book=pdf-recovery-test&unit=animals')
  const panel = page.locator('.image-quality-panel')
  await expect(panel.getByRole('status')).toHaveText('1 chưa có ảnh · 1 ảnh mờ')
  await panel.getByRole('button', { name: 'Sửa các ảnh này' }).click()
  const dialog = page.getByRole('dialog', { name: 'Sửa ảnh từ PDF' })
  await dialog.getByLabel('Tệp PDF của giáo trình').setInputFiles({ name: 'worksheet.pdf', mimeType: 'application/pdf', buffer: worksheet() })
  await dialog.getByRole('button', { name: 'Tìm ảnh' }).click()
  await expect(dialog.getByText('172 × 109px', { exact: true })).toBeVisible()
  await expect(dialog.locator('.pdf-cover-preview')).toHaveCount(0)
  await expect(dialog.getByText('Ảnh mới sẽ thay ảnh hiện tại.')).toBeVisible()
  expect((await (await page.request.get('/api/curricula/pdf-recovery-test')).json()).tables.Vocabulary[0].fields.image_key).toBe(old.key)
  await page.screenshot({ path: testInfo.outputPath('recovery.png') })
  await dialog.getByRole('button', { name: 'Thay 1 ảnh', exact: true }).click()
  await dialog.getByRole('button', { name: 'Xong', exact: true }).click({ timeout: 60_000 })
  const book = await (await page.request.get('/api/curricula/pdf-recovery-test')).json()
  const car = book.tables.Vocabulary.find(item => item.fields.vocabulary_code === 'car')
  expect(car.fields.image_key).not.toBe(old.key)
  expect(car.fields.meaning).toBe('Xe đồ chơi')
  expect(book.tables.Vocabulary.find(item => item.fields.vocabulary_code === 'bag').fields.image_key ?? '').toBe('')
  expect((await page.request.get('/api/lessons/images/' + old.id)).ok()).toBeTruthy()
})

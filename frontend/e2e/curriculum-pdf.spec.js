import { expect, test } from '@playwright/test'
import { deflateSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { inviteLink, nameChild } from './room-entry.js'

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
  const headers = { Origin: baseURL }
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
  await menu.getByRole('button', { name: 'Cập nhật thông tin nguồn ảnh từ Excel' }).click()
  const metadata = page.getByRole('dialog', { name: 'Cập nhật thông tin nguồn ảnh từ Excel' })
  await expect(metadata).toBeVisible()
  await metadata.getByRole('button', { name: 'Hủy', exact: true }).click()
  await openCurriculumAction(page, 'Import ảnh từ PDF')
  await expect(page.getByRole('dialog', { name: 'Import ảnh từ PDF' })).toBeVisible()
})

test('teacher previews PDF images, cancels, saves selected files and uses an imported image in a room', async ({ page: teacher, browser, baseURL }, testInfo) => {
  const headers = { Origin: baseURL }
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
    await expect(dialog.getByLabel('Phạm vi giáo trình')).toHaveValue('animals')
    await expect(dialog.getByLabel('Cách chọn trang')).toHaveValue('auto')
    await expect(dialog.getByLabel('Từ trang PDF')).toHaveCount(0)
    await expect(dialog.getByLabel('Tự động xóa nền trắng', { exact: false })).toBeChecked()
    await dialog.getByLabel('Tệp PDF').setInputFiles({ name: 'worksheet.pdf', mimeType: 'application/pdf', buffer: worksheet() })
    await dialog.getByRole('button', { name: 'Tự động tìm hình ảnh' }).click()
    await expect(dialog.getByText('2 từ vựng', { exact: true })).toBeVisible()
  }
  const coverChoice = dialog.getByRole('checkbox', { name: 'Sử dụng trang đầu PDF làm ảnh bìa giáo trình' })
  await preview()
  await expect(coverChoice).toBeChecked()
  await expect(dialog.getByRole('img', { name: 'Ảnh bìa từ trang đầu PDF' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()
  const current = async () => (await (await teacher.request.get('/api/curricula/pdf-browser')).json())
  expect((await current()).tables.Vocabulary[0].fields.image_key).toBe('')
  expect((await current()).info.fields.image_key ?? '').toBe('')
  await preview()
  await coverChoice.uncheck()
  const car = dialog.getByRole('listitem').filter({ hasText: 'toy car' })
  await expect(car.getByText('Tọa độ Excel')).toBeVisible()
  await expect(car.getByText(/Chưa xác minh PDF nguồn/)).toBeVisible()
  await expect(car.getByText('Đã xóa nền', { exact: true })).toBeVisible()
  await car.getByRole('button', { name: 'Chỉnh sửa ảnh' }).click()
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
  await carEditor.getByLabel('Nền xem trước').selectOption('dark')
  await expect(cleaned.locator('..')).toHaveAttribute('data-matte', 'dark')
  await carEditor.getByRole('button', { name: 'Khôi phục ảnh gốc' }).click()
  await expect(car.getByText('Giữ ảnh gốc', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Xóa nền hàng loạt (0)' })).toBeDisabled()
  await carEditor.getByLabel('Mức xóa nền').selectOption('STRONG')
  const refinement = teacher.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/backgrounds'))
  await carEditor.getByRole('button', { name: 'Xử lý lại ảnh' }).click()
  expect((await (await refinement).json())[0].strength).toBe('STRONG')
  await expect(car.getByText('Giữ ảnh gốc', { exact: true })).toBeVisible()
  await carEditor.getByRole('button', { name: 'Dùng ảnh đã xóa nền' }).click()
  await carEditor.getByRole('button', { name: 'Đóng bản xem' }).click()
  await car.getByRole('button', { name: 'Sai', exact: true }).click()
  await dialog.getByLabel('Trạng thái').selectOption('rejected')
  await expect(car.getByText('Cần sửa')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Xác nhận và lưu hình ảnh' })).toBeDisabled()
  await dialog.getByLabel('Trạng thái').selectOption('')
  await car.getByRole('button', { name: 'Đúng', exact: true }).click()
  await car.getByRole('button', { name: 'Chỉnh vùng cắt' }).click()
  const region = carEditor.locator('.pdf-crop-region')
  await expect(region).toBeVisible()
  const originalRegion = await region.getAttribute('style')
  await carEditor.getByLabel('Thu phóng').selectOption('125')
  await expect(region).toHaveAttribute('style', originalRegion)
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
  await carEditor.getByRole('button', { name: 'Xem ảnh vừa cắt' }).click()
  await expect(car.getByText('Chờ kiểm tra', { exact: true })).toBeVisible()
  await expect(car.getByText(/^(Đã xóa nền|Đã xóa viền trắng)$/)).toBeVisible()
  await expect(carEditor.getByRole('img', { name: 'Ảnh đã xóa nền của toy car' })).toBeVisible()
  await carEditor.getByRole('button', { name: 'Đóng bản xem' }).click()
  const bag = dialog.getByRole('listitem').filter({ hasText: 'bag' })
  await bag.getByRole('button', { name: 'Chỉnh vùng cắt' }).click()
  await dialog.getByRole('button', { name: 'Trang sau', exact: true }).click()
  const pageImage = dialog.getByRole('img', { name: 'Trang PDF 2' })
  await expect.poll(() => pageImage.evaluate(node => node.naturalWidth)).toBeGreaterThan(0)
  await pageImage.scrollIntoViewIfNeeded()
  const box = await pageImage.boundingBox()
  const sheet = dialog.locator('.pdf-import-page')
  const visible = await sheet.boundingBox()
  const x = Math.max(visible.x, box.x) + 20
  const y = Math.max(visible.y, box.y) + 15
  await teacher.mouse.move(x, y)
  await teacher.mouse.down()
  await teacher.mouse.move(x + 55, y + 50, { steps: 6 })
  await teacher.mouse.up()
  await dialog.getByRole('button', { name: 'Xem ảnh vừa cắt' }).click()
  await expect(bag.getByText('Chờ kiểm tra')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Xác nhận và lưu hình ảnh' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Xác nhận ảnh đang hiển thị (2)' }).click()
  await expect(dialog.getByText('2 ảnh đã xác nhận')).toBeVisible()
  await dialog.screenshot({ path: testInfo.outputPath('pdf-import-1280.png') })
  await teacher.setViewportSize({ width: 1366, height: 768 })
  await coverChoice.check()
  await dialog.getByRole('button', { name: 'Xác nhận và lưu hình ảnh' }).click()
  await expect(dialog.getByText(/cập nhật 2 từ/)).toBeVisible({ timeout: 40_000 })
  const book = await current()
  const coverUrl = '/api/lessons/images/' + book.info.fields.image_key
  expect(book.info.fields.image_key).toHaveLength(36)
  expect(book.tables.Vocabulary.slice(0, 2).every(item => item.fields.image_key.length === 36)).toBe(true)
  expect(book.tables.Vocabulary[0].fields.meaning).toBe('Xe đồ chơi')
  expect(book.tables.Vocabulary[0].fields.crop_x).not.toBe('.29')
  expect(book.tables.Vocabulary[0].fields.pdf_source_sha256).toMatch(/^[a-f0-9]{64}$/)
  await dialog.getByRole('button', { name: 'Phân tích phạm vi khác' }).click()
  await expect(dialog.getByText('Dùng lại tệp PDF worksheet.pdf')).toBeVisible()
  await dialog.getByLabel('Phạm vi giáo trình').selectOption('starter')
  await expect(dialog.getByText(/1 từ cần tìm ảnh · 1 từ có thông tin Excel.*Trang PDF dự kiến: 2/)).toBeVisible()
  await dialog.getByLabel('Cách chọn trang').selectOption('manual')
  await expect(dialog.getByLabel('Từ trang PDF')).toBeVisible()
  await dialog.getByLabel('Cách chọn trang').selectOption('auto')
  const reanalyzed = teacher.waitForResponse(response => new URL(response.url()).pathname.endsWith('/analyze') && response.ok())
  await dialog.getByRole('button', { name: 'Tự động tìm hình ảnh' }).click()
  expect((await (await reanalyzed).json()).analyzedPages).toEqual([2])
  await expect(dialog.getByText('Đã phân tích 1/2 trang PDF.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()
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

  book.tables.Vocabulary[0].fields = { ...book.tables.Vocabulary[0].fields, pdf_page: '1', image_group: '1',
    image_order: '1', image_label: 'toy car', pdf_source_sha256: 'a'.repeat(64) }
  book.tables.Vocabulary[1].fields.pdf_page = '99'
  expect((await teacher.request.post('/api/curricula', { headers, data: book })).ok()).toBe(true)
  await teacher.goto('/lessons?view=curricula&book=pdf-browser')
  await openCurriculumAction(teacher, 'Cập nhật thông tin nguồn ảnh từ Excel')
  const metadata = teacher.getByRole('dialog', { name: 'Cập nhật thông tin nguồn ảnh từ Excel' })
  await expect(metadata.getByLabel('PDF nguồn (không bắt buộc)')).toBeVisible()
  await metadata.getByRole('button', { name: 'Hủy', exact: true }).click()
  await openCurriculumAction(teacher, 'Import ảnh từ PDF')
  await dialog.getByLabel('Tệp PDF').setInputFiles({ name: 'worksheet.pdf', mimeType: 'application/pdf', buffer: worksheet() })
  await dialog.getByLabel('Tìm cả ảnh thay thế cho từ đã có ảnh').check()
  await dialog.getByLabel('Tự động xóa nền trắng', { exact: false }).uncheck()
  await dialog.getByRole('button', { name: 'Tự động tìm hình ảnh' }).click()
  await expect(dialog.getByText(/PDF đã tải khác phiên bản/)).toBeVisible()
  await expect(coverChoice).not.toBeChecked()
  await expect(teacher.locator('.curriculum-detail-title .curriculum-cover img')).toHaveAttribute('src', coverUrl)
  await expect(dialog.getByRole('listitem').filter({ hasText: 'toy car' }).getByText('Tìm tự động', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('listitem').filter({ hasText: 'toy car' }).getByRole('button', { name: 'Đúng', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await expect(dialog.getByRole('button', { name: 'Xác nhận và lưu hình ảnh' })).toBeDisabled()
  await expect(dialog.getByText('Giữ ảnh gốc', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Xóa nền hàng loạt (1)' }).click()
  const retry = teacher.waitForResponse(response => response.url().endsWith('/backgrounds') &&
    response.request().method() === 'POST' && response.request().postDataJSON()?.strength === 'CHARACTER')
  await dialog.getByRole('button', { name: 'Thử lại ảnh cần kiểm tra (1)' }).click()
  expect((await (await retry).json())[0].strength).toBe('CHARACTER')
  await dialog.getByLabel('Trạng thái').selectOption('BACKGROUND_REVIEW')
  await expect(dialog.getByRole('listitem').filter({ hasText: 'toy car' }).getByText('Cần kiểm tra nền', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Đổi phạm vi' }).click()
  await expect(dialog.getByLabel('Tự động xóa nền trắng', { exact: false })).not.toBeChecked()
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()
  expect((await current()).tables.Vocabulary[0].fields.image_key).toBe(book.tables.Vocabulary[0].fields.image_key)
  expect((await current()).info.fields.image_key).toBe(book.info.fields.image_key)
  await teacher.goto('/lessons?view=curricula')
  await expect(teacher.locator('.curriculum-book-card').filter({ has: teacher.getByRole('link', { name: /Mở giáo trình PDF/ }) })
    .locator('.curriculum-cover img')).toHaveAttribute('src', coverUrl)
  await teacher.goto('/lessons?view=study&source=curriculum')
  await expect(teacher.getByRole('link', { name: /PDF Lesson/ }).locator('.study-curriculum-cover')).toHaveAttribute('src', coverUrl)
})

test('global confirmation spans analyzed units despite search and pagination', async ({ page, baseURL }) => {
  const headers = { Origin: baseURL }
  const row = (fields, lessons = []) => ({ fields, lessons })
  const pdf = worksheet()
  const hash = createHash('sha256').update(pdf).digest('hex')
  const region = { pdf_page: '1', crop_x: '.29', crop_y: '.25', crop_width: '.36', crop_height: '.285' }
  expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  const saved = await page.request.post('/api/curricula', { headers, data: {
    revision: 0, info: row({ curriculum_code: 'pdf-global', title: 'Global PDF' }),
    tables: {
      Units: ['one', 'two'].map((unit, index) => row({ unit_code: unit, title: unit, unit_type: 'STANDARD', sort_order: String(index) })),
      Lessons: ['one', 'two'].map(unit => row({ lesson_code: unit, unit_code: unit, title: unit, lesson_type: 'WORDS', sort_order: '1' })),
      Vocabulary: [
        row({ vocabulary_code: 'unverified', word: 'kite', ...region }, ['one']),
        row({ vocabulary_code: 'rejected', word: 'teddy', ...region }, ['one']),
        row({ vocabulary_code: 'mismatch', word: 'ball', ...region, pdf_source_sha256: '0'.repeat(64) }, ['one']),
        row({ vocabulary_code: 'existing', word: 'train', image_key: 'prior-image' }, ['one']),
        ...Array.from({ length: 21 }, (_, i) => row({ vocabulary_code: 'missing-' + i, word: 'missing ' + i }, ['two'])),
        row({ vocabulary_code: 'last', word: 'zebra', ...region, pdf_page: '2', pdf_source_sha256: hash }, ['two']),
      ],
    },
  } })
  expect(saved.ok(), await saved.text()).toBe(true)
  await page.goto('/lessons?view=curricula&book=pdf-global&unit=one')
  await openCurriculumAction(page, 'Import ảnh từ PDF')
  const workspace = page.getByRole('dialog', { name: 'Import ảnh từ PDF' })
  await workspace.getByLabel('Tệp PDF').setInputFiles({ name: 'worksheet.pdf', mimeType: 'application/pdf', buffer: pdf })
  await workspace.getByRole('button', { name: 'Tự động tìm hình ảnh' }).click()
  const word = name => workspace.getByRole('listitem').filter({ hasText: name })
  await word('teddy').getByRole('button', { name: 'Sai', exact: true }).click()
  await workspace.getByRole('button', { name: 'Đổi phạm vi' }).click()
  await expect(workspace.getByText('Dùng lại tệp PDF worksheet.pdf')).toBeVisible()
  await workspace.getByLabel('Phạm vi giáo trình').selectOption('two')
  await workspace.getByRole('button', { name: 'Tự động tìm hình ảnh' }).click()
  const unit = workspace.getByLabel('Chủ đề')
  await expect(unit).toHaveValue('two')
  await expect(word('zebra')).toHaveCount(0)
  await workspace.getByLabel('Tìm từ vựng').fill('missing 8')
  const openGlobal = () => workspace.getByRole('button', { name: 'Xác nhận tất cả ảnh (2)' }).click()
  await openGlobal()
  const popup = page.getByRole('dialog', { name: 'Xác nhận tất cả ảnh', exact: true })
  const number = label => popup.locator('dl > div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd')
  await expect(number('Tổng số từ vựng')).toHaveText('26')
  await expect(number('Có ảnh đề xuất hợp lệ')).toHaveText('3')
  await expect(number('Sẽ xác nhận thêm')).toHaveText('0')
  await popup.getByLabel('Xác nhận cả ảnh đang chờ kiểm tra').check()
  await expect(number('Sẽ xác nhận thêm')).toHaveText('1')
  await popup.getByLabel(/Tôi đồng ý xác nhận cả 1 ảnh chưa xác minh PDF nguồn/).check()
  await expect(number('Bỏ qua')).toHaveText('24')
  await popup.getByRole('button', { name: 'Xác nhận (2)' }).click()
  await expect(workspace.getByText('2 ảnh đã xác nhận')).toBeVisible()
  const current = async () => (await (await page.request.get('/api/curricula/pdf-global')).json()).tables.Vocabulary
  expect((await current()).filter(row => row.fields.image_key).map(row => row.fields.image_key)).toEqual(['prior-image'])
  await workspace.getByLabel('Tìm từ vựng').clear()
  await unit.selectOption('one')
  await expect(word('kite').getByText('Đã xác nhận', { exact: true })).toBeVisible()
  await expect(word('teddy').getByText('Cần sửa', { exact: true })).toBeVisible()
  await word('kite').getByRole('button', { name: 'Chỉnh sửa ảnh' }).click()
  await workspace.getByRole('button', { name: 'Khôi phục ảnh gốc' }).click()
  await expect(word('kite').getByText('Chờ kiểm tra', { exact: true })).toBeVisible()
  await workspace.getByRole('button', { name: 'Đóng bản xem' }).click()
  await workspace.getByRole('button', { name: 'Bỏ xác nhận toàn bộ' }).click()
  await expect(workspace.getByText('0 ảnh đã xác nhận', { exact: true })).toBeVisible()
  await openGlobal()
  await popup.getByLabel('Xác nhận cả ảnh đang chờ kiểm tra').check()
  await popup.getByRole('button', { name: 'Xác nhận (1)' }).click()
  await expect(workspace.getByText('1 ảnh đã xác nhận', { exact: true })).toBeVisible()
  await workspace.getByRole('button', { name: 'Xác nhận và lưu hình ảnh' }).click()
  await expect(workspace.getByText(/cập nhật 1 từ/)).toBeVisible()
  expect((await current()).filter(row => row.fields.image_key).map(row => row.fields.vocabulary_code)).toEqual(['existing', 'last'])
})

test('image recovery scopes low resolution rows, previews before replacement and retains previous image', async ({ page, baseURL }) => {
  const headers = { Origin: baseURL }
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
  await panel.getByRole('button', { name: 'Kiểm tra ảnh', exact: true }).click()
  await panel.locator('.image-recovery-options summary').click()
  await panel.getByLabel('Thiếu hoặc lỗi ảnh').uncheck()
  await panel.getByRole('button', { name: 'Nâng cấp 1 ảnh từ PDF' }).click()
  const dialog = page.getByRole('dialog', { name: 'Nâng cấp ảnh từ PDF' })
  await dialog.getByLabel('Tệp PDF').setInputFiles({ name: 'worksheet.pdf', mimeType: 'application/pdf', buffer: worksheet() })
  await dialog.getByLabel('Tự động xóa nền trắng', { exact: false }).uncheck()
  await dialog.getByRole('button', { name: 'Bắt đầu nâng cấp' }).click()
  await expect(dialog.locator('.pdf-import-list li')).toHaveCount(1)
  await expect(dialog.getByText('172 × 109px', { exact: true })).toBeVisible()
  await expect(dialog.locator('.pdf-cover-preview')).toHaveCount(0)
  const apply = dialog.getByRole('button', { name: 'Xác nhận và lưu hình ảnh' })
  await expect(apply).toBeDisabled()
  await dialog.getByRole('button', { name: 'Đúng', exact: true }).click()
  await expect(apply).toBeDisabled()
  await dialog.getByLabel('Tôi xác nhận thay các ảnh hiện tại đã chọn').check()
  await apply.click()
  await dialog.getByRole('button', { name: 'Xong', exact: true }).click()
  const book = await (await page.request.get('/api/curricula/pdf-recovery-test')).json()
  const car = book.tables.Vocabulary.find(item => item.fields.vocabulary_code === 'car')
  expect(car.fields.image_key).not.toBe(old.key)
  expect(car.fields.meaning).toBe('Xe đồ chơi')
  expect(book.tables.Vocabulary.find(item => item.fields.vocabulary_code === 'bag').fields.image_key ?? '').toBe('')
  expect((await page.request.get('/api/lessons/images/' + old.id)).ok()).toBeTruthy()
})

import { createHash } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { bookWords, cropOf, curriculumWorkbook, pictureBook } from './fixtures/book-files.js'
import { apiHeaders } from './storage-generation.js'

test.setTimeout(120_000)

const imported = async (page, code) => (await (await page.request.get('/api/curricula/' + code)).json())
const withPicture = book => book.tables.Vocabulary.filter(row => row.fields.image_key)

async function importExcel(page, baseURL, file) {
  expect((await page.request.post('/api/teacher-session', { headers: apiHeaders(baseURL), data: {} })).ok()).toBe(true)
  await page.goto('/lessons?view=curricula')
  await page.getByRole('button', { name: 'Nhập Excel' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Nhập giáo trình từ Excel' })
  await dialog.getByLabel('Tệp giáo trình (.xlsx)').setInputFiles({ name: 'giao-trinh.xlsx', mimeType: 'application/octet-stream', buffer: file })
  return dialog
}

async function findPictures(page, pdf) {
  const dialog = page.getByRole('dialog', { name: 'Import ảnh từ PDF' })
  await dialog.getByLabel('Tệp PDF của giáo trình').setInputFiles({ name: 'sach.pdf', mimeType: 'application/pdf', buffer: pdf })
  await dialog.getByRole('button', { name: 'Tìm ảnh' }).click()
  return dialog
}

// The saved picture as the class will see it.
const savedPicture = (page, book, code) => page.evaluate(async ([key]) => {
  const [asset] = await (await fetch('/api/curricula/images?keys=' + encodeURIComponent(key))).json()
  const image = new Image()
  image.src = '/api/lessons/images/' + asset.id
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0)
  const at = (x, y) => [...context.getImageData(x, y, 1, 1).data]
  return { width: canvas.width, corner: at(1, 1)[3], middle: at(canvas.width >> 1, canvas.height >> 1) }
}, [book.tables.Vocabulary.find(row => row.fields.vocabulary_code === code).fields.image_key])
const ballColor = index => [40 + index * 53 % 170, 40 + index * 97 % 170, 40 + index * 31 % 170]

test('a long curriculum goes from two files to finished pictures with three clicks', async ({ page, baseURL }, testInfo) => {
  const words = bookWords(150), pdf = pictureBook(words, { imageSize: 640 })
  await importExcel(page, baseURL, curriculumWorkbook('long-book', words, cropOf))
  const dialog = await findPictures(page, pdf)
  await expect(dialog.getByRole('button', { name: /^Lưu \d+ ảnh$/ })).toBeEnabled({ timeout: 90_000 })
  await page.screenshot({ path: testInfo.outputPath('review.png') })
  await expect(dialog.getByRole('button', { name: 'Cần xem lại (0)' })).toBeVisible()
  await dialog.getByRole('button', { name: /^Lưu \d+ ảnh$/ }).click()
  // Whatever did not fit the first pass is searched and offered without choosing the file again.
  for (let round = 0; round < 4; round++) {
    const done = dialog.getByText('Đã lưu 150 ảnh.'), again = dialog.getByRole('button', { name: /^Lưu \d+ ảnh$/ })
    await expect(done.or(again.and(dialog.locator(':enabled'))).first()).toBeVisible({ timeout: 90_000 })
    if (await done.isVisible()) break
    await again.click()
  }
  await expect(dialog.getByText('Đã lưu 150 ảnh.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Xong', exact: true }).click()
  const book = await imported(page, 'long-book')
  expect(withPicture(book)).toHaveLength(150)
  expect(new Set(withPicture(book).map(row => row.fields.image_key)).size).toBe(150)
  expect(book.info.fields.image_key).toBeTruthy()
  // Each word received its own picture, with the white paper removed.
  for (const index of [0, 37, 74, 149]) {
    const picture = await savedPicture(page, book, 'v' + index)
    expect(picture.corner, words[index]).toBe(0)
    picture.middle.slice(0, 3).forEach((value, channel) => expect(Math.abs(value - ballColor(index)[channel]), words[index]).toBeLessThan(12))
  }
})

test('small pictures are found by their printed word, sharpened and saved even when the answer is lost', async ({ page, baseURL }) => {
  const words = bookWords(5), pdf = pictureBook(words, { imageSize: 120 })
  await importExcel(page, baseURL, curriculumWorkbook('small-book', words))
  const pages = page.getByRole('dialog', { name: 'Import ảnh từ PDF' }).getByRole('spinbutton', { name: 'Từ trang' })
  await expect(pages).toBeVisible()
  const dialog = await findPictures(page, pdf)
  // The first word is printed between two pictures, so MeYu asks instead of guessing.
  await expect(dialog.getByRole('button', { name: 'Cần xem lại (1)' })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('listitem').filter({ hasText: words[0] }).getByRole('button', { name: 'Dùng ảnh này' }).click()
  await expect(dialog.getByRole('button', { name: 'Lưu 5 ảnh', exact: true })).toBeEnabled()
  const wrong = dialog.getByRole('listitem').filter({ hasText: words[2] })
  await wrong.getByRole('button', { name: 'Sai', exact: true }).click()
  await expect(wrong).toContainText('Không dùng')
  let lost = 0
  await page.route('**/pdf-imports/*/commit', async route => {
    lost++
    await route.fetch()
    await route.abort('connectionreset')
  })
  await dialog.getByRole('button', { name: 'Lưu 4 ảnh', exact: true }).click()
  await expect(dialog.getByText('Đã lưu 4 ảnh.')).toBeVisible({ timeout: 90_000 })
  expect(lost).toBe(1)
  await expect(dialog.getByText('Còn 1 từ chưa có ảnh')).toBeVisible()
  const book = await imported(page, 'small-book')
  expect(withPicture(book).map(row => row.fields.vocabulary_code)).toEqual(['v0', 'v1', 'v3', 'v4'])
  const picture = await savedPicture(page, book, 'v3')
  expect(picture.width).toBeGreaterThan(200)
  expect(picture.corner).toBe(0)
  picture.middle.slice(0, 3).forEach((value, channel) => expect(Math.abs(value - ballColor(3)[channel])).toBeLessThan(16))
})

test('sharpening that cannot run keeps the original pictures', async ({ page, baseURL }) => {
  await page.route('**/models/enhance/**', route => route.abort())
  const words = bookWords(3)
  await importExcel(page, baseURL, curriculumWorkbook('plain-book', words))
  const dialog = await findPictures(page, pictureBook(words, { imageSize: 120 }))
  await dialog.getByRole('button', { name: 'Lưu 3 ảnh', exact: true }).click()
  await expect(dialog.getByText('Đã lưu 3 ảnh.')).toBeVisible({ timeout: 60_000 })
  const book = await imported(page, 'plain-book')
  expect((await savedPicture(page, book, 'v1')).width).toBe(120)
})

test('another edition of the PDF waits for the teacher', async ({ page, baseURL }) => {
  const words = bookWords(4), pdf = pictureBook(words, { labels: false })
  const other = createHash('sha256').update('another edition').digest('hex')
  await importExcel(page, baseURL, curriculumWorkbook('other-edition', words, cropOf, { pdf_sha256: other }))
  const dialog = await findPictures(page, pdf)
  await expect(dialog.getByText('PDF này khác phiên bản ghi trong Excel')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Sẽ lưu (0)' })).toBeVisible()
  // The teacher can always cut a picture from the page.
  const first = dialog.getByRole('listitem').filter({ hasText: words[0] })
  await first.getByRole('button', { name: /^(Cắt ảnh từ PDF|Sửa ảnh)$/ }).click()
  const editor = dialog.getByRole('complementary', { name: 'Ảnh cho ' + words[0] })
  const again = editor.getByRole('button', { name: 'Cắt lại từ trang PDF' })
  if (await again.isVisible()) await again.click()
  const sheet = editor.locator('.pdf-import-sheet')
  await expect(editor.getByText('Kéo để khoanh hình cần lấy')).toBeVisible()
  await sheet.scrollIntoViewIfNeeded()
  const box = await sheet.boundingBox(), spot = cropOf(0)
  await page.mouse.move(box.x + box.width * spot.crop_x, box.y + box.height * spot.crop_y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * (Number(spot.crop_x) + .144), box.y + box.height * (Number(spot.crop_y) + .111), { steps: 4 })
  await page.mouse.up()
  await editor.getByRole('button', { name: 'Cắt ảnh này' }).click()
  await expect(first).toContainText('Sẽ lưu')
  await dialog.getByRole('button', { name: 'Lưu 1 ảnh', exact: true }).click()
  await expect(dialog.getByText('Đã lưu 1 ảnh.')).toBeVisible({ timeout: 60_000 })
  expect(withPicture(await imported(page, 'other-edition'))).toHaveLength(1)
})

test('importing over an existing curriculum shows the changes first', async ({ page, baseURL }) => {
  const words = bookWords(3)
  await importExcel(page, baseURL, curriculumWorkbook('twice', words))
  await page.getByRole('dialog', { name: 'Import ảnh từ PDF' }).getByRole('button', { name: 'Hủy' }).click()
  const dialog = await importExcel(page, baseURL, curriculumWorkbook('twice', ['kite one', 'big ball', 'lamp one'], cropOf))
  await expect(dialog.getByRole('list', { name: 'Các thay đổi khi nhập' })).toContainText('ball one → big ball')
  expect((await imported(page, 'twice')).tables.Vocabulary[1].fields.word).toBe('ball one')
  await dialog.getByRole('button', { name: 'Cập nhật giáo trình' }).click()
  await expect(dialog).toBeHidden()
  const book = await imported(page, 'twice')
  expect(book.tables.Vocabulary.map(row => row.fields.word)).toEqual(['kite one', 'big ball', 'lamp one'])
  expect(book.tables.Vocabulary[0].fields.pdf_page).toBe('1')
  // The same file again changes nothing and asks nothing.
  const same = await importExcel(page, baseURL, curriculumWorkbook('twice', ['kite one', 'big ball', 'lamp one'], cropOf))
  await expect(same).toBeHidden()
  expect((await imported(page, 'twice')).revision).toBe(book.revision)
})

test('a workbook with errors saves nothing and can be chosen again after correcting it', async ({ page, baseURL }) => {
  const words = bookWords(2)
  const dialog = await importExcel(page, baseURL, curriculumWorkbook('broken', words, index => index ? { lesson_code: 'nowhere' } : {}))
  const errors = page.getByRole('dialog').filter({ hasText: 'lesson_code' }).or(page.getByRole('alertdialog')).last()
  await expect(errors).toBeVisible()
  expect((await page.request.get('/api/curricula/broken')).ok()).toBe(false)
  await page.keyboard.press('Escape')
  await dialog.getByLabel('Tệp giáo trình (.xlsx)').setInputFiles({ name: 'giao-trinh.xlsx', mimeType: 'application/octet-stream', buffer: curriculumWorkbook('broken', words) })
  await expect(page.getByRole('dialog', { name: 'Import ảnh từ PDF' })).toBeVisible()
  expect((await imported(page, 'broken')).tables.Vocabulary).toHaveLength(2)
})

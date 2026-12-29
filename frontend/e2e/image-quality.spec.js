import { expect, test } from '@playwright/test'
import { apiHeaders } from './storage-generation.js'

const row = (fields, lessons = []) => ({ fields, lessons })

test('MeYu points out missing and blurry pictures by itself until they are replaced', async ({ page, baseURL }) => {
  await page.goto('/lessons?view=curricula')
  await expect(page.getByRole('button', { name: 'Tạo giáo trình' })).toBeEnabled()
  const headers = apiHeaders(baseURL)
  const png = async (width, height) => Buffer.from(await page.evaluate(async ({ width, height }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = height
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#a32932'; ctx.fillRect(0, 0, width, height)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    return [...new Uint8Array(await blob.arrayBuffer())]
  }, { width, height }))
  const low = await png(172, 109), high = await png(900, 540)
  const uploaded = await page.request.post('/api/curricula/images', { headers, multipart: {
    name: 'apple', image: { name: 'apple-small.png', mimeType: 'image/png', buffer: low },
  } })
  expect(uploaded.ok()).toBeTruthy()
  const asset = await uploaded.json()
  const generation = (await page.request.get('/api/curricula')).headers()['x-storage-generation']
  const created = await page.request.post('/api/curricula', { headers: { ...headers, ...(generation ? { 'X-Storage-Generation': generation } : {}) }, data: {
    revision: 0, info: row({ curriculum_code: 'quality-test', title: 'Image quality' }), tables: {
      Units: [row({ unit_code: 'one', unit_number: '1', title: 'Unit One', unit_type: 'STANDARD', sort_order: '1' })],
      Lessons: [row({ lesson_code: 'words', unit_code: 'one', title: 'Words', lesson_type: 'WORDS', sort_order: '1' })],
      Vocabulary: [row({ vocabulary_code: 'apple', word: 'apple', meaning: 'quả táo', image_key: asset.key }, ['words']),
        row({ vocabulary_code: 'pear', word: 'pear', meaning: 'quả lê' }, ['words'])],
    },
  } })
  expect(created.ok()).toBeTruthy()
  await page.goto('/lessons?view=curricula&book=quality-test&unit=one&tab=Vocabulary')
  const panel = page.locator('.image-quality-panel')
  await expect(panel.getByRole('heading', { name: '2 từ cần sửa ảnh' })).toBeVisible()
  await expect(panel.getByRole('status')).toHaveText('1 chưa có ảnh · 1 ảnh mờ')
  await panel.getByText('Xem từng từ').click()
  await expect(panel.locator('.image-quality-list li')).toHaveCount(2)
  await expect(panel.getByText('172 × 109px', { exact: false })).toBeVisible()
  const replace = async (button, word, file) => {
    await panel.getByRole('button', { name: button }).click()
    const dialog = page.getByRole('dialog', { name: 'Chỉnh ảnh · ' + word })
    if (word === 'apple') await expect(dialog.getByText('172 × 109px · Độ phân giải thấp')).toBeVisible()
    await dialog.getByLabel('Chọn tệp ảnh').setInputFiles({ name: word + '.png', mimeType: 'image/png', buffer: file })
    await expect(dialog.locator('.curriculum-image-preview')).toHaveJSProperty('naturalWidth', 900)
    await expect(dialog.getByText('172 × 109px · Độ phân giải thấp')).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Xong' }).click()
  }
  await replace('Thay ảnh · apple', 'apple', high)
  await expect(panel.getByRole('heading', { name: '1 từ cần sửa ảnh' })).toBeVisible()
  await page.setViewportSize({ width: 360, height: 740 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await page.setViewportSize({ width: 1280, height: 720 })
  const list = panel.locator('details')
  if (!(await list.evaluate(node => node.open))) await panel.getByText('Xem từng từ').click()
  await replace('Thêm ảnh · pear', 'pear', await png(900, 541))
  // Nothing left to fix, so nothing is shown.
  await expect(panel).toHaveCount(0)
})

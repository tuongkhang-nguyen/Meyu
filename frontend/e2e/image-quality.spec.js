import { expect, test } from '@playwright/test'

const row = (fields, lessons = []) => ({ fields, lessons })

test('teacher checks image resolution on demand and replaces a low-resolution image', async ({ page, baseURL }) => {
  await page.goto('/lessons?view=curricula')
  await expect(page.getByRole('button', { name: 'Tạo giáo trình' })).toBeEnabled()
  const headers = { Origin: baseURL }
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
  let scans = 0
  page.on('request', request => { if (new URL(request.url()).pathname === '/api/lessons/images/metadata') scans++ })
  await page.goto('/lessons?view=curricula&book=quality-test&unit=one&tab=Vocabulary')
  const panel = page.locator('.image-quality-panel')
  await expect(panel.getByRole('button', { name: 'Kiểm tra ảnh', exact: true })).toBeVisible()
  expect(scans).toBe(0)
  await panel.getByRole('button', { name: 'Kiểm tra ảnh', exact: true }).click()
  await expect(panel.locator('.image-quality-list li')).toHaveCount(2)
  await expect(panel.getByText('172 × 109px', { exact: false })).toBeVisible()
  await panel.getByLabel('Chất lượng ảnh').selectOption('low')
  await expect(panel.locator('.image-quality-list li')).toHaveCount(1)
  await panel.getByRole('button', { name: 'Thay ảnh · apple' }).click()
  const dialog = page.getByRole('dialog', { name: 'Chỉnh ảnh · apple' })
  await expect(dialog.getByText('172 × 109px · Độ phân giải thấp')).toBeVisible()
  await dialog.getByLabel('Chọn tệp ảnh').setInputFiles({ name: 'apple-high.png', mimeType: 'image/png', buffer: high })
  await expect(dialog.locator('.curriculum-image-preview')).toHaveJSProperty('naturalWidth', 900)
  await expect(dialog.getByText('172 × 109px · Độ phân giải thấp')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Xong' }).click()
  await expect(panel.getByText('Không có từ vựng thuộc nhóm này.')).toBeVisible()
  await panel.getByLabel('Chất lượng ảnh').selectOption('excellent')
  await expect(panel.getByText('900 × 540px', { exact: false })).toBeVisible()
  await page.setViewportSize({ width: 360, height: 740 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

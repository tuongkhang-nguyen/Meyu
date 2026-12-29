import { expect, test } from '@playwright/test'
import { apiHeaders } from './storage-generation.js'

test('Magic Playground previews curriculum and saved images without opening a room', async ({ browser, baseURL }, testInfo) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true, reducedMotion: 'reduce' })
  const headers = apiHeaders(baseURL)
  const row = (fields, lessons = []) => ({ fields, lessons })
  const names = ['apple', 'whale', 'umbrella', 'green', 'rabbit', 'book', 'running', 'cloud', 'shoe', 'kite', 'fish', 'train']
  const writes = []
  const fetchedImages = new Set()
  const classifications = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (/^\/api\/(rooms|lessons\/[^/]+\/rooms|curricula\/rooms)(\/|$)/.test(path) && request.method() !== 'GET') writes.push(path)
    if (/^\/api\/lessons\/images\/[\da-f-]+$/i.test(path)) fetchedImages.add(path)
    if (path.endsWith('/classification')) classifications.push(path)
  })
  try {
    expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
    await page.goto('/')
    const art = await page.evaluate(() => Array.from({ length: 12 }, (_, index) => {
      const canvas = document.createElement('canvas')
      const [width, height] = [[180, 75], [80, 190], [115, 115]][index % 3]
      canvas.width = width
      canvas.height = height
      const paint = canvas.getContext('2d')
      if (index % 2 === 0) {
        paint.fillStyle = '#ffffff'
        paint.fillRect(0, 0, width, height)
      }
      paint.fillStyle = 'hsl(' + index * 29 + ' 65% 50%)'
      paint.beginPath()
      paint.ellipse(width / 2, height / 2, width * .37, height * .36, 0, 0, Math.PI * 2)
      paint.fill()
      return canvas.toDataURL().split(',')[1]
    }))
    const images = await Promise.all(art.map(async (data, index) => {
      const response = await page.request.post('/api/curricula/images', { headers, multipart: {
        name: names[index], image: { name: names[index] + '.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') },
      } })
      expect(response.status()).toBe(201)
      return response.json()
    }))
    expect((await page.request.post('/api/curricula', { headers, data: {
      revision: 0, info: row({ curriculum_code: 'magic-course', title: 'Magic course' }),
      tables: {
        Units: [row({ unit_code: 'magic-unit', title: 'Around us', unit_type: 'STANDARD', sort_order: '1' })],
        Lessons: [
          row({ lesson_code: 'magic-one', unit_code: 'magic-unit', title: 'Things and animals', lesson_type: 'WORDS', sort_order: '1' }),
          row({ lesson_code: 'magic-two', unit_code: 'magic-unit', title: 'Actions and colours', lesson_type: 'WORDS', sort_order: '2' }),
        ],
        Vocabulary: [
          ...images.map((image, index) => row({ vocabulary_code: names[index], word: names[index], image_key: image.key },
            [index < 3 ? 'magic-one' : 'magic-two'])),
          row({ vocabulary_code: 'no-image', word: 'house' }, ['magic-one']),
          row({ vocabulary_code: 'same-image', word: 'card', image_key: images[0].key }, ['magic-one']),
        ],
      },
    } })).ok()).toBe(true)
    const lesson = await page.request.post('/api/lessons', { headers, data: {
      name: 'My Playground cards', cards: images.slice(0, 3).map((image, index) =>
        ({ word: names[index], picture: { kind: 'UPLOAD', value: image.id } })),
    } })
    expect(lesson.ok()).toBe(true)

    await page.goto('/lessons?view=games')
    await page.getByRole('link', { name: /^Tìm đồ vật/ }).click()
    await page.getByRole('link', { name: 'Sử dụng trò chơi' }).click()
    await page.getByRole('link', { name: 'Học theo giáo trình' }).click()
    await page.getByRole('link', { name: /^Magic course/ }).click()
    await page.getByRole('link', { name: /^Around us/ }).click()
    await expect(page.getByText('12 từ có ảnh hợp lệ', { exact: true })).toBeVisible()
    await expect(page.getByText(/Bỏ qua 2 mục/)).toBeVisible()
    const classification = page.locator('.playground-classification')
    await expect(classification).toContainText('11/14 từ đã phân loại')
    await expect(classification).toContainText('Giữ bố cục chung')
    await classification.getByText('Xem phân loại', { exact: true }).click()
    await expect(classification.locator('li').filter({ hasText: 'whale' })).toContainText('Động vật')
    await expect(classification.locator('li').filter({ hasText: 'umbrella' })).toContainText('Chưa phân loại')
    await classification.getByText('Xem phân loại', { exact: true }).click()
    const scene = page.getByRole('group', { name: 'Magic Playground' })
    const objects = scene.getByRole('button')
    await expect(objects).toHaveCount(6)
    await expect.poll(() => scene.locator('img').evaluateAll(images => images.every(image => image.naturalWidth > 0))).toBe(true)
    expect(fetchedImages.size).toBeLessThanOrEqual(6)
    await expect(page.getByRole('button', { name: 'Mở phòng' })).toBeDisabled()

    // Every eligible word appears in one of the scenes, whatever the shape of its picture.
    const ratios = []
    for (const index of ['1', '0']) {
      await page.getByLabel('Cảnh xem trước').selectOption(index)
      await expect(objects).toHaveCount(6)
      await expect.poll(() => scene.locator('img').evaluateAll(images => images.every(image => image.naturalWidth > 0))).toBe(true)
      ratios.push(...await scene.locator('img').evaluateAll(images => images.map(image => image.naturalWidth / image.naturalHeight)))
    }
    expect(ratios.some(ratio => ratio < 1)).toBe(true)
    expect(ratios.some(ratio => Math.abs(ratio - 1) < .08)).toBe(true)
    expect(ratios.some(ratio => ratio > 1)).toBe(true)
    const placement = () => objects.evaluateAll(nodes => nodes.map(node => [node.dataset.object, node.getAttribute('style')]))
    const original = await placement()
    await objects.first().click()
    await expect(objects.first()).toHaveAttribute('aria-pressed', 'true')
    expect(await placement()).toEqual(original)
    await expect(scene.locator('.magic-objects')).toHaveCSS('animation-name', 'none')
    await page.locator('.playground-preview').screenshot({ path: testInfo.outputPath('playground-desktop.png') })

    for (const width of [768, 390, 360]) {
      await page.setViewportSize({ width, height: 820 })
      expect(await placement()).toEqual(original)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      expect(await scene.evaluate(stage => {
        const outer = stage.getBoundingClientRect()
        const bounds = [...stage.querySelectorAll('button')].map(node => node.getBoundingClientRect())
        return bounds.every((a, index) => a.width >= 64 && a.height >= 64 &&
          a.left >= outer.left && a.right <= outer.right && a.top >= outer.top && a.bottom <= outer.bottom &&
          bounds.slice(0, index).every(b => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top))
      })).toBe(true)
    }
    await objects.nth(1).tap()
    await expect(objects.nth(1)).toHaveAttribute('aria-pressed', 'true')
    await objects.nth(2).focus()
    await page.keyboard.press('Space')
    await expect(objects.nth(2)).toHaveAttribute('aria-pressed', 'true')
    await page.locator('.playground-preview').screenshot({ path: testInfo.outputPath('playground-mobile.png') })
    await expect(classification).toContainText('11/14 từ đã phân loại')
    expect(classifications).toEqual(['/api/curricula/classification'])

    await page.goto('/lessons?view=study&game=FIND_OBJECTS&source=curriculum&book=magic-course&unit=magic-unit&lesson=magic-one')
    await expect(page.getByText('3 từ có ảnh hợp lệ', { exact: true })).toBeVisible()
    await expect(classification).toContainText('2/5 từ đã phân loại')
    await expect(objects).toHaveCount(3)

    await page.route('**/api/lessons/images/' + images[0].id, route => route.abort('failed'))
    const prepared = await (await page.request.post('/api/lessons/images/objects', {
      headers, data: { ids: [images[0].id] },
    })).json()
    const firstAsset = prepared[images[0].id].key
    if (firstAsset) await page.route('**/images/objects/' + firstAsset, route => route.abort('failed'))
    await page.getByRole('navigation', { name: 'Đường dẫn buổi học' }).getByRole('link', { name: 'Bắt đầu buổi học' }).click()
    await page.getByRole('link', { name: 'Dùng bài học của tôi' }).click()
    await page.getByRole('link', { name: /^My Playground cards/ }).click()
    await expect(page.getByText('3 từ có ảnh hợp lệ', { exact: true })).toBeVisible()
    await expect(classification).toContainText('2/3 từ đã phân loại')
    await expect(objects).toHaveCount(3)
    await expect(page.getByText('Có ảnh chưa hiển thị được.', { exact: false })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible()
    await page.goto('/lessons')
    await page.getByRole('button', { name: 'Thao tác bài My Playground cards' }).click()
    await page.getByRole('link', { name: 'Chơi Tìm đồ vật', exact: true }).click()
    await expect(classification).toContainText('2/3 từ đã phân loại')
    expect(writes).toEqual([])
  } finally {
    await page.close()
  }
})

test('the standalone scene scales inside a narrow read-only or disabled monitor', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Bắt đầu buổi học/ }).waitFor()
  await page.evaluate(async () => {
    const resources = performance.getEntriesByType('resource')
    const moduleUrl = name => resources.find(entry => new URL(entry.name).pathname.endsWith('/' + name)).name
    const [{ default: ReactDOM }, { default: React }, { PlaygroundScene }, { buildScene }] = await Promise.all([
      import(moduleUrl('react-dom_client.js')), import(moduleUrl('react.js')),
      import('/src/playground.jsx'), import('/src/playground-scene.js'),
    ])
    const scene = buildScene(Array.from({ length: 12 }, (_, index) => ({
      vocabularyId: 'test-' + index, word: 'An object with a long accessible label ' + index, imageId: 'default-card.svg',
    })), 12, 42)
    const host = document.createElement('div')
    host.id = 'scene-monitor-test'
    host.style.width = '260px'
    host.dataset.selections = '0'
    document.body.append(host)
    const root = ReactDOM.createRoot(host)
    const props = { scene, imageRoot: '/art/', onSelect: () => host.dataset.selections++ }
    root.render(React.createElement(PlaygroundScene, { ...props, readOnly: true }))
    window.showDisabledPlayground = () => root.render(React.createElement(PlaygroundScene, { ...props, disabled: true }))
  })
  const monitor = page.locator('#scene-monitor-test')
  const stage = monitor.getByRole('group', { name: 'Magic Playground' })
  const objects = stage.getByRole('img')
  await expect(objects).toHaveCount(12)
  await expect(stage.getByRole('button')).toHaveCount(0)
  await objects.first().click()
  await expect(monitor).toHaveAttribute('data-selections', '0')
  await page.evaluate(() => window.showDisabledPlayground())
  await expect(stage.getByRole('button').first()).toBeDisabled()
  const first = await stage.getByRole('button').first().boundingBox()
  expect(first.width).toBeGreaterThanOrEqual(64)
  expect(first.height).toBeGreaterThanOrEqual(64)
})

import { expect, test } from '@playwright/test'
import { nameChild } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

// Real room integration; uses isolated test storage from playwright.config.js.
for (const [mode, selector] of [['LISTEN_PICTURE', '.option-grid img[data-learning-image]'],
  ['LUCKY_WHEEL', '.wheel-segment-picture img[data-learning-image]']]) {
  test(`${mode} preserves original image files and applies balanced rendering`, async ({ page: teacher, browser, baseURL }) => {
    const child = await browser.newPage({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, reducedMotion: 'reduce' })
    const headers = apiHeaders(baseURL)
    async function post(path, options) {
      const response = await teacher.request.post(path, { headers, ...options })
      expect(response.ok(), await response.text()).toBe(true)
      return response.json()
    }
    try {
      await teacher.goto('/')
      await post('/api/teacher-session', { data: {} })
      const generation = (await teacher.request.get('/api/lessons')).headers()['x-storage-generation']
      if (generation) headers['X-Storage-Generation'] = generation
      const pictures = []
      for (const [width, height] of [[172, 109], [900, 600]]) {
        const png = await teacher.evaluate(({ width, height }) => {
          const canvas = document.createElement('canvas')
          canvas.width = width; canvas.height = height
          const ctx = canvas.getContext('2d')
          ctx.fillStyle = '#39864e'; ctx.fillRect(2, 2, width - 4, height - 4)
          return canvas.toDataURL('image/png').split(',')[1]
        }, { width, height })
        pictures.push(await post('/api/lessons/images', { multipart: {
          image: { name: width + '.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
        } }))
      }
      const lesson = await post('/api/lessons', { data: { name: 'Image quality ' + mode, cards: pictures.map((picture, index) => ({
        word: ['apple', 'banana'][index], meaning: ['quả táo', 'quả chuối'][index], picture, readPrompt: ['Touch the apple.', 'Touch the banana.'][index],
      })) } })
      const { room } = await post('/api/lessons/' + lesson.id + '/rooms', { data: {
        teacherName: 'Mai', mode, choiceCount: 2, introduceWords: false, autoReveal: false,
        ...(mode === 'LUCKY_WHEEL' && { wheel: { mode: 'PICTURE_CHALLENGE', permission: 'TEACHER', size: 4, acceptFewer: true } }),
      } })
      await Promise.all([teacher.goto('/teacher/' + room.code), child.goto(baseURL + '/join/' + room.code)])
      await nameChild(child, 'An')
      await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
      await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
      const images = child.locator(selector)
      await expect(images).toHaveCount(2)
      for (const [width, height] of [[360, 740], [1440, 900]]) {
        await child.setViewportSize({ width, height })
        await expect.poll(() => images.evaluateAll(nodes => nodes.map(image => ({ natural: image.naturalWidth,
          height: image.naturalHeight, policy: image.dataset.learningImage,
          limit: image.style.getPropertyValue('--learning-image-width'), fit: getComputedStyle(image).objectFit,
        })).sort((a,b) => a.natural - b.natural))).toEqual([
          { natural: 172, height: 109, policy: 'balanced', limit: '258px', fit: 'contain' },
          { natural: 900, height: 600, policy: 'balanced', limit: '1350px', fit: 'contain' },
        ])
        for (const image of await images.all()) {
          expect(await image.evaluate(img => img.clientWidth <= img.naturalWidth * 1.5 + 1)).toBe(true)
          await expect(image).toHaveAttribute('src', new RegExp('/api/rooms/' + room.code + '/images/'))
        }
        expect(await child.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
      }
    } finally { await child.close() }
  })
}

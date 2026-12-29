import { expect, test } from '@playwright/test'
import { nameChild } from './room-entry.js'
import { lessonGameGroups } from '../src/lesson.js'
import { apiHeaders } from './storage-generation.js'

const desktop = [[1280, 720], [1366, 768], [1440, 900], [1920, 1080]]
const compact = [[768, 900], [360, 740], [740, 360], [1024, 576]]
const childStage = '.teaching-board > :is(.play-board, .find-round, .mystery-round, .wheel-workspace, .sentence-round)'
const layout = expect.configure({ soft: true, timeout: 2500 })

test('live stages fit teacher and pupil viewports for every registered game', async ({ page: teacher, browser, baseURL }) => {
  test.setTimeout(300_000)
  let child
  const headers = apiHeaders(baseURL)
  async function post(path, data) {
    const response = await teacher.request.post(path, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    return response.json()
  }
  async function join(page, code, name, avatar) {
    await page.goto('/join/' + code)
    await expect(page.getByRole('textbox', { name: 'Tên của con' })).toBeVisible({ timeout: 10_000 })
    await nameChild(page, name)
    await page.getByRole('button', { name: 'Chọn ' + avatar, exact: true }).click()
    await expect(page.locator('[data-self="true"]')).toContainText(name)
  }
  async function checkViewport(page, width, height, label, fits) {
    await page.setViewportSize({ width, height })
    await layout.poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: label + ' horizontal overflow' }).toBeLessThanOrEqual(width)
    if (fits) {
      await layout.poll(() => page.evaluate(() => document.documentElement.scrollHeight), { message: label + ' vertical overflow' }).toBeLessThanOrEqual(height + 1)
    }
  }
  async function checkScene(page, label, touch) {
    const measurements = await page.locator('.find-round .magic-object').evaluateAll(nodes => {
      const stage = nodes[0]?.closest('.magic-playground').getBoundingClientRect()
      const items = nodes.map(node => node.getBoundingClientRect())
      return {
        contained: items.every(item => item.left >= stage.left && item.top >= stage.top &&
          item.right <= stage.right && item.bottom <= stage.bottom),
        overlapping: items.some((item, index) => items.slice(index + 1).some(other =>
          item.left < other.right && item.right > other.left && item.top < other.bottom && item.bottom > other.top)),
        touchSize: items.every(item => item.width >= 64 && item.height >= 64),
      }
    })
    layout(measurements.contained, label + ' contained objects').toBe(true)
    layout(measurements.overlapping, label + ' overlapping hit areas').toBe(false)
    if (touch) layout(measurements.touchSize, label + ' 64px touch targets').toBe(true)
  }
  try {
    await post('/api/teacher-session', {})
    await teacher.goto('/', { waitUntil: 'networkidle' })
    const words = ['schoolbag', 'pencil', 'pen', 'ruler', 'rubber', 'book', 'folder', 'desk', 'chair', 'marker', 'glue', 'notebook']
    const pictures = await teacher.evaluate(count => Array.from({ length: count }, (_, index) => {
      const canvas = document.createElement('canvas')
      canvas.width = 110 + (index % 3) * 12
      canvas.height = 110
      const paint = canvas.getContext('2d')
      paint.fillStyle = 'hsl(' + index * 27 + ' 70% 42%)'
      paint.fillRect(15, 22, 30 + index * 4, 54)
      return canvas.toDataURL().split(',')[1]
    }), words.length)
    const cards = await Promise.all(words.map(async (word, index) => {
      const response = await teacher.request.post('/api/lessons/images', { headers, multipart: {
        image: { name: word + '.png', mimeType: 'image/png', buffer: Buffer.from(pictures[index], 'base64') },
      } })
      expect(response.status()).toBe(201)
      return { word, meaning: 'Từ số ' + (index + 1), readPrompt: 'Find the ___ in picture ' + (index + 1) + '.', picture: await response.json() }
    }))
    const lesson = await post('/api/lessons', { name: 'School objects', cards })
    const ten = await post('/api/lessons', { name: 'Ten objects', cards: cards.slice(0, 10) })
    const variants = ['FARM', ...lessonGameGroups.flatMap(group => group.modes)].map(mode => ({ mode }))
    const findVariants = [4, 6].map(count => ({ mode: 'FIND_OBJECTS', count }))
    const requestedMode = process.env.QUEST_VIEWPORT_MODE
    const scenarios = [...variants, ...findVariants].filter(({ mode }) => !requestedMode || requestedMode.split(',').includes(mode))
    expect(scenarios.length).toBeGreaterThan(0)
    for (const { mode, count } of scenarios) {
      const label = count ? mode + ' ' + count : mode
      await test.step(label, async () => {
        await child?.close()
        child = await browser.newPage()
        await Promise.all([teacher.setViewportSize({ width: 1280, height: 720 }), child.setViewportSize({ width: 1280, height: 720 })])
        const lessonId = count === 10 ? ten.id : lesson.id
        const created = mode === 'FARM' ? await post('/api/rooms', { mode, teacherName: 'Mai' })
          : await post('/api/lessons/' + lessonId + '/rooms', {
            mode, choiceCount: 2, introduceWords: false, teacherName: 'Mai',
            ...(mode === 'MISSING_LETTERS' && { letters: { difficulty: 'HARD', showPicture: true } }),
            ...(mode === 'GUESS_PICTURE' && { mystery: { auto: true, gridSize: 10, answerMode: 'CHOICE', answerCount: 4 } }),
            ...(count && { findObjects: { count: count === 10 ? 12 : count, mode: 'LISTEN_READ', acceptFewer: count === 10 } }),
          })
        const { code } = created.room
        const api = '/api/rooms/' + code
        const state = async () => (await (await teacher.request.get(api)).json())
        await teacher.goto('/teacher/' + code)
        await join(child, code, 'An', 'Thỏ')
        await expect(teacher.getByRole('region', { name: 'Phòng chờ' })).toBeInViewport()
        await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
        // Word Race draws its own track, without the shared question header and board.
        const race = mode.startsWith('WORD_RACE')
        if (race) await expect.poll(async () => (await state()).room.state).not.toBe('LOBBY')
        else {
          await expect(teacher.locator('.teacher-main .teacher-game-header')).toBeVisible()
          await expect(child.locator(childStage)).toBeVisible()
        }
        if (count || mode === 'GUESS_PICTURE') {
          const start = teacher.getByRole('button', { name: 'Bắt đầu câu hỏi', exact: true })
          await layout(start, label + ' ready action').toBeInViewport()
          await start.click()
        }
        if (mode === 'GUESS_PICTURE') {
          await child.getByRole('button', { name: 'I KNOW!' }).click()
          await expect(child.getByRole('group', { name: 'Phương án trả lời' }).getByRole('button')).toHaveCount(4)
        }
        const before = (await state()).round
        if (count) await expect(child.locator('.find-round button.magic-object')).toHaveCount(count)
        for (const [width, height] of [...desktop, ...compact]) {
          const fits = desktop.some(viewport => viewport[0] === width)
          await checkViewport(teacher, width, height, label + ' teacher ' + width, fits)
          await checkViewport(child, width, height, label + ' pupil ' + width, fits)
          if (count) {
            await checkScene(teacher, label + ' teacher ' + width, false)
            await checkScene(child, label + ' pupil ' + width, true)
          }
          if (fits && !race) {
            await layout(teacher.getByRole('region', { name: /Điều khiển (câu hiện tại|vòng quay)/ }), label + ' actions ' + width).toBeInViewport({ ratio: 1 })
            await layout(child.locator(childStage), label + ' full pupil stage ' + width).toBeInViewport({ ratio: 1 })
          }
        }
        await Promise.all([teacher.setViewportSize({ width: 1280, height: 720 }), child.setViewportSize({ width: 1280, height: 720 })])
        if (mode === 'GUESS_PICTURE' || count === 12) {
          await expect(teacher.locator('.teacher-main')).toBeVisible()
          await checkViewport(teacher, 1280, 720, label + ' resized', true)
          const after = (await state()).round
          expect(after.attemptId).toBe(before.attemptId)
          if (count) expect(after.findObjects.scene).toEqual(before.findObjects.scene)
        }
      })
    }
  } finally {
    await child?.close()
  }
})

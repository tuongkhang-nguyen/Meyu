import { expect, test } from '@playwright/test'
import { pictureAction } from './editor.js'
import { nameChild } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

test.use({ launchOptions: {
  executablePath: process.env.QUEST_BROWSER_PATH,
  args: ['--enable-unsafe-swiftshader'],
} })

async function classroom(teacher, child, baseURL, pickUmbrella = false) {
  const headers = apiHeaders(baseURL)
  expect((await teacher.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  const png = await teacher.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 16
    const drawing = canvas.getContext('2d')
    drawing.fillStyle = '#479bc8'
    drawing.fillRect(3, 2, 10, 10)
    drawing.fillRect(3, 9, 13, 4)
    return canvas.toDataURL().split(',')[1]
  })
  const uploaded = await teacher.request.post('/api/lessons/images', {
    headers, multipart: { image: { name: 'boot.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') } },
  })
  expect(uploaded.status()).toBe(201)
  const picture = await uploaded.json()
  const saved = await teacher.request.post('/api/lessons', { headers, data: {
    name: 'Bàn học trời mưa',
    cards: [
      { word: 'umbrella', picture: pickUmbrella ? null : { kind: 'EMOJI', value: '☂️' }, readPrompt: 'Touch the umbrella.' },
      { word: 'boot', picture, readPrompt: 'Touch the boot.' },
    ],
  } })
  expect(saved.status()).toBe(201)
  const lesson = await saved.json()
  if (pickUmbrella) {
    await teacher.goto('/lessons/' + lesson.id)
    const card = teacher.locator('.lesson-card').first()
    await pictureAction(card, 'Chọn hình có sẵn')
    await card.getByRole('button', { name: 'Chọn hình ☂️', exact: true }).click()
    await teacher.getByRole('button', { name: 'Lưu bài', exact: true }).click()
    await expect(teacher.locator('.saved-status')).toContainText('Đã lưu')
  }
  const opened = await teacher.request.post('/api/lessons/' + lesson.id + '/rooms', { headers, data: {
    teacherName: 'Mai', mode: 'LISTEN_PICTURE', choiceCount: 2, introduceWords: true, autoReview: false,
  } })
  expect(opened.status()).toBe(201)
  const { room } = await opened.json()
  const api = '/api/rooms/' + room.code
  await Promise.all([teacher.goto('/teacher/' + room.code), child.goto(baseURL + '/join/' + room.code)])
  await nameChild(child, 'An')
  await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
  await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  return { api, picture, headers, room }
}

async function startChoices(teacher, child) {
  await teacher.getByRole('button', { name: 'Thẻ tiếp theo', exact: true }).click()
  await expect(child.getByRole('heading', { name: 'boot', exact: true })).toBeVisible()
  await teacher.getByRole('button', { name: 'Vào chơi', exact: true }).click()
  await expect(child.locator('.toy-desk .option-grid[data-preparing]')).toHaveCSS('opacity', '0')
  await expect(child.locator('.option-grid button').first()).toBeEnabled()
}

test('one pupil sees a live 3D desk, chooses a picture and keeps the pronunciation controls after reveal', async ({ page: teacher, browser, baseURL }, testInfo) => {
  const child = await browser.newPage({ viewport: { width: 360, height: 740 }, hasTouch: true })
  try {
    await teacher.setViewportSize({ width: 1120, height: 820 })
    const sceneRequests = []
    const frames = []
    const transmitted = []
    teacher.on('websocket', socket => socket.on('framesent', frame => {
      if (typeof frame.payload === 'string' && frame.payload.startsWith('p ')) transmitted.push(JSON.parse(frame.payload.slice(2)))
    }))
    child.on('websocket', socket => socket.on('framereceived', frame => {
      if (typeof frame.payload === 'string' && frame.payload.startsWith('p ')) frames.push(JSON.parse(frame.payload.slice(2)))
    }))
    teacher.on('request', request => { if (request.url().includes('desk-scene')) sceneRequests.push(request.url()) })
    await child.addInitScript(() => {
      window.deskSpeech = 0
      Object.defineProperty(window, 'speechSynthesis', { value: {
        getVoices: () => [{ lang: 'en-US' }], cancel() {}, speak() { window.deskSpeech++ },
      } })
    })
    const { api, picture, headers, room } = await classroom(teacher, child, baseURL, true)
    const desk = child.locator('.toy-desk')
    const pointer = child.locator('.live-teacher-pointer')
    const point = teacher.getByRole('button', { name: 'Con trỏ của cô', exact: true })
    const word = teacher.locator('[data-pointer-target="intro-word"]')
    await expect(desk).toHaveAttribute('data-renderer', '3d')
    await expect(desk.locator('[data-model="umbrella"]')).toBeVisible()
    const before = await (await child.request.get(api)).json()
    const forged = { g: room.gameId, s: before.intro.stepId, r: 'INTRO', t: 'intro-word', x: .5, y: .5 }
    await child.evaluate(({ code, payload }) => new Promise((resolve, reject) => {
      const socket = new WebSocket('/ws/rooms/' + code)
      let synced = false
      socket.onerror = reject
      socket.onmessage = () => {
        if (synced) { socket.close(); resolve(); return }
        synced = true
        socket.send('p ' + JSON.stringify(payload))
        socket.send('sync')
      }
    }), { code: room.code, payload: forged })
    await expect(pointer).toBeHidden()
    expect(frames).toHaveLength(0)
    await expect(teacher.locator('.teacher-synced-board [data-pointer-target="intro-word"]')).toBeVisible()
    await expect(teacher.locator('.teacher-synced-board .classroom-sidekick, .teacher-synced-board .reward-hud')).toHaveCount(0)
    await point.click()
    await expect(point).toHaveAttribute('aria-pressed', 'true')
    await word.hover()
    await expect.poll(() => transmitted.length).toBeGreaterThan(0)
    await expect.poll(() => frames.length, 'Sent ' + JSON.stringify(transmitted)).toBeGreaterThan(0)
    await expect(pointer).toBeVisible()
    await expect(pointer).toHaveAttribute('data-target', 'intro-word')
    await expect(teacher.locator('.live-teacher-pointer')).toBeVisible()
    const childWord = child.locator('[data-pointer-target="intro-word"]')
    const box = await childWord.boundingBox()
    const placement = await pointer.evaluate(node => {
      const { e: x, f: y } = new DOMMatrix(node.style.transform)
      return { x, y }
    })
    expect(Math.abs(placement.x - (box.x + box.width / 2))).toBeLessThan(2)
    expect(Math.abs(placement.y - (box.y + box.height / 2))).toBeLessThan(2)
    await word.click()
    await expect.poll(() => frames.some(frame => frame.p === true)).toBe(true)
    expect((await (await child.request.get(api)).json()).room.revision).toBe(before.room.revision)
    await child.screenshot({ path: testInfo.outputPath('umbrella-3d-360.png') })
    await child.context().setOffline(true)
    await expect(pointer).toBeHidden()
    await child.context().setOffline(false)
    await expect(child.locator('.connection')).toHaveCount(0)
    await expect(pointer).toBeHidden()
    await teacher.mouse.move(2, 2)
    await word.hover()
    await expect(pointer).toBeVisible()
    await child.reload()
    await expect(desk).toHaveAttribute('data-renderer', '3d')
    await expect(pointer).toBeHidden()
    await expect(desk.locator('.toy-card')).toHaveAttribute('data-place', 'false')
    await teacher.mouse.move(2, 2)
    await word.hover()
    await expect(pointer).toBeVisible()
    await teacher.getByRole('button', { name: 'Thẻ tiếp theo', exact: true }).click()
    await expect(child.getByRole('heading', { name: 'boot', exact: true })).toBeVisible()
    await expect(pointer).toBeHidden()
    await expect(point).toHaveAttribute('aria-pressed', 'false')
    const monitor = teacher.locator('.teacher-synced-board')
    const observedWord = monitor.locator('[data-pointer-target="intro-word"]')
    await expect(observedWord).toHaveText('boot')
    await point.click()
    await observedWord.hover()
    await expect(teacher.locator('.live-teacher-pointer')).toBeVisible()
    await expect(pointer).toBeVisible()
    await point.click()
    await expect(pointer).toBeHidden()
    const photo = desk.locator('.toy-card img')
    await expect(photo).toHaveAttribute('src', api + '/images/' + picture.value)
    await expect.poll(() => photo.evaluate(image => image.complete && image.naturalWidth === 16)).toBe(true)
    await expect(photo).toHaveAttribute('data-source-sized', 'true')
    expect(await photo.evaluate(image => image.clientWidth)).toBeLessThanOrEqual(24)
    await child.screenshot({ path: testInfo.outputPath('uploaded-card-3d-360.png') })
    await teacher.getByRole('button', { name: 'Vào chơi', exact: true }).click()
    await expect(desk.locator('.option-grid button').first()).toBeEnabled()
    const snapshot = await (await child.request.get(api)).json()
    expect(snapshot).not.toHaveProperty('answer')
    expect(snapshot).not.toHaveProperty('deskCue')
    const correct = snapshot.spokenPrompt.includes('umbrella') ? 'umbrella' : 'boot'
    const index = snapshot.round.options.findIndex(id => snapshot.round.pictures[id].value === (correct === 'umbrella' ? '☂️' : picture.value))
    expect(index).toBeGreaterThanOrEqual(0)
    const selected = desk.locator('.option-grid button').nth(index)
    const attempt = { gameId: room.gameId, roundId: snapshot.round.roundId, attemptId: snapshot.round.attemptId }
    await expect(point).toHaveAttribute('aria-pressed', 'false')
    await expect(teacher.getByRole('button', { name: 'Nói về hình này' })).toHaveCount(0)
    const unauthorized = await child.request.post(api + '/commands', { headers, data: { ...attempt, command: 'ASK_ABOUT_PICTURE' } })
    expect(unauthorized.status()).toBe(403)

    const sidekick = child.locator('.classroom-sidekick')
    let release
    const held = new Promise(resolve => { release = resolve })
    await child.route('**/choices', async route => { await held; await route.continue() }, { times: 1 })
    try {
      const before = await selected.boundingBox()
      expect(before.width).toBeGreaterThanOrEqual(56)
      expect(before.height).toBeGreaterThanOrEqual(56)
      await selected.press('Enter')
      await expect(sidekick).toHaveAttribute('data-reaction', 'sending')
      await expect(selected).toHaveAttribute('aria-pressed', 'false')
      const pending = await selected.boundingBox()
      expect({ x: pending.x, y: pending.y }).toEqual({ x: before.x, y: before.y })
    } finally {
      release()
    }
    await expect(sidekick).toHaveAttribute('data-reaction', 'waiting')
    await expect(teacher.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
    await expect(child.locator('.answer-revealed')).toHaveCount(0)
    await child.reload()
    await expect(sidekick).toHaveAttribute('data-reaction', 'waiting')
    await expect(desk.locator('[data-confirmed="true"]')).toHaveCount(0)

    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await expect(desk.locator('.answer-revealed .toy-card-word')).toHaveText(correct)
    await point.click()
    await teacher.locator('.teacher-synced-board .answer-revealed').locator('img, .choice-picture').hover({ force: true })
    await expect(pointer).toBeVisible()
    await point.click()
    await expect(pointer).toBeHidden()
    await expect(teacher.getByRole('button', { name: 'Nói về hình này', exact: true })).toHaveCount(0)
    await expect(child.getByRole('button', { name: 'Nghe từ đúng', exact: true })).toBeVisible()
    await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
    await expect(child.locator('.gameplay-progress')).toHaveText('Câu 2/2')
    await expect(pointer).toBeHidden()
    await expect(desk.locator('.option-grid button').first()).toBeEnabled()
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    expect(await child.evaluate(() => window.deskSpeech)).toBe(0)
    expect(sceneRequests).toEqual([])
  } finally {
    await child.close()
  }
})

for (const variant of ['reduced motion', 'without WebGL']) {
  const condition = variant === 'reduced motion' ? 'with reduced motion' : variant
  test('the static desk completes a lesson ' + condition, async ({ page: teacher, browser, baseURL }, testInfo) => {
    const child = await browser.newPage({
      viewport: { width: 360, height: 740 },
      reducedMotion: variant === 'reduced motion' ? 'reduce' : 'no-preference',
    })
    try {
      const sceneRequests = []
      child.on('request', request => { if (request.url().includes('desk-scene')) sceneRequests.push(request.url()) })
      if (variant === 'without WebGL') {
        await child.addInitScript(() => {
          const context = HTMLCanvasElement.prototype.getContext
          HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
            return kind.startsWith('webgl') ? null : context.call(this, kind, ...args)
          }
        })
      }
      await classroom(teacher, child, baseURL)
      const desk = child.locator('.toy-desk')
      await expect(desk).toHaveAttribute('data-renderer', '2d')
      await expect(desk.getByText('☂️', { exact: true })).toBeVisible()
      await teacher.getByRole('button', { name: 'Con trỏ của cô' }).click()
      await teacher.locator('[data-pointer-target="intro-word"]').hover()
      const pointer = child.locator('.live-teacher-pointer')
      await expect(pointer).toBeVisible()
      await expect(pointer).toHaveCSS('animation-name', 'none')
      if (variant === 'reduced motion') expect(sceneRequests).toEqual([])
      await startChoices(teacher, child)
      for (const label of ['Câu tiếp theo', 'Hoàn thành bài']) {
        await expect(desk).toHaveAttribute('data-renderer', '2d')
        await desk.locator('.option-grid button').first().click()
        await expect(teacher.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
        await teacher.getByRole('button', { name: 'Hiện đáp án' }).click()
        await expect(desk.locator('.answer-revealed .toy-card-word')).toBeVisible()
        await teacher.getByRole('button', { name: label, exact: true }).click()
      }
      await expect(child.getByRole('heading', { name: 'Cả lớp đã học xong!' })).toBeVisible()
      await child.screenshot({ path: testInfo.outputPath('static-desk-finish-360.png') })
    } finally {
      await child.close()
    }
  })
}

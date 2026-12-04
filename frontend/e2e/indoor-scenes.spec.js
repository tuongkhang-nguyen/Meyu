import { expect, test } from '@playwright/test'
import { inviteLink, nameChild } from './room-entry.js'

const fixtures = [
  ['PLAYROOM', 'Playroom', 'Phòng đồ chơi', 'My toys', ['ball', 'doll', 'teddy', 'toy car', 'robot', 'kite']],
  ['KITCHEN', 'Kitchen', 'Nhà bếp', 'Food and drinks', ['apple', 'banana', 'orange', 'milk', 'bread', 'cup', 'plate', 'spoon']],
  ['BEDROOM', 'Bedroom', 'Phòng ngủ', 'Clothes', ['shirt', 'dress', 'trousers', 'shoes', 'hat', 'pillow', 'blanket', 'bag']],
]
const previewPath = '/api/scene-templates/find-preview'

async function fixtureLesson(page, headers, name, words) {
  await page.goto('/')
  const cards = []
  for (const [number, word] of words.entries()) {
    const png = await page.evaluate(index => {
      const canvas = document.createElement('canvas')
      canvas.width = 140
      canvas.height = 120
      const context = canvas.getContext('2d')
      if (index % 3 === 0) {
        for (let x = 0; x < 140; x += 10) for (let y = 0; y < 120; y += 10) {
          context.fillStyle = ['#a95f6c', '#31647a', '#dfbd82'][(x / 10 + y / 10 + index) % 3]
          context.fillRect(x, y, 10, 10)
        }
        context.fillStyle = '#426782'
      } else context.fillStyle = 'hsl(' + (index * 41) + ' 52% 46%)'
      context.beginPath()
      context.ellipse(70, 64, 35 + index * 2, 36, -.2, 0, 2 * Math.PI)
      context.fill()
      context.fillStyle = '#f6d59e'
      context.fillRect(39, 59, 62, 10 + index)
      return canvas.toDataURL().split(',')[1]
    }, number)
    const image = await page.request.post('/api/lessons/images', { headers, multipart: {
      image: { name: word + '.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
    } })
    expect(image.ok()).toBe(true)
    cards.push({ word, picture: await image.json() })
  }
  const lesson = await page.request.post('/api/lessons', { headers, data: { name, cards } })
  expect(lesson.ok()).toBe(true)
  return (await lesson.json()).id
}

const geometry = scene => scene.objects.map(({ id, ...fields }) => fields)

for (const [environment, name, label, lessonName, words] of fixtures) {
  test(name + ' resolves and shares the authoritative scene with pupil and monitor', async ({ page: teacher, browser, baseURL }, testInfo) => {
    test.setTimeout(120_000)
    const headers = { Origin: baseURL }
    expect((await teacher.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
    const templates = await (await teacher.request.get('/api/scene-templates')).json()
    expect(templates).toEqual(expect.arrayContaining([
      expect.objectContaining({ value: environment, label, thumbnail: '/art/indoor/' + environment.toLowerCase() + '.svg' }),
    ]))
    const lessonId = await fixtureLesson(teacher, headers, lessonName, words)
    await teacher.goto('/lessons?view=study&game=FIND_OBJECTS&source=lessons&saved=' + lessonId + '&configure=1')
    const selector = teacher.getByLabel('Bối cảnh trò chơi')
    await expect(selector).toHaveValue('MAGIC_PLAYGROUND')
    const inContext = (response, selected) => new URL(response.url()).pathname === previewPath &&
      response.request().postDataJSON().settings.environment === selected
    const auto = teacher.waitForResponse(response => inContext(response, 'AUTO'))
    await selector.selectOption('AUTO')
    const automatic = await (await auto).json()
    expect(automatic.fallback ?? null).toBeNull()
    const stage = teacher.getByRole('group', { name: 'Sân ' + name })
    await expect(stage.locator('.classroom-object')).toHaveCount(6)
    await expect(teacher.locator('.scene-thumbnail')).toHaveAttribute('src', templates.find(template => template.value === environment).thumbnail)
    await expect(stage.locator('.classroom-art')).toHaveJSProperty('naturalWidth', 1000)
    expect(automatic.scenes.map(scene => scene.template.id)).toEqual(Array(automatic.scenes.length).fill(environment.toLowerCase()))
    const manual = teacher.waitForResponse(response => inContext(response, environment))
    await selector.selectOption(environment)
    const expected = await (await manual).json()
    expect(expected.proof).toBe(automatic.proof)
    if (environment !== 'PLAYROOM') {
      const quickMagic = teacher.getByRole('checkbox', { name: 'Dùng Sân chơi phép thuật cho lượt này' })
      await quickMagic.check()
      await expect(teacher.getByRole('group', { name: 'Magic Playground' }).locator('button')).toHaveCount(6)
      await expect(selector).toHaveValue(environment)
      await quickMagic.uncheck()
      await expect(stage.locator('.classroom-object')).toHaveCount(6)
    }
    await expect.poll(() => stage.locator('.classroom-exhibit img').evaluateAll(images =>
      images.length === 6 && images.every(image => image.naturalWidth > 0))).toBe(true)
    await stage.screenshot({ path: testInfo.outputPath(environment.toLowerCase() + '-preview.png') })
    if (environment !== 'PLAYROOM') await teacher.getByRole('radio', { name: 'Công bố ngay' }).check()
    await teacher.getByLabel('Tên giáo viên').fill('Mai')
    await teacher.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    const invite = await inviteLink(teacher)
    const api = invite.replace('/join/', '/api/rooms/')
    const child = await browser.newPage({ viewport: { width: 360, height: 790 }, hasTouch: true })
    const wires = []
    let sockets = 0
    child.on('websocket', socket => {
      if (!socket.url().includes('/ws/rooms/')) return
      sockets++
      socket.on('framereceived', frame => {
        try {
          const state = JSON.parse(frame.payload)
          if (state.round?.findObjects) wires.push(state.round.findObjects)
        } catch {}
      })
    })
    try {
      await child.goto(invite)
      await nameChild(child, 'An')
      await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
      await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
      const childStage = child.getByRole('group', { name: 'Sân ' + name })
      await expect(childStage.locator('button')).toHaveCount(6)
      const teacherState = (await (await teacher.request.get(api)).json()).round.findObjects
      const scene = teacherState.scene
      expect(geometry(scene)).toEqual(geometry(expected.scenes[0]))
      await expect.poll(() => wires.at(-1)?.scene.id).toBe(scene.id)
      expect(wires.at(-1).scene).toEqual(scene)
      expect(wires.at(-1).target ?? null).toBeNull()
      expect(wires.at(-1).players ?? null).toBeNull()
      expect(scene.objects.every(item => !('zoneId' in item) && !('slotId' in item) && !('word' in item))).toBe(true)
      for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080], [768, 850], [360, 790], [740, 360]]) {
        await teacher.setViewportSize({ width, height })
        expect(await teacher.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        const box = await stage.boundingBox()
        expect(box.width / box.height).toBeCloseTo(1.6, 2)
      }
      await teacher.setViewportSize({ width: 1280, height: 800 })
      expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
      const hitTargets = await childStage.locator('button').evaluateAll(buttons => buttons.map(button => {
        const { width, height } = button.getBoundingClientRect()
        return [width, height]
      }))
      expect(hitTargets.every(([width, height]) => width >= 63.9 && height >= 63.9)).toBe(true)
      const monitor = teacher.locator('.teacher-synced-board').getByRole('group', { name: 'Sân ' + name })
      await expect(monitor.locator('[data-object="' + teacherState.target + '"]')).toBeVisible()
      await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
      const correct = environment === 'KITCHEN'
      const chosen = correct ? teacherState.target : scene.objects.find(item => item.id !== teacherState.target).id
      const option = childStage.locator('[data-object="' + chosen + '"]')
      await option.click()
      await expect(option).toBeDisabled()
      if (environment === 'PLAYROOM') {
        await expect.poll(() => wires.some(frame => frame.self?.awaiting)).toBe(true)
        expect(wires.find(frame => frame.self?.awaiting).self.correct ?? null).toBeNull()
        const previous = sockets
        await child.context().setOffline(true)
        await child.context().setOffline(false)
        await expect.poll(() => sockets).toBeGreaterThan(previous)
        await teacher.getByRole('button', { name: 'Công bố kết quả cho An' }).click()
      }
      await expect(option).toHaveAttribute('data-feedback', correct ? 'correct' : 'wrong')
      await child.reload()
      await expect(option).toHaveAttribute('data-feedback', correct ? 'correct' : 'wrong')
      expect((await (await child.request.get(api)).json()).round.findObjects.scene).toEqual(scene)
      if (environment === 'PLAYROOM') {
        const active = await (await teacher.request.get(api)).json()
        expect((await teacher.request.post(api + '/commands', { headers, data: { command: 'STOP', gameId: active.room.gameId } })).ok()).toBe(true)
        const change = teacher.getByRole('button', { name: 'Đổi bài hoặc đổi kiểu chơi', exact: true })
        const dialog = teacher.getByRole('dialog', { name: 'Chọn bài và kiểu chơi' })
        for (const [value, group] of [['MAGIC_PLAYGROUND', 'Magic Playground'], [environment, 'Sân ' + name]]) {
          await change.click()
          await dialog.getByLabel('Bối cảnh trò chơi').selectOption(value)
          await expect(dialog.getByRole('group', { name: group })).toBeVisible()
          await dialog.getByRole('button', { name: 'Áp dụng thay đổi' }).click()
          await expect(dialog).toBeHidden()
          const updated = await (await teacher.request.get(api)).json()
          expect(updated.room).toMatchObject({ code: active.room.code, state: 'LOBBY' })
          expect(updated.players.map(player => player.id)).toEqual(active.players.map(player => player.id))
        }
      }
    } finally { await child.close() }
  })
}

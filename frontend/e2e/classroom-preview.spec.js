import { expect, test } from '@playwright/test'
import { inviteLink, nameChild, expectGameplayInViewport } from './room-entry.js'

const templateUrl = '/api/scene-templates'
const placementUrl = '/api/scene-templates/find-preview'
const vocabulary = [
  ['bag', 145, 160], ['book', 128, 148], ['bookcase', 110, 170], ['pencil', 225, 38], ['rubber', 105, 74],
  ['window', 156, 133], ['ruler', 230, 32], ['door', 125, 255], ['folder', 200, 125, true], ['pen', 35, 200],
  ['chair', 130, 150], ['idea', 160, 122, true], ['desks', 135, 145],
]

async function uploadVocabulary(page, headers) {
  const cards = []
  for (const [index, [word, width, height, opaque]] of vocabulary.entries()) {
    const png = await page.evaluate(({ width, height, opaque, index }) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (opaque) {
        for (let y = 0; y < height; y += 10) for (let x = 0; x < width; x += 10) {
          context.fillStyle = ['#225276', '#eacc77', '#df8593'][(x / 10 + y / 10 + index) % 3]
          context.fillRect(x, y, 10, 10)
        }
      } else {
        context.fillStyle = 'hsl(' + index * 41 % 360 + ' 48% 43%)'
        context.roundRect(3, 3, width - 6, height - 6, 6)
        context.fill()
        context.fillStyle = '#f5ebd7'
        context.fillRect(width * .2, height * .2, width * .6, height * .19)
      }
      return canvas.toDataURL().split(',')[1]
    }, { width, height, opaque, index })
    const response = await page.request.post('/api/lessons/images', { headers, multipart: {
      image: { name: word + '.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
    } })
    expect(response.ok()).toBe(true)
    cards.push({ word, picture: await response.json() })
  }
  return cards
}

test('Classroom preview, live snapshot, pupils and monitor share a server plan', async ({ page: teacher, browser, baseURL, request }) => {
  test.setTimeout(180_000)
  const headers = { Origin: baseURL }
  expect((await request.get(templateUrl)).status()).toBe(403)
  expect((await teacher.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  await teacher.goto('/')
  const [an, bao] = await Promise.all([360, 768].map(width => browser.newPage({ viewport: { width, height: 820 } })))
  try {
    const cards = await uploadVocabulary(teacher, headers)
    async function lesson(name, cards) {
      const res = await teacher.request.post('/api/lessons', { headers, data: { name, cards } })
      expect(res.ok()).toBe(true)
      return (await res.json()).id
    }
    const lessonId = await lesson('School things', cards.slice(0, 10))
    const mixedId = await lesson('School mixed', [cards[0], cards[1], cards[2], cards[12]])
    const sceneSetting = { count: 4, environment: 'CLASSROOM', sceneSeed: 1, acceptFewer: false }
    const incompatible = await teacher.request.post(placementUrl, { headers, data: { lessonId: mixedId, settings: sceneSetting } })
    expect((await incompatible.json()).fallback).toBe('DECORATION_CONFLICT')
    const rejected = await teacher.request.post('/api/lessons/' + mixedId + '/rooms', { headers,
      data: { mode: 'FIND_OBJECTS', choiceCount: 2, teacherName: 'Mai', findObjects: sceneSetting } })
    expect(rejected.status()).toBe(409)

    await teacher.goto('/lessons?view=study&game=FIND_OBJECTS&source=lessons&saved=' + lessonId + '&configure=1')
    const select = teacher.getByLabel('Bối cảnh trò chơi')
    const quickMagic = teacher.getByRole('checkbox', { name: 'Dùng Sân chơi phép thuật cho lượt này' })
    await expect(select).toHaveValue('MAGIC_PLAYGROUND')
    await expect(quickMagic).toBeVisible()
    await expect(quickMagic).not.toBeChecked()
    const previewResponse = teacher.waitForResponse(response => new URL(response.url()).pathname === placementUrl &&
      response.request().postDataJSON().settings.environment === 'AUTO')
    await select.selectOption('AUTO')
    const preview = await (await previewResponse).json()
    expect(preview.totalVocabulary).toBe(10)
    expect(preview.scenes.map(scene => scene.objects.length)).toEqual([6, 6])
    expect(preview.scenes.every(scene => scene.template.renderer === 'CLASSROOM')).toBe(true)
    const teacherStage = teacher.getByRole('group', { name: 'Sân Classroom' }).first()
    await expect(teacherStage.locator('.classroom-object')).toHaveCount(6)
    await quickMagic.check()
    await expect(teacher.getByRole('group', { name: 'Magic Playground' }).locator('button')).toHaveCount(6)
    await expect(select).toHaveValue('AUTO')
    await quickMagic.uncheck()
    await expect(teacherStage.locator('.classroom-object')).toHaveCount(6)
    await teacher.getByLabel('Cảnh xem trước').selectOption('1')
    await expect(teacherStage.locator('.classroom-object')).toHaveCount(6)
    await teacher.getByLabel('Tên giáo viên').fill('Mai')
    await teacher.getByText('Lớp nhiều học sinh', { exact: true }).click()
    await teacher.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    const invite = await inviteLink(teacher)
    const api = invite.replace('/join/', '/api/rooms/')
    const snapshot = async page => (await page.request.get(api)).json()
    const frames = []
    let sockets = 0
    an.on('websocket', socket => {
      if (!socket.url().includes('/ws/rooms/')) return
      sockets++
      socket.on('framereceived', frame => {
        try {
          const view = JSON.parse(frame.payload)
          if (view.round?.findObjects) frames.push(view.round.findObjects)
        } catch {}
      })
    })
    for (const [page, name, avatar] of [[an, 'An', 'Thỏ'], [bao, 'Bảo', 'Gà con']]) {
      await page.goto(invite)
      await nameChild(page, name)
      await page.getByRole('button', { name: 'Chọn ' + avatar, exact: true }).click()
    }
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect.poll(async () => Boolean((await snapshot(teacher)).round?.findObjects)).toBe(true)
    const initial = await snapshot(teacher)
    const { scene, target } = initial.round.findObjects
    const geometry = value => value.objects.map(({ id, ...fields }) => fields)
    expect(geometry(scene)).toEqual(geometry(preview.scenes[0]))
    const visible = value => {
      expect(value.scene).toEqual(scene)
      expect(value.target ?? null).toBeNull()
      expect(value.players ?? null).toBeNull()
      for (const item of value.scene.objects) {
        expect(item.id).toMatch(/^[a-f0-9-]{36}$/i)
        for (const key of ['word', 'zoneId', 'slotId', 'reason', 'classification', 'target'])
          expect(item).not.toHaveProperty(key)
      }
    }
    visible((await snapshot(an)).round.findObjects)
    const anStage = an.getByRole('group', { name: 'Sân Classroom' })
    await expect(anStage.locator('button')).toHaveCount(6)
    await expectGameplayInViewport(an)
    expect(await an.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    expect((await anStage.locator('button').first().boundingBox()).width).toBeGreaterThanOrEqual(63.9)
    for (const [width, height] of [[1280, 720], [1366, 768], [1440, 900], [1920, 1080], [768, 820], [360, 740], [740, 360]]) {
      await teacher.setViewportSize({ width, height })
      expect(await teacher.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      const stage = await teacherStage.boundingBox()
      expect(stage.width / stage.height).toBeCloseTo(1.6, 2)
    }
    await teacher.setViewportSize({ width: 1280, height: 800 })
    await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
    await expect.poll(() => frames.find(frame => frame.phase === 'RUNNING')?.scene.id).toBe(scene.id)
    visible(frames.find(frame => frame.phase === 'RUNNING'))
    const syncedBoard = teacher.locator('.teacher-synced-board')
    const monitorStage = syncedBoard.getByRole('group', { name: 'Sân Classroom' })
    await expect(monitorStage.locator('[data-object="' + target + '"]')).toBeVisible()
    const wrong = scene.objects.find(item => item.id !== target).id
    await anStage.locator('[data-object="' + wrong + '"]').click()
    await bao.getByRole('group', { name: 'Sân Classroom' }).locator('[data-object="' + target + '"]').click()
    await expect.poll(async () => (await snapshot(an)).round.findObjects.self?.awaiting).toBe(true)
    const waiting = (await snapshot(an)).round.findObjects
    visible(waiting)
    expect(waiting.self.correct ?? null).toBeNull()
    const before = sockets
    await an.context().setOffline(true)
    await an.context().setOffline(false)
    await expect.poll(() => sockets).toBeGreaterThan(before)
    await an.reload()
    await expect(anStage.locator('[data-object="' + wrong + '"]')).toHaveAttribute('aria-pressed', 'true')
    visible((await snapshot(an)).round.findObjects)
    const sameChoice = { gameId: initial.room.gameId, roundId: initial.round.roundId, attemptId: initial.round.attemptId, choice: wrong, step: 0 }
    expect((await an.request.post(api + '/choices', { headers, data: sameChoice })).ok()).toBe(true)
    expect((await an.request.post(api + '/choices', { headers, data: { ...sameChoice, choice: target } })).status()).toBe(409)
    const publish = await teacher.request.post(api + '/commands', { headers, data: {
      command: 'FIND_PUBLISH', gameId: initial.room.gameId, roundId: initial.round.roundId, attemptId: initial.round.attemptId,
      findAttempts: Object.fromEntries(initial.players.map(player => [player.id, 1])),
    } })
    expect(publish.ok()).toBe(true)
    await expect(anStage.locator('[data-object="' + wrong + '"]')).toHaveAttribute('data-feedback', 'wrong')
    await expect(bao.locator('[data-object="' + target + '"]')).toHaveAttribute('data-feedback', 'correct')
    await an.reload()
    await expect(anStage.locator('[data-object="' + wrong + '"]')).toHaveAttribute('data-feedback', 'wrong')
    await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
    await expect.poll(async () => (await snapshot(teacher)).round.number).toBe(2)
    expect((await snapshot(teacher)).round.findObjects.scene.id).toBe(scene.id)
    expect((await an.request.post(api + '/choices', { headers, data: sameChoice })).status()).toBe(409)

    const stopped = await teacher.request.post(api + '/commands', { headers, data: { command: 'STOP', gameId: initial.room.gameId } })
    expect(stopped.ok()).toBe(true)
    const picker = teacher.getByRole('button', { name: 'Đổi bài hoặc đổi kiểu chơi', exact: true })
    await picker.click()
    const dialog = teacher.getByRole('dialog', { name: 'Chọn bài và kiểu chơi' })
    const lobbyScene = dialog.getByLabel('Bối cảnh trò chơi')
    await lobbyScene.selectOption('MAGIC_PLAYGROUND')
    await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()
    await picker.click()
    await expect(lobbyScene).toHaveValue('AUTO')
    await lobbyScene.selectOption('MAGIC_PLAYGROUND')
    await dialog.getByRole('button', { name: 'Áp dụng thay đổi' }).click()
    await expect(dialog).toBeHidden()
    const updated = await snapshot(teacher)
    expect(updated.room.code).toBe(initial.room.code)
    expect(updated.players.map(player => player.id)).toEqual(initial.players.map(player => player.id))
    const settings = (await (await teacher.request.get(api + '/game')).json()).findObjects
    expect(settings.environment).toBe('MAGIC_PLAYGROUND')
    await picker.click()
    await lobbyScene.selectOption('CLASSROOM')
    await expect(dialog.getByRole('group', { name: 'Sân Classroom' })).toBeVisible()
    await dialog.getByRole('checkbox', { name: 'Dùng Sân chơi phép thuật cho lượt này' }).check()
    await expect(dialog.getByRole('group', { name: 'Magic Playground' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Áp dụng thay đổi' }).click()
    await expect(dialog).toBeHidden()
    expect((await (await teacher.request.get(api + '/game')).json()).findObjects)
      .toMatchObject({ environment: 'CLASSROOM', forceMagicPlayground: true })
    expect((await snapshot(teacher)).room.state).toBe('LOBBY')
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(an.getByRole('group', { name: 'Magic Playground' })).toBeVisible()
    expect((await snapshot(teacher)).round.findObjects.scene.template.id).toBe('magic-playground')
  } finally {
    await Promise.all([an.close(), bao.close()])
  }
})

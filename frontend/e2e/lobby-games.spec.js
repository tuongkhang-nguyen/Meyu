import { expect, test } from '@playwright/test'
import { inviteLink, nameChild } from './room-entry.js'

test('teacher configures several games without replacing the room or pupil session', async ({ page: teacher, browser, baseURL }) => {
  test.setTimeout(100_000)
  const child = await browser.newPage({ viewport: { width: 360, height: 780 } })
  const headers = { Origin: baseURL }
  async function post(url, data) {
    const response = await teacher.request.post(url, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    return response.json()
  }
  try {
    await post('/api/teacher-session', {})
    await teacher.goto('/')
    const cards = []
    for (const [index, word] of ['bag', 'pencil', 'book'].entries()) {
      const image = await teacher.evaluate(index => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 120
        const paint = canvas.getContext('2d')
        paint.fillStyle = ['#541f91', '#267253', '#ae3923'][index]
        paint.fillRect(14 + index * 9, 20, 55, 20 + index * 24)
        return canvas.toDataURL().split(',')[1]
      }, index)
      const response = await teacher.request.post('/api/lessons/images', { headers, multipart: {
        image: { name: word + '.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') },
      } })
      expect(response.status()).toBe(201)
      cards.push({ word, picture: await response.json() })
    }
    const lesson = await post('/api/lessons', { name: 'School things', cards })
    const alternate = await post('/api/lessons', { name: 'Two school things', cards: [cards[0], { ...cards[1], word: 'wuglet' }] })
    const original = await post('/api/lessons/' + lesson.id + '/rooms', {
      mode: 'FIND_OBJECTS', choiceCount: 2, teacherName: 'Mai', oneToOne: true,
      findObjects: { count: 4, mode: 'LISTENING', revealMode: 'TEACHER_CONTROLLED', acceptFewer: true },
    })
    const { code } = original.room
    const api = '/api/rooms/' + code
    const snapshot = async () => (await (await teacher.request.get(api)).json())
    const configuration = async () => (await (await teacher.request.get(api + '/game')).json())
    await teacher.goto('/teacher/' + code)
    const link = await inviteLink(teacher)
    await child.goto(link)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await expect(child.locator('[data-self="true"]')).toContainText('An')
    const [student] = (await snapshot()).players
    expect((await child.request.get(api + '/game')).status()).toBe(403)
    expect((await child.request.get(api + '/classification')).status()).toBe(403)
    expect((await child.request.get('/api/lessons/' + lesson.id + '/classification')).status()).toBe(403)
    const dialog = teacher.getByRole('dialog', { name: 'Chọn trò chơi' })
    const mode = dialog.getByRole('combobox', { name: 'Kiểu chơi', exact: true })
    const apply = dialog.getByRole('button', { name: 'Áp dụng thay đổi' })
    const findMode = dialog.getByLabel('Chế độ câu hỏi')
    const open = async (finished = false) => {
      await teacher.getByRole('button', { name: finished ? 'Chọn trò tiếp theo' : 'Đổi bài hoặc đổi kiểu chơi', exact: true }).click()
      await expect(mode).toBeEnabled()
    }
    const applyAndCheck = async expectedMode => {
      const previous = await snapshot()
      await apply.click()
      await expect(dialog).toBeHidden()
      const current = await snapshot()
      expect(current.room).toMatchObject({ code, mode: expectedMode, state: 'LOBBY', capacity: 1 })
      expect(current.room.gameId).not.toBe(previous.room.gameId)
      expect(current.players).toEqual([student])
      expect(await inviteLink(teacher)).toBe(link)
      await expect(child).toHaveURL(link)
      await expect(child.locator('[data-self="true"]')).toContainText('An')
      const learner = await (await child.request.get(api)).json()
      expect(learner.room.mode).toBe(expectedMode)
      expect(learner.room).not.toHaveProperty('mysterySettings')
      expect(learner.round ?? null).toBeNull()
    }

    await teacher.setViewportSize({ width: 360, height: 760 })
    await open()
    await expect(findMode).toHaveValue('LISTENING')
    const quickMagic = dialog.getByRole('checkbox', { name: 'Dùng Sân chơi phép thuật cho lượt này' })
    await expect(quickMagic).toBeVisible()
    await expect(dialog.locator('.playground-classification')).toContainText('3/3 từ đã phân loại')
    await expect(dialog.locator('.playground-classification')).toContainText('Lớp học')
    await expect(dialog.getByLabel('Dùng 3 đồ vật trong mỗi sân')).toBeChecked()
    await findMode.selectOption('READING')
    await dialog.getByRole('radio', { name: 'Công bố ngay' }).check()
    const radio = await dialog.getByRole('radio', { name: 'Công bố ngay' }).boundingBox()
    expect(radio.width).toBeLessThanOrEqual(20)
    expect(await dialog.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(await dialog.evaluate(node => node.clientWidth))
    await mode.selectOption('GUESS_PICTURE')
    await expect(quickMagic).toHaveCount(0)
    await mode.selectOption('MISSING_LETTERS')
    await expect(quickMagic).toHaveCount(0)
    await mode.selectOption('FIND_OBJECTS')
    await expect(findMode).toHaveValue('READING')
    await expect(dialog.getByRole('radio', { name: 'Công bố ngay' })).toBeChecked()
    await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()
    expect((await snapshot()).room.gameId).toBe(original.room.gameId)
    expect((await configuration()).findObjects).toMatchObject({ mode: 'LISTENING', revealMode: 'TEACHER_CONTROLLED' })

    await teacher.setViewportSize({ width: 1024, height: 760 })
    await open()
    await findMode.selectOption('READING')
    await dialog.getByRole('radio', { name: 'Công bố ngay' }).check()
    await applyAndCheck('FIND_OBJECTS')
    expect((await configuration()).findObjects).toMatchObject({ mode: 'READING', revealMode: 'AUTO', count: 4 })

    await open()
    await mode.selectOption('GUESS_PICTURE')
    await dialog.getByLabel('Chế độ mở hình').selectOption('manual')
    await dialog.getByRole('button', { name: '6 × 6' }).click()
    await expect(dialog.getByLabel('Số phương án trả lời').getByRole('option', { name: '4 phương án' })).toBeDisabled()
    await expect(dialog.getByLabel('Nội dung chơi')).toHaveCount(0)
    await dialog.getByText('Đổi bài học', { exact: true }).click()
    await dialog.getByRole('button', { name: alternate.name, exact: true }).click()
    await expect(dialog.getByText(/Có 2 từ khác nhau/)).toBeVisible()
    await expect(apply).toBeDisabled()
    const spoken = dialog.getByRole('radio', { name: 'Nói đáp án', exact: true })
    await dialog.locator('.mystery-mode-cards').getByText('Nói đáp án', { exact: true }).click()
    await expect(spoken).toBeChecked()
    await dialog.getByRole('button', { name: 'Xem trước', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Xem trước', exact: true })).toBeEnabled()
    await expect(dialog.locator('.preview-instructions')).toBeVisible()
    await applyAndCheck('GUESS_PICTURE')
    await expect(child.getByText('Sắp chơi · Đoán hình bí ẩn')).toBeVisible()
    const guess = await configuration()
    expect(guess.mystery).toMatchObject({ auto: false, gridSize: 6, answerMode: 'SPOKEN' })
    expect(guess.cards.map(card => card.word)).toEqual(['bag', 'wuglet'])
    const rejected = await teacher.request.post(api + '/game', { headers, data: {
      gameId: guess.gameId, mode: 'FIND_OBJECTS', choiceCount: 2,
      findObjects: { count: 4, acceptFewer: false },
    } })
    expect(rejected.status()).toBe(400)
    expect(await configuration()).toEqual(guess)

    await open()
    await mode.selectOption('MISSING_LETTERS')
    await dialog.getByLabel('Mức độ').selectOption('HARD')
    await dialog.getByLabel('Hiện hình hỗ trợ').uncheck()
    await applyAndCheck('MISSING_LETTERS')
    expect((await configuration()).letters).toMatchObject({ difficulty: 'HARD', showPicture: false })

    await open()
    await mode.selectOption('FIND_OBJECTS')
    await expect(dialog.locator('.playground-classification')).toContainText('1/2 từ đã phân loại')
    await dialog.getByLabel('Số đồ vật').selectOption('4')
    await dialog.getByLabel('Dùng 2 đồ vật trong mỗi sân').check()
    await findMode.selectOption('READING')
    await dialog.getByRole('radio', { name: 'Công bố ngay' }).check()
    await applyAndCheck('FIND_OBJECTS')
    await child.reload()
    await expect(child.getByText('Sắp chơi · Tìm đồ vật')).toBeVisible()
    await expect(child.locator('[data-self="true"]')).toContainText('An')
    const gameId = (await snapshot()).room.gameId
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    for (const end of [false, true]) {
      await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
      const { round } = await snapshot()
      expect(round.findObjects).toMatchObject({ mode: 'READING', revealMode: 'AUTO' })
      expect(round.findObjects.scene.objects).toHaveLength(2)
      const childRound = (await (await child.request.get(api)).json()).round.findObjects
      expect(childRound).not.toHaveProperty('classification')
      expect(childRound.scene.objects.every(object => !object.category && !object.preferredZones)).toBe(true)
      await child.locator('[data-object="' + round.findObjects.target + '"]').click()
      await expect(child.locator('.find-feedback')).toContainText('Chờ cô nhé.')
      await teacher.getByRole('button', { name: end ? 'Kết thúc trò chơi' : 'Câu tiếp theo', exact: true }).click()
    }
    await expect(teacher.getByRole('heading', { name: 'Đã hoàn thành bài' })).toBeVisible()
    await open(true)
    await mode.selectOption('MISSING_LETTERS')
    await applyAndCheck('MISSING_LETTERS')
    const latest = await snapshot()
    expect(latest.pastGames.some(game => game.gameId === gameId)).toBe(true)
    const stillSaved = await (await teacher.request.get('/api/lessons/' + alternate.id)).json()
    expect(stillSaved.revision).toBe(alternate.revision)
  } finally {
    await child.close()
  }
})

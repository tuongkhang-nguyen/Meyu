import { expect, test } from '@playwright/test'
import { inviteLink, nameChild } from './room-entry.js'

test('Find the Objects keeps authoritative scenes and independent pupil attempts through replay and stop', async ({ page: teacher, browser, baseURL, request }, testInfo) => {
  test.setTimeout(120_000)
  const kids = await Promise.all([360, 768].map(width => browser.newPage({ viewport: { width, height: 820 }, hasTouch: true })))
  const [an, bao] = kids
  const headers = { Origin: baseURL }
  const row = (fields, lessons = []) => ({ fields, lessons })
  const success = /Giỏi quá! Con chọn đúng rồi!/
  const incorrect = /Cùng cô ghi nhớ từ/
  const longWord = 'a very long multi-word vocabulary phrase'
  const wordCode = word => word.replaceAll(' ', '-')
  const words = ['apple', longWord, 'chair', 'drum', 'egg', 'fish', 'glove', 'hat', 'ice', 'jar']
  try {
    expect((await teacher.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
    await teacher.goto('/')
    const images = await Promise.all(words.map(async (word, index) => {
      const png = await teacher.evaluate(index => {
        const canvas = document.createElement('canvas')
        canvas.width = 120
        canvas.height = 90
        const paint = canvas.getContext('2d')
        if (index > 1) {
          paint.fillStyle = '#fafafa'
          paint.fillRect(0, 0, 120, 90)
        }
        paint.fillStyle = 'hsl(' + index * 31 + ' 74% 52%)'
        if (index >= 5) paint.fillRect(0, 0, 55 + index, 90)
        else if (index < 2) paint.fillRect(12, 39, 95, 8 + index)
        else {
          paint.fillRect(24, 16, 72, 58)
          paint.fillStyle = '#fafafa'
          paint.fillRect(29, 22, 62, 46)
        }
        return canvas.toDataURL().split(',')[1]
      }, index)
      const response = await teacher.request.post('/api/curricula/images', { headers, multipart: {
        name: word, image: { name: word + '.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
      } })
      expect(response.status()).toBe(201)
      return response.json()
    }))
    expect((await teacher.request.post('/api/curricula', { headers, data: {
      revision: 0, info: row({ curriculum_code: 'find-course', title: 'Find course' }),
      tables: {
        Units: [row({ unit_code: 'find-unit', title: 'Ten objects', unit_type: 'STANDARD', sort_order: '1' })],
        Lessons: [row({ lesson_code: 'find-words', unit_code: 'find-unit', title: 'Words', lesson_type: 'WORDS', sort_order: '1' })],
        Vocabulary: words.map((word, index) => row({ vocabulary_code: wordCode(word), word, image_key: images[index].key }, ['find-words'])),
      },
    } })).ok()).toBe(true)
    let releaseOptimization
    const optimizationGate = new Promise(resolve => { releaseOptimization = resolve })
    await teacher.route('**/api/lessons/images/objects', async route => {
      await optimizationGate
      await route.continue()
    }, { times: 1 })
    await teacher.goto('/lessons?view=games')
    await teacher.getByRole('link', { name: /^Tìm đồ vật/ }).click()
    await teacher.getByRole('link', { name: 'Sử dụng trò chơi' }).click()
    await teacher.getByRole('link', { name: 'Học theo giáo trình' }).click()
    await teacher.getByRole('link', { name: /^Find course/ }).click()
    await teacher.getByRole('link', { name: /^Ten objects/ }).click()
    await expect(teacher.getByText('10 từ có ảnh hợp lệ')).toBeVisible()
    const teacherScene = teacher.getByRole('group', { name: 'Magic Playground' })
    try {
      await expect(teacher.getByText(/Đang chuẩn bị ảnh/)).toBeVisible()
      await expect(teacherScene).toHaveCount(0)
    } finally { releaseOptimization() }
    await expect(teacherScene.locator('.magic-exhibit[data-cutout]').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(teacherScene.locator('.magic-exhibit:not([data-cutout])').first()).toBeVisible()
    const previewRaster = teacherScene.locator('.magic-exhibit[data-cutout] img').first()
    expect(await previewRaster.evaluate(async img => {
      await img.decode()
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')
      context.drawImage(img, 0, 0)
      return context.getImageData(0, 0, 1, 1).data[3]
    })).toBe(0)
    await teacherScene.screenshot({ path: testInfo.outputPath('object-images-preview.png') })
    const revealOption = teacher.getByRole('radio', { name: 'Chờ cô công bố' })
    await expect(revealOption).toBeChecked()
    const { width, height } = await revealOption.boundingBox()
    expect(Math.max(width, height)).toBeLessThanOrEqual(20)
    await teacher.getByRole('radio', { name: 'Công bố ngay' }).check()
    await teacher.getByLabel('Chế độ câu hỏi').selectOption('LISTENING')
    await teacher.getByLabel('Tên giáo viên').fill('Mai')
    await teacher.getByText('Lớp nhiều học sinh', { exact: true }).click()
    await teacher.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    const invite = await inviteLink(teacher)
    const api = invite.replace('/join/', '/api/rooms/')
    const snapshot = async page => (await page.request.get(api)).json()
    const find = async page => (await snapshot(page)).round.findObjects
    const choiceData = (view, choice, step) => ({
      gameId: view.room.gameId, roundId: view.round.roundId, attemptId: view.round.attemptId, choice, step,
    })
    const postChoice = (page, data) => page.request.post(api + '/choices', { headers, data })
    const object = (page, id) => page.locator('[data-object="' + id + '"]')
    for (const [page, name, avatar] of [[an, 'An', 'Thỏ'], [bao, 'Bảo', 'Gà con']]) {
      await page.goto(invite)
      await nameChild(page, name)
      await page.getByRole('button', { name: 'Chọn ' + avatar, exact: true }).click()
    }
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(an.getByText('Get ready!')).toBeVisible()
    const initial = await snapshot(teacher)
    const first = initial.round.findObjects
    expect(first.scene.template).toEqual({ id: 'magic-playground', version: 1, renderer: 'MAGIC_PLAYGROUND' })
    const cutout = first.scene.objects.find(item => item.asset)
    expect(cutout).toBeDefined()
    expect(first.scene.objects.some(item => !item.asset)).toBe(true)
    const derived = api + '/images/objects/' + cutout.asset
    await expect(object(teacher, cutout.id).locator('img')).toHaveAttribute('src', new URL(derived).pathname)
    await expect(object(an, cutout.id).locator('img')).toHaveAttribute('src', new URL(derived).pathname)
    expect((await request.get(derived)).status()).toBe(404)
    expect((await an.request.get(derived)).ok()).toBe(true)
    expect((await an.request.get(baseURL + '/api/lessons/images/objects/' + cutout.asset)).status()).toBe(403)
    expect((await an.request.get(api + '/images/objects/v1-' + '0'.repeat(64))).status()).toBe(404)
    expect(first.scene.objects).toHaveLength(6)
    expect(initial.room.totalRounds).toBe(10)
    expect((await find(an)).prompt).toBeFalsy()
    expect((await find(an)).speech).toBeFalsy()
    expect((await find(an)).target).toBeFalsy()
    await expect(object(an, first.target)).toBeDisabled()
    expect((await postChoice(an, choiceData(initial, first.target, 0))).status()).toBe(409)

    await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
    await expect(object(an, first.target)).toBeEnabled()
    const listening = await find(an)
    expect(listening.target).toBeFalsy()
    expect(listening.prompt).toBeFalsy()
    expect(listening.speech).toBe(first.prompt)
    expect(listening.scene.objects.every(item => !item.word && !item.vocabularyId)).toBe(true)
    expect(listening.scene).toEqual((await find(bao)).scene)
    const wrong = first.scene.objects.find(item => item.id !== first.target).id
    const audioToggle = an.getByRole('button', { name: 'Âm thanh' })
    await expect(audioToggle).toHaveAttribute('aria-pressed', 'true')
    await audioToggle.click()
    await expect(audioToggle).toHaveAttribute('aria-pressed', 'false')
    await expect(an.getByRole('button', { name: 'Nghe lại' })).toHaveCount(0)

    await an.emulateMedia({ reducedMotion: 'reduce' })
    let deliver
    const delay = new Promise(resolve => { deliver = resolve })
    await an.route('**/choices', async route => { await delay; await route.continue() }, { times: 1 })
    await object(an, wrong).tap()
    try {
      await expect(object(an, wrong)).toHaveAttribute('aria-pressed', 'true')
      await expect(an.getByText("Let's see…")).toBeVisible()
      await expect(object(an, first.target)).toBeDisabled()
      await object(an, first.target).evaluate(button => button.click())
      expect((await find(an)).self).toBeFalsy()
    } finally { deliver() }
    await expect(an.getByText(incorrect)).toBeVisible()
    await expect(object(an, wrong).locator('.find-result-icon')).toBeVisible()
    await expect(object(an, wrong).locator('.magic-exhibit')).toHaveCSS('animation-name', 'none')
    await expect(object(an, wrong)).toBeDisabled()
    await expect(object(an, wrong)).toHaveAttribute('data-feedback', 'wrong')
    await expect(object(an, first.target)).toHaveAttribute('data-feedback', 'correct')
    await expect(object(bao, first.target)).not.toHaveAttribute('data-feedback')
    await an.emulateMedia({ reducedMotion: 'no-preference' })
    await audioToggle.click()
    await expect(audioToggle).toHaveAttribute('aria-pressed', 'true')
    expect((await postChoice(an, choiceData(initial, wrong, 0))).ok()).toBe(true)
    expect((await find(an)).self.attempts).toBe(1)
    const bypass = await postChoice(an, choiceData(initial, first.target, 1))
    expect(bypass.status()).toBe(409)
    expect((await bypass.json()).code).toBe('FIND_ALREADY_ANSWERED')
    expect((await postChoice(an, choiceData(initial, first.target, 0))).status()).toBe(409)
    await expect(object(an, first.target)).toBeDisabled()
    await expect(teacher.getByText(/Đã trả lời sai/)).toBeVisible()
    await expect(object(bao, first.target)).toBeEnabled()
    expect((await find(bao)).self).toBeFalsy()
    expect((await find(bao)).players).toBeFalsy()
    const other = await snapshot(bao)
    expect(other.readiness).toBeFalsy()
    expect(other.room.submittedCount).toBe(0)
    const studentMonitor = teacher.locator('.teacher-synced-board')
    await expect(studentMonitor.getByText(incorrect)).toBeVisible()
    expect(await studentMonitor.locator('.magic-object').evaluateAll(nodes => nodes.map(node => node.dataset.object)))
      .toEqual(first.scene.objects.map(object => object.id))
    const monitorPlayer = (await snapshot(teacher)).players.find(player => player.name === 'An')
    const observed = await (await teacher.request.get(api + '/players/' + monitorPlayer.id + '/screen')).json()
    expect(observed.view.round.findObjects.scene).toEqual(first.scene)
    await expect(studentMonitor.locator('[data-object="' + cutout.id + '"] img')).toHaveAttribute('src', new URL(derived).pathname)
    await an.setViewportSize({ width: 1024, height: 820 })
    await an.reload()
    await expect(an.getByText(incorrect)).toBeVisible()
    expect((await find(an)).scene).toEqual(first.scene)
    await expect(an.locator('.magic-exhibit[data-motion]')).toHaveCount(0)
    await an.context().setOffline(true)
    await expect(an.getByText(/Đang nối lại|Đang thử lại|Đang kiểm tra kết nối/).first()).toBeVisible({ timeout: 15_000 })
    await an.context().setOffline(false)
    await expect(an.getByText(incorrect)).toBeVisible({ timeout: 15_000 })
    expect((await find(an)).self.attempts).toBe(1)
    expect((await find(an)).scene).toEqual(first.scene)
    await teacher.screenshot({ path: testInfo.outputPath('find-objects-teacher.png') })
    const missing = first.scene.objects.find(item => item.id !== first.target && !item.asset)
      ?? first.scene.objects.find(item => item.id !== first.target)
    if (missing.asset) await bao.route('**/images/objects/' + missing.asset, route => route.abort('failed'))
    await bao.route('**/images/' + missing.imageId, route => route.abort('failed'))
    await bao.reload()
    await expect(bao.getByText('Có ảnh chưa tải được. Con báo cô nhé.')).toBeVisible()
    await expect(object(bao, missing.id)).toBeDisabled()
    await expect(teacher.getByText('Có ảnh không tải được. Cô có thể bỏ qua câu này.')).toBeVisible()
    expect((await find(bao)).scene).toEqual(first.scene)
    await bao.screenshot({ path: testInfo.outputPath('find-objects-student.png') })
    await bao.unroute('**/images/' + missing.imageId)
    if (missing.asset) await bao.unroute('**/images/objects/' + missing.asset)

    await teacher.getByRole('button', { name: 'Công bố đáp án' }).click()
    const reveal = teacher.getByRole('dialog', { name: 'Hiện đáp án cho cả lớp?' })
    await expect(reveal).toBeVisible()
    expect((await find(bao)).target).toBeFalsy()
    await reveal.getByRole('button', { name: 'Tiếp tục' }).click()
    await expect(object(bao, first.target)).toHaveAttribute('data-feedback', 'correct')
    await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
    await expect(an.getByText('Get ready!')).toBeVisible()
    expect((await find(an)).scene.id).toBe(first.scene.id)
    expect((await find(an)).self).toBeFalsy()
    expect((await postChoice(an, choiceData(initial, first.target, 0))).status()).toBe(409)
    const targets = [first.prompt]
    const ids = new Set([first.scene.id])
    for (let index = 2; index <= words.length; index++) {
      const current = await find(teacher)
      expect(current.phase).toBe('READY')
      expect(current.scene.objects.filter(item => item.id === current.target)).toHaveLength(1)
      targets.push(current.prompt)
      ids.add(current.scene.id)
      await teacher.getByRole('button', { name: 'Bỏ qua câu' }).click()
    }
    await expect(teacher.getByRole('heading', { name: 'Đã hoàn thành bài' })).toBeVisible()
    expect(new Set(targets)).toEqual(new Set(words))
    expect(ids.size).toBe(2)
    expect((await snapshot(an)).result.findSummary).toEqual({ found: 0, incorrect: 1, revealed: 0, unfinished: 9, attempts: 1 })
    expect((await snapshot(bao)).result.findSummary).toEqual({ found: 0, incorrect: 0, revealed: 1, unfinished: 9, attempts: 0 })
    await teacher.getByRole('button', { name: 'Chơi lại' }).click()
    await expect(an.getByText('Get ready!')).toBeVisible()
    expect((await snapshot(an)).room.gameId).not.toBe(initial.room.gameId)
    await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
    const replay = await find(teacher)
    const replayWrong = replay.scene.objects.find(item => item.id !== replay.target).id
    await object(an, replayWrong).tap()
    await expect(object(an, replayWrong)).toHaveAttribute('data-feedback', 'wrong')
    await expect(object(an, replay.target)).toHaveAttribute('data-feedback', 'correct')
    await teacher.getByRole('button', { name: 'Bỏ qua câu' }).click()
    await expect(an.getByText('Get ready!')).toBeVisible()
    await expect(an.locator('.magic-object[data-selected], .find-result-icon')).toHaveCount(0)
    await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
    await object(an, (await find(teacher)).target).tap()
    await teacher.locator('.teacher-menu summary').click()
    await teacher.getByRole('button', { name: 'Dừng trò chơi', exact: true }).click()
    await teacher.getByRole('dialog', { name: 'Dừng trò chơi?' }).getByRole('button', { name: 'Dừng và về phòng chờ' }).click()
    await expect(teacher.getByRole('heading', { name: 'Phòng chờ', exact: true })).toBeVisible()
    expect((await snapshot(an)).room.state).toBe('LOBBY')
    await teacher.goto('/')
    await teacher.locator('a.hero-button').click()
    await teacher.getByRole('link', { name: 'Học theo giáo trình' }).click()
    await teacher.getByRole('link', { name: /^Find course/ }).click()
    await teacher.getByRole('link', { name: /^Ten objects/ }).click()
    await teacher.getByRole('button', { name: 'Chọn trò chơi', exact: true }).click()
    await teacher.getByLabel('Kiểu chơi').selectOption({ label: 'Tìm đồ vật' })
    await expect(teacher.getByRole('group', { name: 'Magic Playground' })).toBeVisible()
    await expect(teacher.getByRole('radio', { name: 'Chờ cô công bố' })).toBeChecked()
    await expect(teacher.getByText('10 từ có ảnh hợp lệ')).toBeVisible()
    await teacher.getByLabel('Tên giáo viên').fill('Mai')
    for (const count of ['4', '6', '8']) {
      await teacher.getByLabel('Số đồ vật').selectOption(count)
      await expect(teacher.getByRole('button', { name: 'Mở phòng', exact: true })).toBeEnabled()
    }
    await teacher.getByLabel('Số đồ vật').selectOption('12')
    await expect(teacher.getByText(/Cần thêm 2 ảnh/)).toBeVisible()
    await expect(teacher.getByRole('button', { name: 'Mở phòng', exact: true })).toBeDisabled()
    const format = teacher.getByRole('group', { name: 'Hình thức dạy' })
    const solo = format.getByRole('radio', { name: 'Một cô – một bé' })
    const group = format.getByRole('radio', { name: 'Lớp nhiều học sinh' })
    await solo.focus()
    await solo.press('ArrowRight')
    await expect(group).toBeChecked()
    await group.press('ArrowLeft')
    await expect(solo).toBeChecked()
    expect(await solo.evaluate(node => node.getBoundingClientRect().width)).toBeLessThanOrEqual(20)
    const positions = () => format.locator('label').evaluateAll(labels => labels.map(label => Math.round(label.getBoundingClientRect().top)))
    await expect.poll(async () => { const [first, second] = await positions(); return first === second }).toBe(true)
    await teacher.setViewportSize({ width: 360, height: 820 })
    await expect.poll(async () => { const [first, second] = await positions(); return second > first }).toBe(true)
    await teacher.getByLabel('Dùng 10 đồ vật trong mỗi sân').check()
    await expect(teacher.getByRole('button', { name: 'Mở phòng', exact: true })).toBeEnabled()
    await format.screenshot({ path: testInfo.outputPath('teaching-format-mobile.png') })
    await teacher.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    await expect(teacher.getByRole('heading', { name: 'Phòng chờ', exact: true })).toBeVisible()
    const soloRoom = await (await teacher.request.get((await inviteLink(teacher)).replace('/join/', '/api/rooms/'))).json()
    expect(soloRoom.room).toMatchObject({ capacity: 1, totalRounds: 10, mode: 'FIND_OBJECTS' })
    await an.goto('/join/' + soloRoom.room.code)
    await nameChild(an, 'An')
    await an.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(an.getByText('Get ready!')).toBeVisible()
    await expect(an.getByRole('group', { name: 'Magic Playground' }).getByRole('button')).toHaveCount(10)

    // The generic preparation path uses teacher-controlled reveal by default.
    const soloApi = '/api/rooms/' + soloRoom.room.code
    await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
    const soloBefore = (await (await teacher.request.get(soloApi)).json()).round.findObjects
    const soloWrong = soloBefore.scene.objects.find(item => item.id !== soloBefore.target)
    await object(an, soloWrong.id).tap()
    await expect(an.locator('.classroom-sidekick[data-reaction="waiting"]')).toBeVisible()
    const publishAnswer = teacher.getByRole('button', { name: 'Công bố đáp án', exact: true })
    await publishAnswer.click()
    await expect(an.getByText(incorrect)).toBeVisible()
    const failed = (await (await an.request.get(soloApi)).json()).round.findObjects
    expect(failed.target).toBe(soloBefore.target)
    expect(failed.self.attempts).toBe(1)
    await expect(teacher.getByRole('button', { name: 'Công bố kết quả', exact: true })).toHaveCount(0)
    await expect(publishAnswer).toHaveCount(0)
    await expect(object(an, soloBefore.target)).toBeDisabled()
    await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
    await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
    const soloNext = (await (await teacher.request.get(soloApi)).json()).round.findObjects
    await object(an, soloNext.target).tap()
    await expect(an.locator('.classroom-sidekick[data-reaction="waiting"]')).toBeVisible()
    await publishAnswer.click()
    await expect(an.getByText(success)).toBeVisible()
    await expect(object(an, soloNext.target)).toHaveAttribute('data-feedback', 'correct')
    await expect(teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true })).toBeEnabled()

    for (const count of [4, 8]) {
      const response = await teacher.request.post('/api/curricula/rooms', { headers, data: {
        selection: { curriculum: 'find-course', unit: 'find-unit', lessons: ['find-words'] },
        mode: 'FIND_OBJECTS', choiceCount: 2, teacherName: 'Mai', introduceWords: false, oneToOne: true,
        findObjects: { count, mode: 'LISTEN_READ' },
      } })
      expect(response.status(), await response.text()).toBe(201)
      expect((await response.json()).room.totalRounds).toBe(10)
    }

    const selection = { curriculum: 'find-course', unit: 'find-unit', lessons: ['find-words'],
      items: words.slice(0, 3).map(word => ({ table: 'Vocabulary', code: wordCode(word) })) }
    for (const mode of ['READING', 'LISTEN_READ']) {
      const data = { selection, mode: 'FIND_OBJECTS', choiceCount: 2, teacherName: 'Mai', introduceWords: false, oneToOne: true,
        findObjects: { count: 4, mode } }
      const endpoint = '/api/curricula/rooms'
      expect((await teacher.request.post(endpoint, { headers, data })).status()).toBe(400)
      data.findObjects.acceptFewer = true
      const created = await teacher.request.post(endpoint, { headers, data })
      expect(created.status(), await created.text()).toBe(201)
      const room = (await created.json()).room
      await teacher.goto('/teacher/' + room.code)
      await an.goto('/join/' + room.code)
      await nameChild(an, 'An')
      await an.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
      await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
      await expect(an.getByText('Get ready!')).toBeVisible()
      await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
      const firstPrompt = (await (await teacher.request.get('/api/rooms/' + room.code)).json()).round.findObjects.prompt
      await expect(an.locator('.find-target')).toHaveText(firstPrompt)
      const pupil = await (await an.request.get('/api/rooms/' + room.code)).json()
      expect(pupil.round.findObjects.revealMode).toBe('AUTO')
      expect(pupil.round.findObjects.scene.objects).toHaveLength(3)
      expect(pupil.round.findObjects.speech ?? null).toBe(mode === 'READING' ? null : firstPrompt)
      expect(pupil.round.findObjects.target).toBeFalsy()
      await teacher.getByRole('button', { name: 'Bỏ qua câu' }).click()
      await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
      await an.setViewportSize({ width: 360, height: 820 })
      const nextPrompt = (await (await teacher.request.get('/api/rooms/' + room.code)).json()).round.findObjects.prompt
      expect(nextPrompt).not.toBe(firstPrompt)
      await expect(an.locator('.find-target')).toHaveText(nextPrompt)
      expect(await an.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    }
    const created = await teacher.request.post('/api/curricula/rooms', { headers, data: {
      selection, mode: 'FIND_OBJECTS', choiceCount: 2, teacherName: 'Mai', introduceWords: false, oneToOne: false,
      findObjects: { count: 4, mode: 'LISTENING', revealMode: 'TEACHER_CONTROLLED', acceptFewer: true },
    } })
    expect(created.status(), await created.text()).toBe(201)
    const controlled = (await created.json()).room
    const controlledApi = '/api/rooms/' + controlled.code
    const controlledSnapshot = async page => (await (await page.request.get(controlledApi)).json())
    await teacher.goto('/teacher/' + controlled.code)
    for (const [page, name, avatar] of [[an, 'An', 'Thỏ'], [bao, 'Bảo', 'Gà con']]) {
      await page.goto('/join/' + controlled.code)
      await nameChild(page, name)
      await page.getByRole('button', { name: 'Chọn ' + avatar, exact: true }).click()
    }
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
    const before = await controlledSnapshot(teacher)
    const target = before.round.findObjects.target
    const otherObject = before.round.findObjects.scene.objects.find(item => item.id !== target).id
    await Promise.all([object(an, target).tap(), object(bao, otherObject).tap()])
    for (const [page, id] of [[an, target], [bao, otherObject]]) {
      await expect(page.locator('.classroom-sidekick[data-reaction="waiting"]')).toBeVisible()
      const state = await controlledSnapshot(page)
      expect(state.round.findObjects.self).toEqual({ attempts: 1, selected: id, awaiting: true })
      expect(state.round.findObjects).not.toHaveProperty('target')
      expect(state.round.findObjects).not.toHaveProperty('players')
      expect(state.room.submittedCount).toBe(0)
      await expect(object(page, id)).not.toHaveAttribute('data-feedback')
      await expect(object(page, id)).toBeDisabled()
    }
    const attempts = await controlledSnapshot(teacher)
    const anId = attempts.players.find(player => player.name === 'An').id
    const baoId = attempts.players.find(player => player.name === 'Bảo').id
    expect(attempts.round.findObjects.players[anId]).toMatchObject({ correct: true, awaiting: true, word: before.round.findObjects.prompt })
    expect(attempts.round.findObjects.players[baoId]).toMatchObject({ correct: false, awaiting: true })
    const forbidden = await an.request.post(controlledApi + '/commands', { headers, data: {
      command: 'FIND_PUBLISH', gameId: before.room.gameId, roundId: before.round.roundId, attemptId: before.round.attemptId,
      findAttempts: { [anId]: 1 },
    } })
    expect(forbidden.status()).toBe(403)
    await an.reload()
    await teacher.reload()
    await expect(an.locator('.classroom-sidekick[data-reaction="waiting"]')).toBeVisible()
    const monitor = teacher.locator('.teacher-synced-board')
    await expect(monitor.locator('.classroom-sidekick[data-reaction="waiting"]')).toBeVisible()
    await an.context().setOffline(true)
    await expect(an.locator('.find-feedback')).toHaveText('Đang nối lại…', { timeout: 15_000 })
    await an.context().setOffline(false)
    await expect(an.locator('.classroom-sidekick[data-reaction="waiting"]')).toBeVisible()
    await expect(bao.locator('.classroom-sidekick[data-reaction="waiting"]')).toBeVisible()
    await expect(monitor.locator('.find-result-icon')).toHaveCount(0)
    await an.screenshot({ path: testInfo.outputPath('find-awaiting-reveal.png') })
    await teacher.getByRole('button', { name: 'Công bố kết quả cho Bảo' }).click()
    await expect(bao.getByText(incorrect)).toBeVisible()
    await expect(an.locator('.classroom-sidekick[data-reaction="waiting"]')).toBeVisible()
    expect((await controlledSnapshot(bao)).round.findObjects.target).toBe(target)
    expect((await controlledSnapshot(an)).round.findObjects).not.toHaveProperty('target')
    await expect(object(bao, target)).toHaveAttribute('data-feedback', 'correct')
    await expect(monitor.locator('.find-result-icon')).toHaveCount(0)
    await bao.reload()
    await expect(object(bao, otherObject)).toHaveAttribute('data-feedback', 'wrong')
    await expect(bao.locator('.magic-exhibit[data-motion]')).toHaveCount(0)
    await expect(object(bao, target)).toBeDisabled()
    const duplicate = await teacher.request.post(controlledApi + '/commands', { headers, data: {
      command: 'FIND_PUBLISH', gameId: before.room.gameId, roundId: before.round.roundId, attemptId: before.round.attemptId,
      findAttempts: { [baoId]: 1 },
    } })
    expect(duplicate.ok()).toBe(true)
    expect((await controlledSnapshot(bao)).round.findObjects.self).toEqual({ attempts: 1, selected: otherObject, awaiting: false, correct: false })
    const nextEarly = await teacher.request.post(controlledApi + '/commands', { headers, data: {
      command: 'NEXT', gameId: before.room.gameId, roundId: before.round.roundId, attemptId: before.round.attemptId,
    } })
    expect(nextEarly.status()).toBe(409)
    await teacher.getByRole('button', { name: 'Công bố đáp án', exact: true }).click()
    await expect(an.getByText(success)).toBeVisible()
    await expect(bao.getByText(incorrect)).toBeVisible()
    await expect(monitor.getByText(success)).toBeVisible()
    await expect(monitor.locator('.find-celebration')).toHaveCount(0)
    await expect(teacher.getByRole('button', { name: 'Công bố đáp án', exact: true })).toHaveCount(0)
    expect((await controlledSnapshot(an)).round.attemptId).toBe(before.round.attemptId)
    await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
    await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
    const second = (await controlledSnapshot(teacher)).round.findObjects
    const secondWrong = second.scene.objects.find(object => object.id !== second.target).id
    await object(an, secondWrong).tap()
    await expect(object(bao, secondWrong)).toBeEnabled()
    await expect(an.locator('.classroom-sidekick[data-reaction="waiting"]')).toBeVisible()
    await teacher.getByRole('button', { name: 'Bỏ qua câu' }).click()
    const warning = teacher.getByRole('dialog', { name: 'Còn bé đang chờ công bố' })
    await expect(warning).toBeVisible()
    await warning.getByRole('button', { name: 'Quay lại' }).click()
    await object(bao, secondWrong).tap()
    await expect(bao.locator('.classroom-sidekick[data-reaction="waiting"]')).toBeVisible()
    await teacher.getByRole('button', { name: 'Công bố đáp án', exact: true }).click()
    await expect(teacher.getByText(/0 đúng · 2 sai/)).toBeVisible()
    await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
    await expect(an.getByText('Get ready!')).toBeVisible()
    const stale = await teacher.request.post(controlledApi + '/commands', { headers, data: {
      command: 'FIND_PUBLISH', gameId: before.room.gameId, roundId: before.round.roundId, attemptId: before.round.attemptId,
      findAttempts: { [anId]: 1 },
    } })
    expect(stale.status()).toBe(409)
    await teacher.getByRole('button', { name: 'Bỏ qua câu' }).click()
    await expect(teacher.getByRole('heading', { name: 'Đã hoàn thành bài' })).toBeVisible()
    expect((await controlledSnapshot(an)).result.findSummary).toEqual({ found: 1, incorrect: 1, revealed: 0, unfinished: 1, attempts: 2 })
    expect((await controlledSnapshot(bao)).result.findSummary).toEqual({ found: 0, incorrect: 2, revealed: 0, unfinished: 1, attempts: 2 })
  } finally {
    await Promise.all(kids.map(page => page.close()))
  }
})

import { expect, test } from '@playwright/test'
import { inviteLink, nameChild, expectGameplayInViewport } from './room-entry.js'

test('mystery board hides answer metadata and keeps its authoritative clues across reloads', async ({ page: teacher, browser, baseURL }, testInfo) => {
  const child = await browser.newPage({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true })
  const headers = { Origin: baseURL }
  const row = (fields, lessons = []) => ({ fields, lessons })
  try {
    expect((await teacher.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
    await teacher.goto('/')
    const upload = async (name, width, height) => {
      const picture = await teacher.evaluate(({ width, height }) => {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const paint = canvas.getContext('2d')
        paint.fillStyle = '#294b98'
        paint.fillRect(Math.floor(width * .15), Math.floor(height * .15), Math.floor(width * .7), Math.floor(height * .7))
        return canvas.toDataURL().split(',')[1]
      }, { width, height })
      const response = await teacher.request.post('/api/curricula/images', { headers, multipart: {
        name, image: { name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') },
      } })
      expect(response.status()).toBe(201)
      return response.json()
    }
    const tall = await upload('Ô', 140, 420)
    const wide = await upload('Xe đạp', 450, 150)
    expect((await teacher.request.post('/api/curricula', { headers, data: {
      revision: 0, info: row({ curriculum_code: 'mystery-course', title: 'Mystery Test Course' }),
      tables: {
        Units: [row({ unit_code: 'mystery-unit', title: 'Đồ vật quanh em', unit_type: 'STANDARD', sort_order: '1' })],
        Lessons: [row({ lesson_code: 'mystery-words', unit_code: 'mystery-unit', title: 'Đồ vật', lesson_type: 'WORDS', sort_order: '1' })],
        Vocabulary: [
          row({ vocabulary_code: 'umbrella', word: 'umbrella', meaning: 'Cái ô', read_prompt: 'This is my umbrella.', image_key: tall.key }, ['mystery-words']),
          row({ vocabulary_code: 'bicycle', word: 'bicycle', meaning: 'Xe đạp', image_key: wide.key }, ['mystery-words']),
          row({ vocabulary_code: 'unpictured', word: 'rain' }, ['mystery-words']),
        ],
      },
    } })).ok()).toBe(true)
    await teacher.goto('/lessons?view=games')
    await teacher.getByRole('link', { name: /^Đoán hình bí ẩn/ }).click()
    await teacher.getByRole('link', { name: 'Sử dụng trò chơi' }).click()
    await teacher.getByRole('link', { name: 'Học theo giáo trình' }).click()
    await teacher.getByRole('link', { name: /^Mystery Test Course/ }).click()
    await teacher.getByRole('link', { name: /^Đồ vật quanh em/ }).click()
    await expect(teacher.getByText('2 từ có ảnh để chơi. Bỏ qua 1 từ thiếu ảnh.')).toBeVisible()
    await teacher.getByRole('button', { name: 'Chọn trò chơi', exact: true }).click()
    await teacher.getByLabel('Chế độ mở hình').selectOption('manual')
    await teacher.getByRole('button', { name: '8 × 8', exact: true }).click()
    await teacher.getByText('Nói đáp án', { exact: true }).click()
    await teacher.getByLabel('Lưới thông minh theo tỷ lệ ảnh').check()
    await expect(teacher.getByText('2 ảnh có nhiều khoảng trắng')).toBeVisible()
    const format = teacher.getByRole('group', { name: 'Hình thức dạy' })
    const solo = format.getByRole('radio', { name: 'Một cô – một bé' })
    const group = format.getByRole('radio', { name: 'Lớp nhiều học sinh' })
    await format.getByText('Một cô – một bé', { exact: true }).click()
    await expect(solo).toBeChecked()
    await solo.press('ArrowRight')
    await expect(group).toBeChecked()
    const cardPositions = () => format.locator('label').evaluateAll(cards =>
      cards.map(card => Math.round(card.getBoundingClientRect().top)))
    await expect.poll(async () => { const [first, second] = await cardPositions(); return second === first }).toBe(true)
    await teacher.setViewportSize({ width: 360, height: 740 })
    await expect.poll(async () => { const [first, second] = await cardPositions(); return second > first }).toBe(true)
    await format.getByText('Một cô – một bé', { exact: true }).click()
    await expect(solo).toBeChecked()
    await teacher.setViewportSize({ width: 1280, height: 720 })
    await teacher.getByLabel('Tên giáo viên').fill('Mai')
    await teacher.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    const invite = await inviteLink(teacher)
    const api = invite.replace('/join/', '/api/rooms/')
    const snapshot = async () => (await child.request.get(api)).json()
    await child.goto(invite)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    const board = child.getByRole('region', { name: 'Đoán hình bí ẩn' })
    const covers = board.locator('.mystery-tile:not([data-opening])')
    await expect(board.locator('.mystery-frame')).toBeVisible()
    await expect(board.getByRole('button', { name: 'I KNOW!' })).toBeDisabled()
    await expect(child.locator('.classroom-sidekick')).toHaveAttribute('data-reaction', 'welcome')
    await expectGameplayInViewport(child)
    await expect(board.locator('img')).toHaveJSProperty('naturalHeight', 420)
    const size = await board.locator('.mystery-board').boundingBox()
    expect(size.width / size.height).toBeCloseTo(4 / 3, 1)
    const workspace = teacher.locator('.mystery-teacher-layout')
    await expect(workspace.locator('.teacher-answer-bar')).toContainText('Đáp án của cô')
    await expect(board.locator('.teacher-answer-bar')).toHaveCount(0)
    for (const [width, height] of [[1920, 1080], [1600, 900], [1440, 900], [1366, 768],
      [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 740]]) {
      await teacher.setViewportSize({ width, height })
      await teacher.evaluate(() => window.scrollTo(0, 0))
      const [header, answer, stage, controls] = await Promise.all(
        ['.mystery-round-header', '.teacher-answer-bar', '.mystery-board', '.teacher-action-bar']
          .map(selector => workspace.locator(selector).boundingBox()))
      expect(header.y).toBeLessThan(answer.y)
      expect(answer.y + answer.height).toBeLessThanOrEqual(stage.y)
      expect(stage.y + stage.height).toBeLessThanOrEqual(controls.y)
      expect(Math.abs(stage.x + stage.width / 2 - (header.x + header.width / 2))).toBeLessThan(2)
      expect(await teacher.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      if (width >= 1280) expect(controls.y + controls.height).toBeLessThanOrEqual(height)
      if (width === 1366 || width === 390) {
        await teacher.screenshot({ path: testInfo.outputPath(`teacher-normal-${width}.png`) })
      }
    }
    await teacher.setViewportSize({ width: 1366, height: 768 })
    const sidebar = teacher.locator('#classroom-sidebar')
    await expect(sidebar).toBeVisible()
    await expect(sidebar.locator('.teacher-answer-bar')).toHaveCount(0)
    const initial = await snapshot()
    const grid = initial.round.mystery.board
    expect(grid.rows).toBe(8)
    expect(grid.columns).toBeLessThan(grid.rows)
    const tileCount = grid.rows * grid.columns
    await expect(covers).toHaveCount(tileCount)
    await expect(teacher.locator('.mystery-cell')).toHaveCount(tileCount)
    const frame = board.locator('.mystery-frame')
    const portrait = await frame.boundingBox()
    expect(portrait.width / portrait.height).toBeCloseTo(grid.image.width / grid.image.height, 2)
    const image = await board.locator('img').boundingBox()
    expect(image.width / image.height).toBeCloseTo(140 / 420, 2)
    await frame.scrollIntoViewIfNeeded()
    expect(await frame.evaluate((element, { rows, columns }) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return [[.01, .01], [.99, .99], [1 / columns, 1 / rows], [.5, .5]].every(([left, top]) =>
        document.elementFromPoint(x + left * width, y + top * height)?.closest('.mystery-tile'))
    }, grid)).toBe(true)
    expect(JSON.stringify(initial)).not.toMatch(/umbrella|Cái ô|This is my/)
    const postCommand = (actor, command, fields = {}) => actor.request.post(api + '/commands', { headers, data: {
      command, gameId: initial.room.gameId, roundId: initial.round.roundId, attemptId: initial.round.attemptId, ...fields,
    } })
    expect((await postCommand(child, 'MYSTERY_OPEN', { tile: 0 })).status()).toBe(403)
    await expect(teacher.getByRole('button', { name: 'Mở ô 5', exact: true })).toHaveCount(0)
    await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi', exact: true }).click()
    await teacher.getByRole('button', { name: 'Mở ô 5', exact: true }).click()
    await expect(covers).toHaveCount(tileCount - 1)
    const opened = await snapshot()
    const duplicate = await (await postCommand(teacher, 'MYSTERY_OPEN', { tile: 4 })).json()
    expect(duplicate.room.revision).toBe(opened.room.revision)
    await teacher.getByRole('button', { name: /^(Sai · )?Thử lại$/ }).click()
    await expect(child.locator('.classroom-sidekick')).toHaveAttribute('data-reaction', 'retry')
    await child.reload()
    await expect(covers).toHaveCount(tileCount - 1)
    expect((await snapshot()).round.mystery.board).toEqual(grid)
    await expect(board.locator('[data-opening]')).toHaveCount(0)
    await child.context().setOffline(true)
    await teacher.getByRole('button', { name: 'Mở ô ngẫu nhiên' }).click()
    await expect.poll(async () => (await (await teacher.request.get(api)).json()).round.mystery.opened.length).toBe(2)
    await child.context().setOffline(false)
    await expect(covers).toHaveCount(tileCount - 2)
    await expect(board.locator('[data-opening]')).toHaveCount(0)
    await teacher.getByRole('button', { name: 'Bé đoán đúng' }).click()
    await expect(child.locator('.classroom-sidekick')).toHaveAttribute('data-reaction', 'correct')
    await expect(board.getByText('This is my umbrella.')).toBeVisible()
    await expect(covers).toHaveCount(0)
    expect((await snapshot()).room.stars).toBe(1)
    const graded = await snapshot()
    const repeatedGrade = await (await postCommand(teacher, 'MYSTERY_CORRECT')).json()
    expect(repeatedGrade.room.revision).toBe(graded.room.revision)
    await child.reload()
    await expect(child.locator('.classroom-sidekick')).toHaveAttribute('data-reaction', 'correct')
    await expect(board.locator('[data-celebrate]')).toHaveCount(0)
    await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
    await expect(child.locator('.gameplay-progress').getByText('Câu 2/2')).toBeVisible()
    const landscape = (await snapshot()).round.mystery.board
    expect(landscape.columns).toBe(8)
    expect(landscape.rows).toBeLessThan(landscape.columns)
    await expect(covers).toHaveCount(landscape.rows * landscape.columns)
    expect((await board.locator('.mystery-board').boundingBox()).height).toBeCloseTo(size.height, 1)
    const landscapeFrame = await frame.boundingBox()
    expect(landscapeFrame.width / landscapeFrame.height).toBeCloseTo(landscape.image.width / landscape.image.height, 2)
    expect((await postCommand(teacher, 'MYSTERY_OPEN', { tile: 4 })).status()).toBe(409)
    await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi', exact: true }).click()
    await teacher.getByRole('button', { name: 'Công bố đáp án' }).click()
    await expect(board.getByText('bicycle', { exact: true })).toBeVisible()
    expect((await snapshot()).room.stars).toBe(1)
    await teacher.getByRole('button', { name: 'Hoàn thành bài' }).click()
    await expect.poll(async () => (await snapshot()).room.state).toBe('FINISHED')
  } finally {
    await child.close()
  }
})

test('saved lessons skip missing pictures and cannot use placeholders to qualify', async ({ page, baseURL }) => {
  const headers = { Origin: baseURL }
  expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  const draft = { name: 'Mystery Saved Lesson', cards: [{ word: 'apple' }, { word: 'banana' }] }
  const post = (url, data) => page.request.post(url, { headers, data })
  const options = { mode: 'GUESS_PICTURE', choiceCount: 0, allowDefaultImages: true }
  const invalid = await post('/api/lessons/preview', { ...options, draft })
  expect(invalid.status()).toBe(400)
  draft.cards[1].picture = { kind: 'EMOJI', value: '🍌' }
  const lesson = await (await post('/api/lessons', draft)).json()
  await page.goto('/lessons?view=study&source=lessons&game=GUESS_PICTURE&saved=' + lesson.id + '&configure=1')
  await expect(page.getByText('1 từ có ảnh để chơi. Bỏ qua 1 từ thiếu ảnh.')).toBeVisible()
  await expect(page.getByText('Cho phép sử dụng ảnh mặc định')).toHaveCount(0)
  await page.goto('/lessons')
  const saved = page.locator('.lesson-list-item').filter({ hasText: 'Mystery Saved Lesson' })
  await saved.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
  await saved.getByLabel('Kiểu chơi').selectOption('GUESS_PICTURE')
  await expect(saved.getByLabel('Chế độ mở hình')).toHaveValue('auto')
  await expect(saved.getByRole('button', { name: '8 × 8', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(saved.getByLabel('Thời gian mở toàn bộ ảnh')).toHaveValue('30')
  await expect(saved.getByText('1 từ có ảnh để chơi. Bỏ qua 1 từ thiếu ảnh.')).toBeVisible()
  await saved.getByLabel('Tên giáo viên').fill('Mai')
  await expect(saved.getByRole('button', { name: 'Mở phòng', exact: true })).toBeDisabled()
  await saved.getByText('Nói đáp án', { exact: true }).click()
  const created = page.waitForResponse(response => response.request().method() === 'POST' &&
    new URL(response.url()).pathname === '/api/lessons/' + lesson.id + '/rooms')
  await saved.getByRole('button', { name: 'Mở phòng', exact: true }).click()
  const response = await created
  expect(response.status()).toBe(201)
  expect((await response.json()).room).toMatchObject({ totalRounds: 1, usingDefaultImages: false })
})

test('auto mosaic pauses for one buzzer and restores the turn on reload', async ({ page: teacher, browser, baseURL }) => {
  const first = await browser.newPage({ viewport: { width: 360, height: 740 } })
  const second = await browser.newPage({ viewport: { width: 360, height: 740 }, reducedMotion: 'reduce' })
  const headers = { Origin: baseURL }
  const post = (path, data) => teacher.request.post(path, { headers, data })
  try {
    expect((await post('/api/teacher-session', {})).ok()).toBe(true)
    const lesson = await (await post('/api/lessons', { name: 'Auto Mosaic Test', cards: [
      { word: 'apple', picture: { kind: 'EMOJI', value: '🍎' } },
      { word: 'banana', picture: { kind: 'EMOJI', value: '🍌' } },
    ] })).json()
    const result = await post('/api/lessons/' + lesson.id + '/rooms', {
      mode: 'GUESS_PICTURE', choiceCount: 0, teacherName: 'Mai', mystery: { auto: true, gridSize: 8, durationSeconds: 20 },
    })
    expect(result.status()).toBe(201)
    const { room } = await result.json()
    const api = '/api/rooms/' + room.code
    const view = async actor => (await (await actor.request.get(baseURL + api)).json()).round.mystery
    await teacher.goto('/teacher/' + room.code)
    const invite = await inviteLink(teacher)
    for (const [page, name, animal] of [[first, 'An', 'Thỏ'], [second, 'Bình', 'Vịt']]) {
      await page.goto(invite)
      await nameChild(page, name)
      await page.getByRole('button', { name: 'Chọn ' + animal }).click()
    }
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    const bell = page => page.getByRole('button', { name: 'I KNOW!' })
    await expect(first.locator('.mystery-cell')).toHaveCount(64)
    const board = await teacher.locator('.mystery-board').boundingBox()
    const controls = await teacher.locator('.mystery-actions').boundingBox()
    expect(controls.y).toBeGreaterThan(board.y + board.height)
    await expect(bell(first)).toBeDisabled()
    await first.reload()
    await expect(first.getByText('Get ready!')).toBeVisible()
    expect((await view(first)).clock.elapsedMs).toBe(0)
    await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi', exact: true }).click()
    await expect.poll(async () => (await view(first)).opened.length).toBeGreaterThan(0)
    await teacher.setViewportSize({ width: 390, height: 740 })
    const narrowBoard = await teacher.locator('.mystery-board').boundingBox()
    const narrowControls = await teacher.locator('.mystery-actions').boundingBox()
    expect(narrowControls.y).toBeGreaterThan(narrowBoard.y + narrowBoard.height)
    expect(await teacher.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    const elapsedBeforeResize = (await view(first)).clock.elapsedMs
    await teacher.setViewportSize({ width: 1280, height: 720 })
    const afterResize = await view(first)
    expect(afterResize.clock.phase).toBe('RUNNING')
    expect(afterResize.clock.elapsedMs).toBeGreaterThanOrEqual(elapsedBeforeResize)
    await teacher.getByRole('button', { name: 'Tạm dừng mở hình' }).click()
    await expect(bell(first)).toBeDisabled()
    await teacher.getByRole('button', { name: 'Tiếp tục mở hình' }).click()
    await expect(bell(first)).toBeEnabled()
    await expect(bell(second)).toBeEnabled()
    const beforeBuzz = await (await second.request.get(baseURL + api)).json()
    await Promise.all([bell(first).evaluate(button => button.click()), second.request.post(baseURL + api + '/buzz', { headers, data: {
      gameId: room.gameId, roundId: beforeBuzz.round.roundId, attemptId: beforeBuzz.round.attemptId,
      mysteryVersion: beforeBuzz.round.mystery.clock.version,
    } })])
    await expect.poll(async () => (await view(first)).clock.phase).toBe('BUZZED')
    const frozen = await view(first)
    const won = frozen.clock.self ? first : second
    const waiting = frozen.clock.self ? second : first
    await expect(won.getByText("It's your turn!")).toBeVisible()
    await expect(waiting.getByText(/đang trả lời/)).toBeVisible()
    await expect(bell(waiting)).toBeDisabled()
    expect((await view(waiting)).clock.self).toBe(false)
    await won.reload()
    await expect(won.getByText("It's your turn!")).toBeVisible()
    expect((await view(first)).clock.elapsedMs).toBe(frozen.clock.elapsedMs)
    expect((await view(first)).opened).toEqual(frozen.opened)
    await teacher.getByRole('button', { name: /^(Sai · )?Thử lại$/ }).click()
    await expect(bell(waiting)).toBeEnabled()
    await expect(first.getByText('One more clue!')).toBeVisible()
    await expect.poll(async () => (await view(first)).opened.length).toBeGreaterThan(frozen.opened.length)
    await bell(waiting).click()
    await expect(waiting.getByText("It's your turn!")).toBeVisible()
    await teacher.getByRole('button', { name: 'Bé đoán đúng' }).click()
    await expect(first.getByText('Great job!')).toBeVisible()
    await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
    await expect(first.getByText('Câu 2/2')).toBeVisible()
    await expect(bell(first)).toBeDisabled()
    await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
    await expect(bell(first)).toBeEnabled()
    await teacher.getByRole('button', { name: 'Công bố đáp án' }).click()
    await teacher.getByRole('button', { name: 'Hoàn thành bài' }).click()
    await teacher.getByRole('button', { name: 'Chơi lại', exact: true }).click()
    await expect(first.getByText('Câu 1/2')).toBeVisible()
    await expect(bell(first)).toBeDisabled()
    await expect(first.getByText('Get ready!')).toBeVisible()
    const replay = await (await first.request.get(baseURL + api)).json()
    expect(replay.room.gameId).not.toBe(room.gameId)
    expect(replay.round.mystery.gridSize).toBe(8)
  } finally { await first.close(); await second.close() }
})

test('typed choices and teacher hints appear only on the active turn', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 360, height: 740 } })
  const headers = { Origin: baseURL }
  const post = (path, data) => teacher.request.post(path, { headers, data })
  try {
    expect((await post('/api/teacher-session', {})).ok()).toBe(true)
    const draft = { name: 'Mystery answer modes', cards: [
      { word: 'apple', picture: { kind: 'EMOJI', value: '🍎' } },
      { word: 'banana' }, { word: 'cherry' }, { word: 'a very long dragon fruit name for a small screen' },
    ] }
    const lesson = await (await post('/api/lessons', draft)).json()
    for (const [answerMode, answerCount] of [['CHOICE', 2], ['CHOICE', 3], ['HYBRID', 4]]) {
      const response = await post('/api/lessons/' + lesson.id + '/rooms', {
        mode: 'GUESS_PICTURE', choiceCount: 0, teacherName: 'Mai', mystery: { auto: true, answerMode, answerCount },
      })
      expect(response.status()).toBe(201)
      const { room } = await response.json()
      await teacher.goto('/teacher/' + room.code)
      await child.goto(await inviteLink(teacher))
      await nameChild(child, 'An')
      await child.getByRole('button', { name: 'Chọn Thỏ' }).click()
      await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
      const answers = child.getByRole('group', { name: 'Phương án trả lời' })
      const bell = child.getByRole('button', { name: 'I KNOW!' })
      const hint = teacher.getByRole('button', { name: 'Hiện phương án' })
      await expect(bell).toBeDisabled()
      await expect(child.getByRole('timer')).toContainText('30 giây')
      await expect(answers).toHaveCount(0)
      await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi' }).click()
      await bell.click()
      if (answerMode === 'HYBRID') {
        await expect(answers).toHaveCount(0)
        await hint.click()
        await expect(hint).toBeDisabled()
      } else {
        await expect(hint).toHaveCount(0)
        await expect(teacher.getByRole('button', { name: 'Bé đoán đúng' })).toHaveCount(0)
      }
      await expect(answers.getByRole('button')).toHaveCount(answerCount)
      for (const width of [360, 390, 768, 1024, 1280, 1440, 1920]) {
        await child.setViewportSize({ width, height: 740 })
        const layout = await answers.evaluate(grid => {
          const rect = grid.getBoundingClientRect()
          const boxes = [...grid.querySelectorAll('button')].map(button => button.getBoundingClientRect().toJSON())
          return { center: rect.x + rect.width / 2, boxes, overflow: grid.scrollWidth > grid.clientWidth }
        })
        const [first, second, third, fourth] = layout.boxes
        expect(layout.overflow).toBe(false)
        if (answerCount !== 3 || width >= 768) {
          expect(first.y).toBeCloseTo(second.y, 0)
          expect(second.x).toBeGreaterThan(first.x)
        }
        for (const box of layout.boxes) {
          expect(box.width).toBeGreaterThanOrEqual(64)
          expect(box.height).toBeGreaterThanOrEqual(64)
          expect(box.width).toBeCloseTo(first.width, 0)
          expect(box.height).toBeCloseTo(first.height, 0)
        }
        if (answerCount === 3 && width < 768) {
          expect(second.y).toBeGreaterThan(first.y)
          expect(third.y).toBeGreaterThan(second.y)
          expect(third.x).toBeCloseTo(first.x, 0)
        }
        if (answerCount === 3 && width >= 768) {
          expect(third.y).toBeCloseTo(first.y, 0)
          expect(third.x).toBeGreaterThan(second.x)
        }
        if (fourth) {
          expect(third.y).toBeGreaterThan(first.y)
          expect(third.x).toBeCloseTo(first.x, 0)
          expect(fourth.x).toBeCloseTo(second.x, 0)
          expect(fourth.y).toBeCloseTo(third.y, 0)
        }
      }
      await child.setViewportSize({ width: 360, height: 740 })
      const order = await answers.getByRole('button').allTextContents()
      await child.reload()
      await expect(answers.getByRole('button')).toHaveText(order)
      await answers.getByRole('button', { name: order.find(word => word.trim() !== 'apple').trim(), exact: true }).click()
      await expect(child.getByText('Nice try!', { exact: true })).toBeVisible()
      await expect(answers).toHaveCount(0)
      await bell.click()
      if (answerMode === 'HYBRID') {
        await expect(answers).toHaveCount(0)
        await hint.click()
      }
      await answers.getByRole('button', { name: 'apple', exact: true }).click()
      await expect(child.getByText('Great job!')).toBeVisible()
      await expect(answers.getByRole('button', { name: 'apple', exact: true })).toHaveAttribute('data-result', 'correct')
      await expect(teacher.getByText(answerMode === 'HYBRID' ? 'Đúng sau khi xem gợi ý' : 'Đúng khi chọn từ')).toBeVisible()
    }
  } finally { await child.close() }
})

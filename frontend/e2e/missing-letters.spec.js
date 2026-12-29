import { expect, test } from '@playwright/test'
import { pickGame } from './editor.js'
import { inviteLink, nameChild, openTeacherMenu, expectGameplayInViewport, roomOptions } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

const pictures = [['apple', '🍎'], ['ice-cream', '🍦'], ['banana', '🍌']]

async function makeLesson(page, origin, name) {
  const headers = apiHeaders(origin)
  expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  const response = await page.request.post('/api/lessons', { headers, data: {
    name, cards: pictures.map(([word, value]) => ({ word, picture: { kind: 'EMOJI', value } })),
  } })
  expect(response.status()).toBe(201)
  return response.json()
}

test('touch edits are immediate and the teacher grades, explains and replays in the same room', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })
  const frames = []
  let sockets = 0
  child.on('websocket', () => sockets++)
  child.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
    if (typeof payload === 'string' && payload.startsWith('{')) frames.push(JSON.parse(payload))
  }))
  try {
    const lesson = await makeLesson(teacher, baseURL, 'Học ghép chữ')
    await teacher.goto('/lessons')
    const item = teacher.locator('.lesson-list-item').filter({ hasText: 'Học ghép chữ' })
    await item.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
    await item.getByLabel('Tên giáo viên').fill('Mai')
    await item.getByRole('combobox', { name: 'Kiểu chơi', exact: true }).selectOption('MISSING_LETTERS')
    await item.getByLabel('Mức độ').selectOption('NORMAL')
    await item.getByLabel('Số câu hỏi').selectOption('2')
    await roomOptions(item, { intro: false, autoReveal: false })
    await item.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    const invite = await inviteLink(teacher)
    const api = invite.replace('/join/', '/api/rooms/')
    const snapshot = async () => (await child.request.get(api)).json()
    await child.goto(invite)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    const board = child.getByRole('region', { name: 'Điền chữ còn thiếu' })
    const tiles = board.locator('.letter-bank')
    const tile = letter => tiles.getByRole('button', { name: letter, exact: true })
    await expect(child.locator('.gameplay-progress').getByText('Câu 1/2')).toBeVisible()
    await expect(board.locator('.letter-picture')).toBeVisible()
    await expectGameplayInViewport(child)
    const first = await snapshot()
    const puzzle = first.round.letters
    expect(first.answerWord).toBeUndefined()
    expect(puzzle.blanks).toHaveLength(2)
    expect(puzzle.cells.filter(cell => cell === '_')).toHaveLength(2)
    await expect(tiles.getByRole('button')).toHaveCount(6)
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBe(360)

    const secondPosition = puzzle.blanks[1]
    const secondLetter = 'APPLE'[secondPosition]
    const secondSlot = board.getByRole('button', { name: /^Ô 2:/ })
    await secondSlot.tap()
    const originalSlot = await secondSlot.elementHandle()
    const wrong = puzzle.options.find(letter => letter !== secondLetter)
    await expect(tile(wrong)).toBeEnabled()
    const tileBox = await tile(wrong).boundingBox()
    await child.evaluate(() => {
      const measure = Element.prototype.getBoundingClientRect
      window.letterLayoutReads = 0
      Element.prototype.getBoundingClientRect = function () {
        if (this.matches('.letter-tile, .letter-blank')) window.letterLayoutReads++
        return measure.call(this)
      }
    })
    let release
    let requests = 0
    child.on('request', request => { if (request.url().endsWith('/choices')) requests++ })
    const held = new Promise(resolve => { release = resolve })
    await child.route('**/choices', async route => { await held; await route.continue() }, { times: 1 })
    try {
      await child.touchscreen.tap(tileBox.x + tileBox.width / 2, tileBox.y + tileBox.height / 2)
      expect(await child.evaluate(() => window.letterLayoutReads)).toBe(0)
      await expect(secondSlot).toHaveAccessibleName('Ô 2: ' + wrong, { timeout: 1000 })
      await child.touchscreen.tap(tileBox.x + tileBox.width / 2, tileBox.y + tileBox.height / 2)
      await expect.poll(() => requests).toBe(1)
      expect(await tile(wrong).boundingBox()).toEqual(tileBox)
    } finally {
      release()
    }
    await expect(teacher.locator('.roster')).toContainText('1/2 chữ')
    await expect(teacher.locator('.roster').locator('[aria-label="Ô 2: ' + wrong + '"]')).toBeVisible()
    expect(await originalSlot.evaluate(element => element.isConnected)).toBe(true)
    expect((await snapshot()).round.letters.grades).toBeUndefined()
    await expect(board.locator('[data-grade]')).toHaveCount(0)
    await secondSlot.tap()
    const hint = teacher.getByRole('button', { name: 'Hiện gợi ý', exact: true })
    await expect(hint.locator('svg path').first()).toBeVisible()
    await hint.click()
    await expect(teacher.getByRole('button', { name: 'Đã gửi gợi ý', exact: true }).locator('svg path')).toBeVisible()
    await expect(tiles.locator('[data-hint]')).toHaveCount(2)
    await expect(tile(secondLetter)).toHaveAttribute('data-hint', 'true')
    await expect(tile(secondLetter).locator('.student-letter-hint')).toBeVisible()
    await expect(tile(secondLetter)).toHaveAttribute('aria-description', 'Một chữ được cô gợi ý')
    await expect.poll(() => frames.some(frame => frame.round?.letters?.hints?.[secondPosition]?.length === 2)).toBe(true)

    await tile(secondLetter).tap()
    await expect(board.locator('.letter-fly')).toHaveCSS('animation-name', 'letter-fly')
    await expect(teacher.locator('.roster').locator('[aria-label="Ô 2: ' + secondLetter + '"]')).toBeVisible()
    await child.reload()
    await expect(board.locator('[data-filled]')).toHaveCount(1)
    await expect(board.locator('.letter-fly')).toHaveCount(0)
    await tile('APPLE'[puzzle.blanks[0]]).tap()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/1 bé đã ghép xong')
    await secondSlot.tap()
    await tile(wrong).tap()
    await expect(teacher.locator('.roster').locator('[aria-label="Ô 2: ' + wrong + '"]')).toBeVisible()
    const submitted = await snapshot()
    expect(submitted.round.letters.answer).toBeUndefined()
    expect(submitted.round.letters.grades).toBeUndefined()
    expect(submitted.round.letters.cells[secondPosition]).toBe('_')
    await child.evaluate(() => {
      window.letterRevealMotions = []
      document.addEventListener('animationstart', event => {
        if (/^letter-(wrong|correct|spark)/.test(event.animationName)) window.letterRevealMotions.push(event.animationName)
      })
    })
    const socketCount = sockets
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await expect(board.locator('[data-grade="right"]')).toHaveCount(1)
    await expect(board.locator('[data-grade="wrong"]')).toHaveText(wrong)
    await expect(board.locator('.letter-result')).toContainText('APPLE')
    await expect(board.locator('.letter-result')).toContainText('Nice try!')
    await expect(board.locator('[data-grade="wrong"]')).toHaveCSS('animation-name', 'letter-wrong-shake')
    await teacher.bringToFront()
    await child.bringToFront()
    await child.evaluate(() => window.dispatchEvent(new Event('focus')))
    expect(sockets).toBe(socketCount)
    await expect.poll(() => child.evaluate(() => window.letterRevealMotions)).toEqual(['letter-wrong-shake'])
    await expect(teacher.locator('.roster [data-grade="wrong"]')).toHaveText(wrong)
    await expect(teacher.locator('.roster .letter-result')).toContainText('APPLE')
    await expect(tiles.getByRole('button')).toHaveCount(0)
    await child.reload()
    await expect(child.locator('.gameplay-progress').getByText('Câu 1/2')).toBeVisible()
    await expect(board.locator('[data-grade="wrong"]')).toHaveText(wrong)
    await expect(board.locator('[data-grade="wrong"]')).toHaveCSS('animation-name', 'none')
    const lifecycle = await child.context().newCDPSession(child)
    const resumedSocketCount = sockets
    await lifecycle.send('Page.setWebLifecycleState', { state: 'frozen' })
    await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
    await lifecycle.send('Page.setWebLifecycleState', { state: 'active' })
    await child.bringToFront()
    await expect(child.locator('.gameplay-progress').getByText('Câu 2/2')).toBeVisible()
    expect(sockets).toBe(resumedSocketCount)
    const next = await snapshot()
    expect(next.round.letters.cells[3]).toBe('-')
    expect(next.round.letters.hints).toEqual({})
    for (const blank of next.round.letters.blanks) await tile('ICE-CREAM'[blank]).tap()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/1 bé đã ghép xong')
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await expect(board.locator('.letter-result')).toContainText('Great job!')
    await expect(board.locator('[data-grade="right"]').first()).toHaveCSS('animation-name', 'letter-correct-bounce')
    await expect(board.locator('.letter-sparks .star')).toHaveCount(5)
    await teacher.getByRole('button', { name: 'Hoàn thành bài', exact: true }).click()
    await expect(child.getByRole('heading', { name: 'Cả lớp đã học xong!' })).toBeVisible()
    const completed = []
    for (let replay = 0; replay < 2; replay++) {
      const finished = await snapshot()
      const teacherSnapshot = await (await teacher.request.get(invite.replace('/join/', '/api/rooms/'))).json()
      expect((teacherSnapshot.pastGames ?? []).map(game => game.gameId)).toEqual(completed)
      completed.push(finished.room.gameId)
      await teacher.getByRole('button', { name: 'Chơi lại', exact: true }).click()
      await expect(child.locator('.gameplay-progress').getByText('Câu 1/2')).toBeVisible()
      const reopened = await snapshot()
      expect(reopened.room.gameId).not.toBe(finished.room.gameId)
      expect(reopened.room.lettersSettings).toEqual(finished.room.lettersSettings)
      expect(reopened.room.stars).toBe(0)
      expect(reopened.round.letters.filled).toEqual({})
      await expect(child).toHaveURL(invite)
      if (replay === 0) {
        await child.evaluate(() => {
          Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
          document.dispatchEvent(new Event('visibilitychange'))
        })
        const reveal = { name: 'Hiện đáp án', exact: true }
        await teacher.getByRole('button', reveal).click()
        await teacher.getByRole('dialog', { name: 'Hiện đáp án ngay?' }).getByRole('button', reveal).click()
        await expect(board.locator('.letter-result')).toContainText('Nice try!')
        await child.evaluate(() => {
          delete document.visibilityState
          document.dispatchEvent(new Event('visibilitychange'))
        })
        await expect(board).not.toHaveAttribute('data-reveal-motion')
        await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
        await expect(child.locator('.gameplay-progress').getByText('Câu 2/2')).toBeVisible()
        await (await openTeacherMenu(teacher, 'Thêm')).getByRole('button', { name: 'Bỏ qua câu', exact: true }).click()
        await expect(child.getByRole('heading', { name: 'Cả lớp đã học xong!' })).toBeVisible()
      }
    }
  } finally {
    await child.close()
  }
})

test('the game library previews Hard without a picture and respects reduced motion', async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 360, height: 740 })
  const lesson = await makeLesson(page, baseURL, 'Xem trước ghép chữ')
  await page.goto('/lessons/' + lesson.id)
  await pickGame(page, 'Điền chữ còn thiếu')
  await page.getByLabel('Mức độ').selectOption('HARD')
  await page.getByLabel('Số câu hỏi').selectOption('1')
  await page.getByLabel('Hiện hình hỗ trợ').uncheck()
  await page.getByRole('button', { name: 'Xem trước', exact: true }).click()
  const board = page.getByRole('region', { name: 'Điền chữ còn thiếu' })
  await expect(board.getByText('Câu 1/1')).toBeVisible()
  await expect(board.locator('.letter-picture')).toHaveCount(0)
  const buttons = board.locator('.letter-blank')
  const missing = await buttons.count()
  expect(missing).toBe(3)
  for (const button of await board.locator('.letter-blank, .letter-tile').all()) {
    const bounds = await button.boundingBox()
    expect(bounds.width).toBeGreaterThanOrEqual(64)
    expect(bounds.height).toBeGreaterThanOrEqual(64)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  const letters = await board.locator('.letter-word > *').allTextContents()
  for (const [index, cell] of letters.entries()) {
    if (cell === '·') await board.locator('.letter-bank').getByRole('button', { name: 'APPLE'[index], exact: true }).click()
  }
  await expect(board.locator('[data-grade]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
  await expect(board.locator('[data-grade="right"]')).toHaveCount(3)
  await expect(board.locator('.letter-result')).toContainText('Great job!')
  await expect(board.locator('.letter-mascot')).toHaveCSS('animation-name', 'none')
})

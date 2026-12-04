import { expect, test } from '@playwright/test'

function demo(page) {
  const button = name => page.getByRole('button', { name, exact: true })
  return {
    button,
    open: mode => page.goto('/lessons?view=games&game=' + mode),
    child: () => button('Màn hình bé').click(),
    teacher: () => button('Màn hình cô').click(),
  }
}

test('every catalog game has both interactive views without room or session requests', async ({ page }) => {
  test.setTimeout(90_000)
  const mutations = []
  const sockets = []
  const errors = []
  page.on('request', request => {
    if (request.method() !== 'GET' && new URL(request.url()).pathname.startsWith('/api/')) mutations.push(request.url())
  })
  page.on('websocket', socket => { if (new URL(socket.url()).pathname.startsWith('/ws/rooms/')) sockets.push(socket.url()) })
  page.on('pageerror', error => errors.push(error.message))
  const { open, child, teacher, button } = demo(page)
  await page.goto('/lessons?view=games')
  const links = page.locator('.workspace-game-grid a[href*="view=games"][href*="game="]')
  await expect(links).toHaveCount(11)
  const modes = await links.evaluateAll(anchors => anchors.map(anchor => new URL(anchor.href).searchParams.get('game')))
  expect(new Set(modes).size).toBe(11)
  for (const mode of modes) {
    await open(mode)
    await child()
    await expect(page.locator('.game-demo button').first()).toBeVisible()
    await teacher()
    await expect(page.locator('.game-demo button').first()).toBeVisible()
    await button('Cách chơi').click()
    await expect(page.locator('.game-preview-body ol li').first()).toBeVisible()
  }
  expect(mutations).toEqual([])
  expect(sockets).toEqual([])
  expect(errors).toEqual([])
  await open('PICTURE_WORD')
  await page.getByRole('link', { name: 'Sử dụng trò chơi' }).click()
  await expect(page).toHaveURL(/view=study&game=PICTURE_WORD/)
  await expect(page.getByRole('link', { name: 'Học theo giáo trình' })).toBeVisible()
  await expect(page.locator('.game-demo')).toHaveCount(0)
})

test('shared choice demos preserve answers between views and can finish and restart', async ({ page }) => {
  const { open, child, teacher, button } = demo(page)
  await open('PICTURE_WORD')
  await button('banana').click()
  await expect(page.locator('.tile-chosen')).toBeVisible()
  await button('Cách chơi').click()
  await teacher()
  await expect(page.getByText('Bé đã chọn banana.')).toBeVisible()
  await button('Công bố đáp án').click()
  await child()
  await expect(page.locator('.choice-feedback.wrong')).toBeVisible()
  for (const answer of ['bag', 'car']) {
    await teacher()
    await button('Lượt tiếp theo').click()
    await child()
    await button(answer).click()
    await teacher()
    await button('Công bố đáp án').click()
    await child()
    await expect(page.locator('.choice-feedback.right')).toBeVisible()
  }
  await teacher()
  await button('Hoàn thành chơi thử').click()
  await expect(page.getByText('Đã hoàn thành bài chơi thử!')).toBeVisible()
  await button('Chơi lại').click()
  await child()
  await expect(button('apple')).toBeEnabled()

  for (const [mode, answer] of [['MEANING_WORD', 'apple'], ['TRUE_FALSE', 'Đúng'], ['SENTENCE_FRAME', 'apple'], ['LISTEN_PICTURE', 'Hình 1']]) {
    await open(mode)
    if (mode === 'LISTEN_PICTURE') {
      await expect(button('Nghe câu đọc')).toBeVisible()
      await page.getByLabel('Số phương án').selectOption('2')
      await expect(page.locator('.option-grid .animal-button')).toHaveCount(2)
    }
    await button(answer).click()
    await teacher()
    await button('Công bố đáp án').click()
    await child()
    await expect(page.locator('.choice-feedback.right')).toBeVisible()
  }

  await open('SAY_IT')
  await teacher()
  await button('Mời bé nói').click()
  await child()
  await expect(page.getByText('Đến lượt con nói!')).toBeVisible()
  await button('Con nói xong rồi!').click()
  await teacher()
  await button('Đã nói được').click()
  await button('Xong vòng này').click()
  await child()
  await expect(page.locator('.choice-feedback.right')).toBeVisible()
})

test('letters and relay reuse their live controls and feedback', async ({ page }) => {
  const { open, child, teacher, button } = demo(page)
  await open('MISSING_LETTERS')
  await button('P').click()
  await teacher()
  await button('Hiện đáp án').click()
  await child()
  await expect(page.getByText('Great job!', { exact: true })).toBeVisible()
  await page.getByLabel('Độ khó').selectOption('HARD')
  await expect(page.locator('.letter-blank')).toHaveCount(3)

  await open('RELAY')
  await button('Hình 2').click()
  await expect(page.getByText('Thử một hình khác nhé!')).toBeVisible()
  await button('Hình 1').click()
  await teacher()
  await button('Trao lượt').click()
  await child()
  await button('Đặt cạnh apple').click()
  await teacher()
  await expect(page.getByText('Hai bé đã hoàn thành lượt.')).toBeVisible()
  await button('Lượt tiếp theo').click()
  await expect(page.getByText('Lượt 2/3', { exact: false })).toBeVisible()
})

test('mystery, find and wheel share the teacher and pupil stages', async ({ page }) => {
  const { open, child, teacher, button } = demo(page)
  await open('GUESS_PICTURE')
  await button('Mở ô 1').click()
  await expect(button('Mở ô 1')).toHaveCount(0)
  await child()
  await expect(page.locator('.mystery-answer')).toHaveCount(0)
  await button('I KNOW!').click()
  await teacher()
  await button('Công bố đáp án').click()
  await child()
  await expect(page.locator('.mystery-answer')).toContainText('cat')
  await page.getByLabel('Cách mở ô').selectOption('auto')
  await page.getByLabel('Kích thước lưới').selectOption('6')
  await page.getByLabel('Cách trả lời').selectOption('CHOICE')
  await teacher()
  await expect(page.locator('.mystery-cell')).toHaveCount(36)
  await button('Bắt đầu câu hỏi').click()
  await button('Tạm dừng mở hình').click()
  await button('Tiếp tục mở hình').click()
  await child()
  await button('I KNOW!').click()
  await button('fish').click()
  await expect(page.getByText('Nice try!', { exact: true })).toBeVisible()
  await button('I KNOW!').click()
  await button('cat').click()
  await expect(page.getByText('Great job!', { exact: true })).toBeVisible()

  await open('FIND_OBJECTS')
  await button('Bắt đầu câu hỏi').click()
  await child()
  await button('book').click()
  await expect(button('folder')).toBeDisabled()
  await expect(page.getByText('Chờ cô công bố nhé!')).toBeVisible()
  await teacher()
  await button('Cô công bố kết quả').click()
  await child()
  await expect(page.getByText('Well done!', { exact: true })).toBeVisible()
  await page.getByLabel('Hiện kết quả').selectOption('instant')
  await teacher()
  await button('Bắt đầu câu hỏi').click()
  await child()
  await button('door').click()
  await expect(page.getByText('Nice try!', { exact: true })).toBeVisible()

  await open('LUCKY_WHEEL')
  await button('Chọn bé mẫu').click()
  await child()
  await expect(button('Quay vòng quay')).toBeDisabled()
  await teacher()
  await button('Cho phép bé mẫu quay').click()
  await child()
  await button('Quay vòng quay').click()
  await teacher()
  await button('Bé trả lời sai').click()
  await child()
  await expect(page.getByText('Nice try!', { exact: true })).toBeVisible()
  await teacher()
  await button('Lượt tiếp theo').click()
  await child()
  await expect(button('Quay vòng quay')).toBeDisabled()
  const learning = page.getByLabel('Chế độ học')
  await learning.selectOption('PICTURE_CHALLENGE')
  await expect(page.locator('.wheel-face')).toBeVisible()
  await learning.selectOption('FLASHCARD_REVIEW')
  await expect(page.locator('.wheel-face')).toBeVisible()
})

test('preview fits desktop, tablet and phone viewports', async ({ page }) => {
  test.setTimeout(90_000)
  const { open } = demo(page)
  for (const mode of ['PICTURE_WORD', 'GUESS_PICTURE', 'FIND_OBJECTS', 'LUCKY_WHEEL']) {
    await open(mode)
    for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080], [768, 1024], [360, 780]]) {
      await page.setViewportSize({ width, height })
      await expect(page.locator('.game-demo')).toBeVisible()
      const icon = await page.locator('.game-preview-title .step-icon').boundingBox()
      expect(icon.width).toBe(icon.height)
      expect(icon.width).toBeLessThan(56)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
  }
})

test('preview stops speech and its reveal timer when leaving the active view', async ({ page }) => {
  await page.addInitScript(() => {
    const calls = window.demoAudio = { spoken: [], canceled: 0, voice: true, intervals: new Set() }
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text } }
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => calls.voice ? [{ lang: 'en-US', localService: true }] : [],
      speak: utterance => {
        if (!calls.voice) utterance.onerror({ error: 'voice-unavailable' })
        else calls.spoken.push(utterance.text)
      },
      cancel: () => { calls.canceled += 1 },
    } })
    const start = window.setInterval.bind(window)
    const stop = window.clearInterval.bind(window)
    window.setInterval = (callback, delay, ...args) => {
      const id = start(callback, delay, ...args)
      if (delay === 65) calls.intervals.add(id)
      return id
    }
    window.clearInterval = id => { calls.intervals.delete(id); stop(id) }
  })
  const { open, button } = demo(page)
  await open('LISTEN_PICTURE')
  await button('Nghe câu đọc').click()
  expect(await page.evaluate(() => window.demoAudio.spoken)).toEqual(['Touch the apple!'])
  const canceled = await page.evaluate(() => window.demoAudio.canceled)
  await button('Cách chơi').click()
  expect(await page.evaluate(() => window.demoAudio.canceled)).toBeGreaterThan(canceled)
  await button('Màn hình bé').click()
  expect(await page.evaluate(() => window.demoAudio.spoken)).toHaveLength(1)
  await page.evaluate(() => { window.demoAudio.voice = false })
  await button('Nghe câu đọc').click()
  await expect(page.getByText('Nghe cô đọc qua Meet')).toBeVisible()
  expect(await page.evaluate(() => window.demoAudio.spoken)).toHaveLength(1)

  await open('GUESS_PICTURE')
  await page.getByLabel('Cách mở ô').selectOption('auto')
  await button('Bắt đầu câu hỏi').click()
  await expect.poll(() => page.evaluate(() => window.demoAudio.intervals.size)).toBe(1)
  const list = page.getByRole('link', { name: /Quay lại danh sách trò chơi/ })
  await list.click()
  await expect(page.locator('.game-demo')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.demoAudio.intervals.size)).toBe(0)
})

test('catalog edit and delete actions keep the list open while the card opens the curriculum', async ({ page, baseURL }) => {
  const headers = { Origin: baseURL }
  expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  expect((await page.request.post('/api/curricula', { headers, data: {
    revision: 0, info: { fields: { curriculum_code: 'edit-list', title: 'Giáo trình thử' } }, tables: {},
  } })).ok()).toBe(true)
  await page.goto('/lessons?view=curricula')
  const list = page.url()
  await page.getByLabel('Thao tác · Giáo trình thử', { exact: true }).click()
  await expect(page).toHaveURL(list)
  await page.getByRole('button', { name: 'Sửa · Giáo trình thử' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(page).toHaveURL(list)
  await dialog.getByRole('button', { name: 'Hủy' }).click()
  await expect(page).toHaveURL(list)
  await page.getByLabel('Thao tác · Giáo trình thử', { exact: true }).click()
  await page.getByRole('button', { name: 'Sửa · Giáo trình thử' }).click()
  await dialog.getByLabel('Tên', { exact: true }).fill('Giáo trình đã đổi')
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(list)
  await page.getByLabel('Thao tác · Giáo trình đã đổi', { exact: true }).click()
  page.once('dialog', confirm => confirm.dismiss())
  await page.getByRole('button', { name: 'Xóa · Giáo trình đã đổi' }).click()
  await expect(page).toHaveURL(list)
  const card = page.getByRole('heading', { name: 'Giáo trình đã đổi' })
  const box = await card.boundingBox()
  await page.mouse.click(box.x + 4, box.y + 4)
  await expect(page).toHaveURL(/book=edit-list/)
})

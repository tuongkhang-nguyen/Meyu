import { expect, test } from '@playwright/test'
import { openTeacherMenu } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

test('the full title fits at 280px and starting by keyboard focuses the next stage', async ({ page, playwright, baseURL }) => {
  await page.setViewportSize({ width: 280, height: 640 })
  const headers = apiHeaders(baseURL)
  const seat = await playwright.request.newContext({ extraHTTPHeaders: headers })
  const title = 'Bài học tiếng Anh cho các bé hôm nay với những từ dài và cách trình bày bên cạnh Meet'
  try {
    expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBeTruthy()
    const saved = await page.request.post('/api/lessons', {
      headers, data: { name: title, cards: [
        { word: 'blue', picture: { kind: 'EMOJI', value: '🟦' } },
        { word: 'red', picture: { kind: 'EMOJI', value: '🟥' } },
        { word: 'green', picture: { kind: 'EMOJI', value: '🟩' } },
      ] },
    })
    expect(saved.ok()).toBeTruthy()
    const lesson = await saved.json()
    const opened = await page.request.post('/api/lessons/' + lesson.id + '/rooms', {
      headers, data: { mode: 'LISTEN_PICTURE', choiceCount: 2, introduceWords: true },
    })
    expect(opened.ok()).toBeTruthy()
    const { room } = await opened.json()
    expect((await seat.post(baseURL + '/api/rooms/' + room.code + '/join', {
      data: { avatar: 'rabbit', name: 'An' },
    })).ok()).toBeTruthy()
    await page.goto('/teacher/' + room.code)
    await page.getByRole('button', { name: title, exact: true }).click()
    const expanded = page.locator('#teacher-full-title')
    await expect(expanded).toHaveText(title)
    await expect(expanded).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(280)
    await page.getByRole('button', { name: title, exact: true }).click()
    await page.getByRole('button', { name: 'Bắt đầu', exact: true }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Giới thiệu từ', exact: true })).toBeFocused()
  } finally {
    await seat.dispose()
  }
})

test('the teacher keeps the round action in view and sees unanswered pupils first', async ({ page, playwright, baseURL }, testInfo) => {
  const title = 'Vườn từ vựng tiếng Anh của lớp Mầm Non với những con vật quen thuộc và các bạn mới'
  const prompt = 'Look at the three pictures in front of you. Find the little yellow duck next to the blue pond. When you are ready, touch the picture of the duck so we can all say its name together and help it find its friends.'
  const headers = apiHeaders(baseURL)
  const roomApi = baseURL + '/api/rooms/'
  const seats = []
  try {
    await page.setViewportSize({ width: 360, height: 720 })
    const session = await page.request.post(baseURL + '/api/teacher-session', { headers, data: {} })
    expect(session.ok()).toBeTruthy()
    const lessonResponse = await page.request.post(baseURL + '/api/lessons', {
      headers,
      data: {
        name: title,
        cards: [
          { word: 'duck', picture: { kind: 'ANIMAL', value: 'a2' }, readPrompt: prompt },
          { word: 'cow', picture: { kind: 'ANIMAL', value: 'a3' } },
          { word: 'pig', picture: { kind: 'ANIMAL', value: 'a4' } },
        ],
      },
    })
    const lesson = await lessonResponse.json()
    expect(lessonResponse.ok(), JSON.stringify(lesson)).toBeTruthy()
    const roomResponse = await page.request.post(baseURL + '/api/lessons/' + lesson.id + '/rooms', {
      headers, data: { mode: 'LISTEN_PICTURE', choiceCount: 3, teacherName: 'Mai', introduceWords: false, autoReview: false },
    })
    expect(roomResponse.ok()).toBeTruthy()
    const { room } = await roomResponse.json()
    for (const avatar of ['rabbit', 'chick', 'duck', 'cow', 'pig', 'sheep']) {
      const seat = await playwright.request.newContext({ extraHTTPHeaders: headers })
      seats.push(seat)
      const joined = await seat.post(roomApi + room.code + '/join', { data: { avatar, name: 'Nguyễn Ngọc Anh ' + avatar } })
      expect(joined.ok()).toBeTruthy()
    }
    await page.goto(baseURL + '/teacher/' + room.code)
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    await expect(page.locator('.roster-count')).toHaveText('6/6 bé')
    await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(page.getByRole('heading', { name: prompt })).toBeVisible()
    const reveal = page.getByRole('button', { name: 'Hiện đáp án', exact: true })
    const roster = page.getByRole('list', { name: 'Các bé trong phòng' })
    const meter = page.getByRole('progressbar', { name: 'Tiến độ chọn đáp án' })
    const controls = page.getByRole('region', { name: 'Điều khiển câu hiện tại' })
    await expect(page.getByRole('group', { name: 'Thao tác nhanh' }).getByRole('button', { name: 'Cô đang nói' })).toBeVisible()
    await expect(controls.getByRole('button', { name: 'Quan sát bé' })).toHaveCount(0)
    await expect(controls.getByRole('button', { name: 'Bỏ qua câu', exact: true })).toHaveCount(0)
    const more = await openTeacherMenu(page, 'Thêm')
    await expect(controls.getByRole('button', { name: 'Bỏ qua câu', exact: true })).toBeVisible()
    await expect(controls.getByRole('button', { name: 'Cho cả lớp thử lại', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(more).toBeHidden()
    await expect(page.getByRole('list', { name: 'Giai đoạn buổi học' }).locator('[aria-current="step"]')).toHaveText('Chơi')
    await expect(page.locator('.roster-rewards').first()).toHaveText('0 sao buổi học')
    await expect(meter).toHaveAttribute('aria-valuenow', '0')
    for (const width of [800, 360]) {
      await page.setViewportSize({ width, height: 720 })
      await page.evaluate(() => scrollTo(0, 0))
      await expect(reveal, `primary action at ${width}px`).toBeInViewport({ ratio: 1 })
      const progress = await page.locator('.round-control-progress').boundingBox()
      const action = await reveal.boundingBox()
      const question = await page.locator('.teacher-main').boundingBox()
      expect(progress.width).toBeGreaterThan(100)
      expect(progress.x + progress.width).toBeLessThanOrEqual(action.x)
      if (width === 800) expect(progress.y).toBeGreaterThan(question.y)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      expect(await roster.evaluate(el => el.scrollHeight)).toBeGreaterThan(await roster.evaluate(el => el.clientHeight))
      expect(await roster.evaluate(el => el.scrollWidth)).toBe(await roster.evaluate(el => el.clientWidth))
    }
    await page.screenshot({ path: testInfo.outputPath('long-prompt-teacher-360.png') })
    await roster.focus()
    await page.keyboard.press('End')
    await expect.poll(() => roster.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
    await expect(roster.getByText('Nguyễn Ngọc Anh sheep', { exact: true })).toBeInViewport()
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    await expect(reveal).toBeInViewport({ ratio: 1 })

    const snapshot = await (await page.request.get(roomApi + room.code)).json()
    const duck = snapshot.round.options.find(option => snapshot.round.pictures[option].value === 'a2')
    expect(duck).toBeDefined()
    await expect.poll(() => Date.now() >= snapshot.room.timing.choicesOpenAt).toBe(true)
    const picked = await seats[0].post(roomApi + room.code + '/choices', {
      data: { roundId: snapshot.round.roundId, attemptId: snapshot.round.attemptId, choice: duck },
    })
    expect(picked.ok()).toBeTruthy()
    await expect(meter).toHaveAttribute('aria-valuenow', '1')
    const options = page.getByRole('list', { name: 'Các phương án' })
    await expect(options.locator('.teacher-option-count')).toHaveText(['1 bé'])
    await expect(page.getByRole('group', { name: 'Lọc các bé theo trạng thái' })).toHaveCount(0)
    await expect(page.getByText('1/6 bé đã chọn', { exact: true })).toHaveCount(1)
    const rows = roster.getByRole('listitem')
    await expect(rows).toHaveCount(6)
    await expect(rows.first()).toHaveAttribute('data-submitted', 'false')
    await expect(rows.last()).toContainText('Nguyễn Ngọc Anh rabbit')
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.evaluate(() => scrollTo(0, 0))
    await page.screenshot({ path: testInfo.outputPath('teacher-dashboard-desktop.png') })
    await page.setViewportSize({ width: 360, height: 720 })
    await reveal.click()
    await page.getByRole('dialog', { name: 'Hiện đáp án ngay?' }).getByRole('button', { name: 'Hiện đáp án' }).click()
    await expect(options.locator('.teacher-option-count')).toHaveText(
      snapshot.round.options.map(option => option === duck ? '1 bé' : '0 bé'),
    )
    await expect(page.getByRole('button', { name: 'Câu tiếp theo' })).toBeVisible()
    await expect(rows).toHaveCount(6)
    await expect(rows.first()).toContainText('Đã bỏ qua')
    const retry = page.getByRole('button', { name: 'Cho cả lớp thử lại' })
    await expect(retry).toBeVisible()
    await expect(retry).toHaveText('Thử lại')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  } finally {
    await Promise.all(seats.map(seat => seat.dispose()))
  }
})

import { expect, test } from '@playwright/test'
import { inviteLink, nameChild, showAnswers, openTeacherMenu } from './room-entry.js'

async function tapPicture(page, api, cue, correct = true) {
  const response = await page.request.get(api)
  expect(response.ok()).toBe(true)
  const { round } = await response.json()
  const index = round.options.findIndex(option => (round.pictures[option].value === cue) === correct)
  expect(index).toBeGreaterThanOrEqual(0)
  await page.getByRole('button', { name: 'Hình ' + (index + 1), exact: true }).tap()
}

test('a class learns three cards, reviews a difficult word and creates a review lesson', async ({ browser, baseURL }) => {
  test.setTimeout(100_000)
  const desktop = await browser.newContext()
  const mobile = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, reducedMotion: 'reduce' })
  const other = await browser.newContext({ hasTouch: true })
  try {
    const [teacher, child, friend] = await Promise.all([desktop.newPage(), mobile.newPage(), other.newPage()])
    const childFrames = []
    child.on('websocket', socket => {
      if (socket.url().includes('/ws/rooms/')) {
        socket.on('framereceived', ({ payload }) => childFrames.push(JSON.parse(payload)))
      }
    })
    await child.addInitScript(() => {
      const spoken = []
      window.wordsSpoken = spoken
      Object.defineProperty(window, 'speechSynthesis', {
        value: {
          getVoices: () => [{ lang: 'en-US', localService: true }],
          cancel() {},
          speak(utterance) {
            spoken.push(utterance.text)
            queueMicrotask(() => utterance.onend())
          },
        },
      })
      window.SpeechSynthesisUtterance = class {
        constructor(text) { this.text = text }
      }
    })

    await teacher.goto(baseURL + '/lessons')
    await teacher.getByRole('button', { name: 'Mở thư viện', exact: true }).click()
    await expect(teacher.getByRole('button', { name: 'Bài học mới' })).toBeVisible()
    const origin = { Origin: baseURL }
    const png = await teacher.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 16
      canvas.height = 16
      const drawing = canvas.getContext('2d')
      drawing.fillStyle = '#667a9e'
      drawing.fillRect(0, 0, 16, 16)
      return canvas.toDataURL('image/png').split(',')[1]
    })
    const uploaded = await teacher.request.post(baseURL + '/api/lessons/images', {
      headers: origin, multipart: { image: { name: 'rainy.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') } },
    })
    expect(uploaded.status()).toBe(201)
    const picture = await uploaded.json()
    const cards = [
      { word: 'rainy', meaning: 'Có mưa', picture, readPrompt: 'It is rainy today.' },
      { word: 'sunny', meaning: 'Có nắng', picture: { kind: 'EMOJI', value: '☀️' }, readPrompt: 'It is sunny today.' },
      { word: 'cloudy', meaning: 'Nhiều mây', picture: { kind: 'EMOJI', value: '☁️' }, readPrompt: 'It is cloudy today.' },
    ]
    const lessonName = 'Thời tiết Phase 2'
    const saved = await teacher.request.post(baseURL + '/api/lessons', {
      headers: origin, data: { name: lessonName, note: 'Bài gốc', cards },
    })
    expect(saved.status()).toBe(201)
    await teacher.reload()
    const item = teacher.getByRole('listitem').filter({ has: teacher.getByRole('link', { name: 'Mở bài ' + lessonName }) })
    await item.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
    await item.getByRole('textbox', { name: 'Tên giáo viên' }).fill('Mai')
    const intro = item.getByRole('checkbox', { name: 'Giới thiệu từ trước khi chơi' })
    await expect(intro).toBeChecked()
    await intro.uncheck()
    await intro.check()
    await expect(item.getByRole('checkbox', { name: 'Tự chèn vòng ôn' })).toBeChecked()
    await item.getByRole('button', { name: 'Mở phòng', exact: true }).click()

    const invite = await inviteLink(teacher)
    const api = invite.replace('/join/', '/api/rooms/')
    const teacherUrl = teacher.url()
    await child.goto(invite)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    await expect(teacher.getByText('Cho cả lớp đọc theo')).toBeVisible()
    const firstCard = child.getByRole('region', { name: 'Thẻ giới thiệu' })
    await expect(firstCard.getByRole('heading', { name: 'rainy' })).toHaveAttribute('lang', 'en')
    await expect(firstCard.getByText('Có mưa')).toBeVisible()
    const introImage = firstCard.locator('img')
    await expect(introImage).toHaveAttribute('src', api.replace(baseURL, '') + '/images/' + picture.value)
    await expect.poll(() => introImage.evaluate(img => img.complete && img.naturalWidth === 16)).toBe(true)
    expect(await child.evaluate(() => window.wordsSpoken)).toEqual([])

    await child.reload()
    await expect(firstCard.getByRole('heading', { name: 'rainy' })).toBeVisible()
    expect(await child.evaluate(() => window.wordsSpoken)).toEqual([])
    await firstCard.getByRole('button', { name: 'Nghe từ tiếng Anh' }).tap()
    await expect.poll(() => child.evaluate(() => window.wordsSpoken)).toEqual(['rainy'])
    await teacher.getByRole('button', { name: 'Thẻ tiếp theo' }).click()
    await expect(firstCard.getByRole('heading', { name: 'sunny' })).toBeVisible()
    await friend.goto(invite)
    await nameChild(friend, 'Bảo')
    await friend.getByRole('button', { name: 'Chọn Gà con' }).tap()
    await expect(friend.getByRole('heading', { name: 'sunny', exact: true })).toBeVisible()
    await teacher.getByRole('button', { name: 'Thẻ tiếp theo' }).click()
    await expect(firstCard.getByRole('heading', { name: 'cloudy', exact: true })).toBeVisible()
    expect(await child.evaluate(() => window.wordsSpoken)).toEqual(['rainy'])
    await teacher.getByRole('button', { name: 'Vào chơi' }).click()

    await expect(child.getByText('Vòng 1/3', { exact: true })).toBeVisible()
    await tapPicture(child, api, picture.value, false)
    const avatarRow = child.getByRole('list', { name: 'Trạng thái chọn của lớp' })
    await expect(avatarRow.getByRole('img', { name: 'Thỏ đã chọn' })).toBeVisible()
    await expect(avatarRow.getByRole('img', { name: 'Gà con đang chờ' })).toBeVisible()
    await expect(child.locator('.choices-enter .play-option').first()).toHaveCSS('animation-name', 'none')
    const beforeReveal = await (await friend.request.get(api)).json()
    expect(beforeReveal.readiness).toEqual([
      { id: expect.any(String), avatar: 'rabbit', submitted: true },
      { id: expect.any(String), avatar: 'chick', submitted: false },
    ])
    for (const field of ['players', 'selection', 'report', 'answer', 'answerWord']) expect(beforeReveal).not.toHaveProperty(field)
    await tapPicture(friend, api, picture.value, false)
    await showAnswers(teacher, 2)
    await expect(teacher.getByRole('button', { name: 'Cho cả lớp thử lại' })).toHaveText('Thử lại')
    await expect(child.getByRole('img', { name: '0 trên 4 sao' })).toBeVisible()

    for (const [number, card, friendCorrect] of [[2, cards[1], false], [3, cards[2], true], [4, cards[0], true]]) {
      await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
      await expect(child.getByText('Vòng ' + number + '/4', { exact: true })).toBeVisible()
      const reviewLabel = 'Ôn lại nhé!'
      for (const page of [teacher, child]) {
        await expect(page.getByText(reviewLabel, { exact: true })).toHaveCount(number === 4 ? 1 : 0)
      }
      await tapPicture(child, api, card.picture.value)
      await tapPicture(friend, api, card.picture.value, friendCorrect)
      await showAnswers(teacher, 2)
      await expect(child.getByRole('heading', { name: 'Đáp án là ' + card.word + '!' })).toBeVisible()
    }
    await teacher.getByRole('button', { name: 'Hoàn thành bài' }).click()
    const report = teacher.getByRole('region', { name: 'Tổng kết của lớp' })
    await expect(report.getByRole('row', { name: /An/ })).toContainText('4/4 câu')
    await expect(report.getByRole('row', { name: /An/ })).toContainText('2/3 từ')
    await expect(report.getByRole('row', { name: /Bảo/ })).toContainText('1/3 từ')
    await expect(report.getByRole('row', { name: /Bảo/ })).toContainText('sunny')
    const observe = report.getByRole('row', { name: /An/ }).getByRole('button', { name: 'Xem màn hình An' })
    await expect(teacher.getByRole('region', { name: 'Màn chơi của các bé' })).toHaveCount(0)
    await observe.click()
    const monitor = teacher.getByRole('region', { name: 'Quan sát bé' })
    await expect(monitor.locator('iframe')).toHaveAttribute('title', 'Bản xem màn chơi của An')
    await monitor.getByRole('button', { name: 'Đóng xem màn hình' }).click()
    await expect(observe).toBeFocused()
    await expect(report.locator('.report-hard')).toContainText('rainy')
    await expect(report.locator('.report-hard')).not.toContainText('sunny')
    await expect(child.getByRole('img', { name: '3 trên 4 sao' })).toBeVisible()
    await expect(child.getByRole('heading', { name: 'Tổng kết của lớp' })).toHaveCount(0)
    expect(await (await child.request.get(api)).json()).not.toHaveProperty('report')
    expect(childFrames.every(frame => !Object.hasOwn(frame, 'report'))).toBe(true)
    const forbidden = await child.request.post(api + '/review-lesson', { headers: origin, data: {} })
    expect(forbidden.status()).toBe(403)

    await desktop.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL })
    await teacher.reload()
    await report.getByRole('button', { name: 'Sao chép tóm tắt' }).click()
    await expect(report.getByText('Đã sao chép tóm tắt.')).toBeVisible()
    const summary = await teacher.evaluate(() => navigator.clipboard.readText())
    expect(summary).toContain('An · 2/3 từ đúng ngay lần đầu')
    expect(summary).toContain('4/4 câu đã tham gia')
    expect(summary).toContain('Từ khó của cả lớp: rainy (Có mưa)')
    await report.getByRole('button', { name: 'Tạo bài ôn từ các từ khó' }).click()
    await expect(teacher.getByRole('heading', { name: 'Soạn bài', exact: true })).toBeVisible()
    await expect(teacher.getByRole('textbox', { name: 'Tên bài', exact: true })).toHaveValue(/^Ôn: Thời tiết Phase 2 · \d{2}\/\d{2}\/\d{4}$/)
    const reviewId = teacher.url().split('/').at(-1)
    const reviewLesson = await (await teacher.request.get(baseURL + '/api/lessons/' + reviewId)).json()
    expect(reviewLesson.draft.cards).toEqual([cards[0]])
    expect(reviewLesson.draft.note).toBe('')
    const repeated = await teacher.request.post(api + '/review-lesson', { headers: origin, data: {} })
    expect((await repeated.json()).id).toBe(reviewId)
    await teacher.goto(teacherUrl)
    await expect(report).toBeVisible()
    await openTeacherMenu(teacher)
    await teacher.getByRole('button', { name: 'Đóng phòng', exact: true }).click()
    await teacher.getByRole('dialog', { name: 'Đóng phòng chơi?' }).getByRole('button', { name: 'Đóng phòng' }).click()
    await expect(report).toHaveCount(0)
    expect((await teacher.request.get(baseURL + '/api/lessons/' + reviewId)).ok()).toBe(true)
  } finally {
    await Promise.all([desktop.close(), mobile.close(), other.close()])
  }
})

test('the report highlights the three hardest words before the individual scores', async ({ page, playwright, baseURL }) => {
  await page.setViewportSize({ width: 360, height: 720 })
  const headers = { Origin: baseURL }
  const child = await playwright.request.newContext({ extraHTTPHeaders: headers })
  try {
    const created = await page.request.post('/api/rooms', { headers, data: {
      mode: 'PICTURE_WORD', entries: [
        { word: 'apple', picture: '🍎' }, { word: 'pear', picture: '🍐' },
        { word: 'peach', picture: '🍑' }, { word: 'pineapple', picture: '🍍' },
      ],
    } })
    expect(created.ok()).toBeTruthy()
    const { room } = await created.json()
    const api = '/api/rooms/' + room.code
    expect((await child.post(baseURL + api + '/join', { data: { name: 'An', avatar: 'rabbit' } })).ok()).toBeTruthy()
    async function send(command, round) {
      const response = await page.request.post(api + '/commands', { headers, data: {
        command, roundId: round?.roundId, attemptId: round?.attemptId,
      } })
      expect(response.ok()).toBeTruthy()
      return response.json()
    }
    let view = await send('START')
    for (let i = 0; i < 4; i++) {
      await send('REVEAL', view.round)
      view = await send('NEXT', view.round)
    }
    expect(view.report.hardWords).toHaveLength(4)
    await page.goto('/teacher/' + room.code)
    const report = page.getByRole('region', { name: 'Tổng kết của lớp' })
    await expect(report.locator('.report-hard .report-chip strong'))
      .toHaveText(view.report.hardWords.slice(0, 3).map(word => word.term.word))
    await expect(report.getByRole('row', { name: /An/ })).toContainText('0/4 câu')
    await expect(report.locator('.report-hard').getByRole('button', { name: 'Tạo bài ôn từ các từ khó' })).toBeEnabled()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  } finally {
    await child.dispose()
  }
})

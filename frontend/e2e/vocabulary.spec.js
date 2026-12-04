import { expect, test } from '@playwright/test'
import { inviteLink, nameChild, nameTeacher, showAnswers, openTeacherMenu, retryRound } from './room-entry.js'

const weather = [
  { word: 'sunny', meaning: 'Có nắng', picture: '☀️' },
  { word: 'rainy', meaning: 'Có mưa', picture: '🌧️', prompt: 'It is rainy today.' },
  { word: 'cloudy', meaning: 'Nhiều mây', picture: '☁️' },
]

async function startDraft(page, baseURL, title = 'Weather') {
  await page.goto(baseURL)
  await page.getByRole('link', { name: 'Bài học của tôi' }).click()
  await page.getByRole('button', { name: 'Bài học mới' }).click()
  await page.getByRole('textbox', { name: 'Tên bài' }).fill(title)
  for (const { word } of weather) {
    await page.getByRole('button', { name: 'Thêm thẻ' }).click()
    await page.getByRole('textbox', { name: 'Từ hoặc cụm từ tiếng Anh' }).last().fill(word)
  }
}

async function addCues(page, includePictures = true) {
  for (const [index, term] of weather.entries()) {
    const card = page.locator('.lesson-card').nth(index)
    await card.getByText('Nghĩa và câu đọc', { exact: true }).click()
    await card.getByRole('textbox', { name: /Nghĩa tiếng Việt/ }).fill(term.meaning)
    if (term.prompt) await card.getByRole('textbox', { name: /Câu đọc qua Meet/ }).fill(term.prompt)
    if (includePictures) {
      await card.getByRole('button', { name: 'Chọn hình có sẵn', exact: true }).click()
      await card.getByRole('button', { name: 'Chọn hình ' + term.picture, exact: true }).click()
    }
  }
}

async function upload(page, card, mime, filename, color) {
  const data = await page.evaluate(({ mime, color }) => {
    const canvas = document.createElement('canvas')
    canvas.width = 48
    canvas.height = 32
    const drawing = canvas.getContext('2d')
    drawing.fillStyle = color
    drawing.fillRect(0, 0, 48, 32)
    drawing.fillStyle = 'white'
    drawing.fillRect(11, 6, 5, 17)
    return canvas.toDataURL(mime)
  }, { mime, color })
  expect(data).toContain('data:' + mime + ';base64,')
  await card.locator('input[type=file]').setInputFiles({
    name: filename, mimeType: mime, buffer: Buffer.from(data.split(',')[1], 'base64'),
  })
  const picture = card.getByRole('img', { name: 'Hình minh họa của thẻ' }).and(card.locator('img[src^="/api/lessons/images/"]'))
  await expect(picture).toBeVisible()
  await expect.poll(() => picture.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true)
  return picture.getAttribute('src')
}

function trackRoom(page) {
  const frames = []
  page.on('websocket', socket => {
    if (socket.url().includes('/ws/rooms/')) socket.on('framereceived', ({ payload }) => frames.push(JSON.parse(payload)))
  })
  return frames
}

test('a stale editor preserves its draft on save and room creation', async ({ page, baseURL }) => {
  await page.goto('/lessons')
  await expect(page.getByRole('button', { name: 'Bài học mới' })).toBeEnabled()
  const headers = { Origin: baseURL }
  const draft = { name: 'Revision test', note: '', cards: [
    { word: 'duck', picture: { kind: 'ANIMAL', value: 'a2' } },
    { word: 'cow', picture: { kind: 'ANIMAL', value: 'a3' } },
  ] }
  const created = await page.request.post('/api/lessons', { headers, data: draft })
  expect(created.status()).toBe(201)
  const lesson = await created.json()
  const api = '/api/lessons/' + lesson.id
  await page.goto('/lessons/' + lesson.id)
  const name = page.getByRole('textbox', { name: 'Tên bài' })
  await name.fill('Bản nháp của cô')
  expect((await page.request.post(api, { headers, data: {
    revision: lesson.revision, draft: { ...draft, name: 'Phiên bản mới' },
  } })).ok()).toBe(true)
  await page.getByRole('button', { name: 'Lưu bài', exact: true }).click()
  const loadLatest = page.getByRole('link', { name: 'Tải phiên bản mới trong tab khác' })
  await expect(loadLatest).toBeVisible()
  const popupOpened = page.waitForEvent('popup')
  await loadLatest.click()
  const latest = await popupOpened
  await expect(latest.getByRole('textbox', { name: 'Tên bài' })).toHaveValue('Phiên bản mới')
  await latest.close()
  await expect(name).toHaveValue('Bản nháp của cô')
  await page.getByRole('radio', { name: '2 phương án' }).check()
  await page.getByRole('button', { name: 'Lưu và tạo phòng' }).click()
  const roomRequest = page.waitForResponse(response => response.url().endsWith(api + '/rooms'))
  await nameTeacher(page)
  expect((await roomRequest).status()).toBe(409)
  await expect(name).toHaveValue('Bản nháp của cô')
  await expect(page).toHaveURL(new URL('/lessons/' + lesson.id, baseURL).href)
  expect((await (await page.request.get(api)).json()).draft.name).toBe('Phiên bản mới')

  const study = await page.context().newPage()
  await study.goto('/lessons?view=study&source=lessons&saved=' + lesson.id + '&configure=1')
  await expect(study.getByRole('option', { name: '3 phương án' })).toBeDisabled()
  await expect(study.getByRole('option', { name: '2 phương án' })).toBeEnabled()
  await study.close()
})

test('Weather drafts, preview and uploaded pictures carry through a real three-client room', async ({ browser, baseURL }, testInfo) => {
  test.setTimeout(120_000)
  const teacherContext = await browser.newContext({ viewport: { width: 1366, height: 900 } })
  const childContext = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })
  const friendContext = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })
  try {
    const teacher = await teacherContext.newPage()
    const child = await childContext.newPage()
    const friend = await friendContext.newPage()
    const childFrames = trackRoom(child)
    const friendFrames = trackRoom(friend)
    await startDraft(teacher, baseURL)
    const lessonURL = teacher.url()
    const lessonsApi = lessonURL.replace('/lessons/', '/api/lessons/')
    await teacher.getByRole('textbox', { name: /Chủ đề hoặc ghi chú/ }).fill('Từ chỉ thời tiết')
    await teacher.getByRole('button', { name: 'Lưu bài', exact: true }).click()
    await expect(teacher.getByRole('status').filter({ hasText: 'Đã lưu' })).toBeVisible()
    await teacher.reload()
    await expect(teacher.getByRole('textbox', { name: 'Tên bài' })).toHaveValue('Weather')
    await teacher.getByRole('button', { name: 'Xem trước' }).click()
    const validation = teacher.getByRole('alertdialog', { name: 'Cô kiểm tra lại' })
    await expect(validation.getByRole('listitem')).toHaveCount(3)
    await expect(validation).toContainText('Chọn hoặc tải lên một hình cho thẻ này.')
    await validation.getByRole('button', { name: 'Đã hiểu' }).click()
    await addCues(teacher)
    const rainy = teacher.locator('.lesson-card').nth(1)
    const original = await upload(teacher, rainy, 'image/jpeg', 'rainy-original.jpg', '#496886')
    await rainy.getByRole('button', { name: 'Gỡ hình' }).click()
    await expect(rainy.getByRole('img', { name: 'Hình minh họa của thẻ' })).toHaveAttribute('data-default-image', 'true')
    const replacement = await upload(teacher, rainy, 'image/webp', 'rainy-replacement.webp', '#6378ad')
    expect(replacement).not.toBe(original)
    expect(replacement).not.toContain('rainy')
    const uploadedId = replacement.split('/').at(-1)
    await teacher.getByRole('button', { name: 'Đưa thẻ 2 lên' }).click()
    await expect(teacher.getByRole('textbox', { name: 'Từ hoặc cụm từ tiếng Anh' }).first()).toHaveValue('rainy')

    await teacher.getByRole('radio', { name: 'Đọc nghĩa, chọn từ' }).check()
    await expect(teacher.getByRole('textbox', { name: /Nghĩa tiếng Việt/ }).first()).toHaveValue('Có mưa')
    await teacher.getByRole('radio', { name: 'Nghe và chạm hình' }).check()
    await expect(teacher.locator('.lesson-card').first().getByRole('img', { name: 'Hình minh họa của thẻ' })).toHaveAttribute('src', replacement)
    await teacher.getByRole('radio', { name: '2 phương án' }).check()
    await teacher.screenshot({ path: testInfo.outputPath('editor-desktop.png') })
    await teacher.getByRole('button', { name: 'Xem trước' }).click()
    await expect(teacher.getByRole('heading', { name: 'Xem trước' })).toBeVisible()
    await expect(teacher.getByText(weather[1].prompt, { exact: true })).toBeVisible()
    await expect(teacher.locator('.option-grid button.animal-button')).toHaveCount(2)
    await teacher.getByRole('button', { name: 'Hình 1', exact: true }).click()
    await expect(teacher.locator('.choice-status')).toHaveText(/Đúng rồi!|Cố lên, mình thử tiếp nhé!/)
    await expect(teacher.getByRole('heading', { name: 'Đáp án là rainy!' })).toBeVisible()
    const savedBeforePreview = await (await teacher.request.get(lessonsApi)).json()
    expect(savedBeforePreview.draft.cards[0].word).toBe('sunny')
    expect(savedBeforePreview.draft.cards[1].picture).toBeUndefined()

    await teacher.getByRole('button', { name: 'Lưu và tạo phòng' }).click()
    await nameTeacher(teacher)
    const invite = await inviteLink(teacher)
    const roomApi = invite.replace('/join/', '/api/rooms/')
    await Promise.all([child.goto(invite), friend.goto(invite)])
    await nameChild(child, 'An')
    await nameChild(friend, 'Bảo')
    expect((await child.request.get(baseURL + '/api/lessons')).status()).toBe(403)
    expect((await child.request.get(roomApi + '/images/' + uploadedId)).status()).toBe(404)
    await child.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await friend.getByRole('button', { name: 'Chọn Gà con' }).tap()
    const childDraft = { name: 'Child', note: '', cards: [] }
    const teacherActions = [
      ['/api/teacher-session', { accessCode: '' }],
      ['/api/lessons', childDraft],
      ['/api/lessons/preview', { draft: childDraft, mode: 'LISTEN_PICTURE', choiceCount: 2 }],
      [roomApi + '/commands', { command: 'START' }],
    ]
    for (const [path, data] of teacherActions) {
      const response = await child.request.post(new URL(path, baseURL).href, {
        headers: { Origin: baseURL }, data,
      })
      expect(response.status(), path).toBe(403)
    }
    expect((await child.request.get(baseURL + replacement)).status()).toBe(403)
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    await expect(teacher.getByRole('heading', { name: weather[1].prompt })).toBeVisible()
    await openTeacherMenu(teacher)
    const promptSwitch = teacher.getByRole('switch', { name: 'Hiện câu đọc trên màn bé' })
    const childPrompt = child.locator('.child-prompt [lang="en"]')
    await expect(promptSwitch).toBeChecked()
    await expect(childPrompt).toHaveText(weather[1].prompt)
    let releaseSettings
    const settingsHeld = new Promise(resolve => { releaseSettings = resolve })
    await teacher.route('**/settings', async route => {
      await settingsHeld
      await route.continue()
    }, { times: 1 })
    try {
      await promptSwitch.uncheck()
      await expect(promptSwitch).not.toBeChecked()
      await expect(promptSwitch).toBeDisabled()
      await expect(childPrompt).toHaveText(weather[1].prompt)
    } finally {
      releaseSettings()
    }
    await expect(childPrompt).toHaveCount(0)
    await expect(child.getByRole('button', { name: 'Nghe câu đọc' })).toBeEnabled()
    await teacher.route('**/settings', route => route.abort('failed'), { times: 1 })
    await promptSwitch.click()
    await expect(teacher.getByRole('alert')).toContainText('Chưa nhận được xác nhận')
    await expect(promptSwitch).not.toBeChecked()
    await expect(childPrompt).toHaveCount(0)
    await promptSwitch.check()
    await expect(childPrompt).toHaveText(weather[1].prompt)
    await expect(child.locator('.option-grid button.animal-button')).toHaveCount(2)
    const first = await (await child.request.get(roomApi)).json()
    for (const field of ['prompt', 'answer', 'answerWord', 'answerMeaning', 'answerPrompt', 'answerPicture',
      'players', 'entries', 'draft', 'selection']) {
      expect(first).not.toHaveProperty(field)
    }
    expect(first.round.labels).toBeUndefined()
    expect(first.round.choiceWords).toBeUndefined()
    expect((await (await teacher.request.get(roomApi)).json()).round.choiceWords).toBeDefined()
    const correct = first.round.options.findIndex(option => first.round.pictures[option].value === uploadedId)
    expect(correct).toBeGreaterThanOrEqual(0)
    const childChoice = 'Hình ' + (correct + 1)
    const friendChoice = 'Hình ' + (2 - correct)
    const roomImage = child.locator('.option-grid .choice-image')
    await expect(roomImage).toHaveAttribute('src', roomApi.replace(baseURL, '') + '/images/' + uploadedId)
    await expect.poll(() => roomImage.evaluate(image => image.complete && image.naturalWidth === 48)).toBe(true)
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    for (const tile of await child.locator('.option-grid button.animal-button').all()) {
      const bounds = await tile.boundingBox()
      expect(bounds.width).toBeGreaterThanOrEqual(64)
      expect(bounds.height).toBeGreaterThanOrEqual(64)
    }
    await child.screenshot({ path: testInfo.outputPath('round-mobile.png') })
    await child.getByRole('button', { name: childChoice, exact: true }).tap()
    const childRow = teacher.locator('.roster li').filter({ has: teacher.getByText('An', { exact: true }) })
    const friendRow = teacher.locator('.roster li').filter({ has: teacher.getByText('Bảo', { exact: true }) })
    await expect(childRow.locator('.player-selection')).toContainText(childChoice)
    await expect(childRow.locator('.player-result')).toHaveText('Đã chọn')
    await expect(child.locator('.choice-status')).toHaveText('Con đã chọn!')
    await expect.poll(() => childFrames.some(frame => frame.selection === first.round.options[correct])).toBeTruthy()
    for (const [frames, expected] of [[childFrames, first.round.options[correct]], [friendFrames, undefined]]) {
      for (const frame of frames) {
        expect(frame).not.toHaveProperty('answer')
        expect(frame).not.toHaveProperty('answerWord')
        expect(frame).not.toHaveProperty('answerMeaning')
        expect(frame).not.toHaveProperty('answerPrompt')
        expect(frame).not.toHaveProperty('answerPicture')
        expect(frame).not.toHaveProperty('players')
        expect(frame).not.toHaveProperty('prompt')
        expect(frame).not.toHaveProperty('correct')
        expect(frame.round?.choiceWords).toBeUndefined()
        if (frame.selection) expect(frame.selection).toBe(expected)
      }
    }
    await child.reload()
    await expect(child.locator('.choice-status')).toHaveText('Con đã chọn!')
    await expect(child.getByRole('button', { name: childChoice + ', con đã chọn' })).toBeDisabled()

    const owner = await teacherContext.newPage()
    await owner.goto(baseURL + '/lessons')
    const item = owner.getByRole('listitem').filter({ has: owner.getByRole('link', { name: 'Mở bài Weather', exact: true }) })
    await item.locator('.lesson-menu summary').click()
    await item.getByRole('button', { name: 'Nhân bản' }).click()
    await expect(owner.getByRole('textbox', { name: 'Tên bài' })).toHaveValue('Weather (bản sao)')
    await owner.goto(lessonURL)
    await owner.getByRole('textbox', { name: 'Từ hoặc cụm từ tiếng Anh' }).first().fill('snowy')
    await owner.getByRole('button', { name: 'Gỡ hình' }).first().click()
    await owner.getByRole('button', { name: 'Lưu bài', exact: true }).click()
    await expect(owner.getByRole('status').filter({ hasText: 'Đã lưu' })).toBeVisible()
    await owner.goto(baseURL + '/lessons')
    await item.locator('.lesson-menu summary').click()
    owner.once('dialog', dialog => dialog.dismiss())
    await item.getByRole('button', { name: 'Xóa', exact: true }).click()
    await expect(item).toBeVisible()
    owner.once('dialog', dialog => dialog.accept())
    await item.getByRole('button', { name: 'Xóa', exact: true }).click()
    await expect(item).toHaveCount(0)
    expect((await owner.request.get(lessonsApi)).status()).toBe(404)
    expect((await child.request.get(roomApi + '/images/' + uploadedId)).status()).toBe(200)

    await friend.getByRole('button', { name: friendChoice, exact: true }).tap()
    await showAnswers(teacher, 2)
    await expect.poll(() => childFrames.some(frame => frame.room.state === 'ROUND_REVEALED' &&
      frame.round.choiceWords?.[frame.answer] === 'rainy')).toBeTruthy()
    const revealed = await (await child.request.get(roomApi)).json()
    expect(revealed.round.choiceWords[revealed.answer]).toBe('rainy')
    for (const page of [child, friend]) {
      await expect(page.getByRole('heading', { name: 'Đáp án là rainy!' })).toBeVisible()
      await expect(page.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
      const answerCard = page.getByRole('region', { name: 'Thẻ đáp án' })
      await expect(answerCard.getByText('Có mưa', { exact: true })).toBeVisible()
      await expect(answerCard.getByText('It is rainy today.', { exact: true })).toHaveAttribute('lang', 'en')
      await expect(answerCard.locator('img')).toHaveAttribute('src', /\/images\//)
    }
    await expect(friendRow.locator('.player-selection')).toContainText(friendChoice)
    await expect(friendRow.locator('.player-result')).toHaveText('Chưa đúng')
    await expect(child.getByText('Đúng rồi!')).toBeVisible()
    await expect(friend.getByText('Cố lên, mình thử tiếp nhé!')).toBeVisible()
    await retryRound(teacher)
    await expect(child.getByRole('button', { name: childChoice, exact: true })).toBeEnabled()
    await child.getByRole('button', { name: childChoice, exact: true }).tap()
    await friend.getByRole('button', { name: friendChoice, exact: true }).tap()
    await showAnswers(teacher, 2)
    await expect(child.getByRole('heading', { name: 'Đáp án là rainy!' })).toBeVisible()
    await expect(child.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    for (const word of ['sunny', 'cloudy']) {
      await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
      await expect(teacher.getByRole('heading', { name: word, exact: true })).toBeVisible()
      const { round } = await (await child.request.get(roomApi)).json()
      const picture = weather.find(term => term.word === word).picture
      const index = round.options.findIndex(option => round.pictures[option].value === picture)
      const tile = { name: 'Hình ' + (index + 1), exact: true }
      await child.getByRole('button', tile).tap()
      await friend.getByRole('button', tile).tap()
      await showAnswers(teacher, 2)
      await expect(friend.getByRole('heading', { name: 'Đáp án là ' + word + '!' })).toBeVisible()
    }
    await teacher.getByRole('button', { name: 'Hoàn thành' }).click()
    await expect(teacher.getByRole('heading', { name: 'Đã hoàn thành bài' })).toBeVisible()
    for (const page of [child, friend]) {
      await expect(page.getByRole('heading', { name: 'Cả lớp đã học xong!' })).toBeVisible()
      await expect(page.locator('.reward-game strong')).toHaveText(page === child ? '7' : '5')
    }
  } finally {
    await Promise.all([teacherContext.close(), childContext.close(), friendContext.close()])
  }
})

for (const [game, clue] of [['Nhìn hình, chọn từ', '☀️'], ['Đọc nghĩa, chọn từ', 'Có nắng']]) {
  test('Weather plays with three choices in ' + game, async ({ page, browser, baseURL }, testInfo) => {
    await startDraft(page, baseURL, 'Weather · ' + game)
    await addCues(page)
    await page.getByRole('radio', { name: game }).check()
    await page.getByRole('radio', { name: '3 phương án' }).check()
    await page.getByRole('button', { name: 'Xem trước' }).click()
    await expect(page.locator('.round-clue')).toHaveText(clue)
    await expect(page.locator('.option-grid button.animal-button')).toHaveCount(3)
    await page.getByRole('button', { name: 'Lưu và tạo phòng' }).click()
    await nameTeacher(page)
    const guest = await browser.newPage({ viewport: { width: 360, height: 720 }, hasTouch: true })
    try {
      await guest.goto(await inviteLink(page))
      await nameChild(guest, 'An')
      await guest.getByRole('button', { name: 'Chọn Thỏ' }).click()
      await page.getByRole('button', { name: 'Bắt đầu' }).click()
      await expect(guest.locator('.round-clue')).toHaveText(clue)
      const cards = guest.locator('.option-grid button.animal-button')
      await expect(cards).toHaveCount(3)
      await expect(cards.first()).toBeEnabled()
      const appearances = await cards.evaluateAll(buttons => buttons.map(button => {
        const style = getComputedStyle(button)
        return [style.backgroundColor, style.borderTopColor, style.boxShadow]
      }))
      expect(appearances).toEqual([appearances[0], appearances[0], appearances[0]])
      await guest.screenshot({ path: testInfo.outputPath('neutral-choices-360.png'), animations: 'disabled' })

      await guest.getByRole('button', { name: 'sunny', exact: true }).click()
      const selected = cards.filter({ has: guest.locator('.tile-badge.chosen') })
      await expect(selected).toHaveAttribute('aria-pressed', 'true')
      await expect(selected).not.toHaveCSS('background-color', appearances[0][0])
      await showAnswers(page, 1)
      await expect(guest.getByRole('heading', { name: 'Đáp án là sunny!' })).toBeVisible()
      await expect(guest.getByRole('img', { name: 'sunny, con đã chọn, đáp án đúng' })).not.toHaveCSS('background-color', appearances[0][0])
    } finally {
      await guest.close()
    }
  })
}

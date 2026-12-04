import { expect, test } from '@playwright/test'
import { inviteLink, nameChild, nameTeacher, showAnswers, openTeacherMenu, retryRound } from './room-entry.js'

const right = 'Đúng rồi!'
const wrong = 'Cố lên, mình thử tiếp nhé!'
const chosen = 'Con đã chọn!'
const ended = 'See you next time!'

function watchRoom(page) {
  const frames = []
  page.on('websocket', socket => {
    if (socket.url().includes('/ws/rooms/')) socket.on('framereceived', ({ payload }) => frames.push(JSON.parse(payload)))
  })
  return frames
}

test('Colors confirms choices without grading them until the teacher reveals', async ({ browser, baseURL }, testInfo) => {
  test.setTimeout(120_000)
  const teacherContext = await browser.newContext({ viewport: { width: 1366, height: 900 } })
  const firstContext = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })
  const secondContext = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })
  try {
    const teacher = await teacherContext.newPage()
    const child = await firstContext.newPage()
    const friend = await secondContext.newPage()
    for (const page of [child, friend]) await page.addInitScript(() => {
      window.starFlights = 0
      new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (node.nodeType === 1 && (node.matches('.reward-pop') || node.querySelector('.reward-pop'))) window.starFlights++
        }
      }).observe(document, { subtree: true, childList: true })
    })
    await child.addInitScript(() => {
      window.spokenWords = []
      Object.defineProperty(window, 'speechSynthesis', {
        value: {
          getVoices: () => [{ lang: 'en-US', localService: true }],
          cancel() {},
          speak(utterance) { window.spokenWords.push(utterance.text) },
        },
      })
      window.SpeechSynthesisUtterance = class {
        constructor(text) { this.text = text }
      }
    })
    const childFrames = watchRoom(child)
    const friendFrames = watchRoom(friend)

    await teacher.goto(baseURL + '/lessons')
    await teacher.getByRole('button', { name: 'Bài học mới', exact: true }).click()
    await teacher.getByRole('textbox', { name: 'Tên bài', exact: true }).fill('Colors')
    await teacher.getByText('Nhập nhanh từ vựng', { exact: true }).click()
    await teacher.getByRole('textbox', { name: 'Mỗi dòng một từ hoặc cụm từ tiếng Anh' })
      .fill('red\n\nblue\nyellow\n RED')
    await teacher.getByRole('button', { name: 'Thêm các thẻ' }).click()
    await expect(teacher.getByText('Đã thêm 3 thẻ.')).toBeVisible()
    await expect(teacher.getByText('Từ trùng đã bỏ qua gồm RED.')).toBeVisible()
    await expect(teacher.getByText('Thiếu hình', { exact: true })).toHaveCount(3)
    await expect(teacher.getByRole('status').filter({ hasText: 'Chưa lưu' })).toBeVisible()
    await teacher.getByRole('button', { name: 'Lưu bài', exact: true }).click()
    await expect(teacher.getByRole('status').filter({ hasText: 'Đã lưu' })).toBeVisible()
    const lessonPath = new URL(teacher.url()).pathname
    await teacher.getByRole('link', { name: 'Về thư viện', exact: true }).click()

    const colors = teacher.getByRole('listitem').filter({ has: teacher.locator(`a[href="${lessonPath}"]`) })
    await colors.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
    await colors.getByRole('textbox', { name: 'Tên giáo viên' }).fill('Mai Phương')
    await expect(colors.getByRole('combobox', { name: 'Kiểu chơi' })).toHaveValue('LISTEN_PICTURE')
    await expect(colors.getByRole('combobox', { name: 'Phương án mỗi vòng' })).toHaveValue('2')
    await colors.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    await expect(teacher.getByRole('heading', { name: 'Soạn bài', exact: true })).toBeVisible()
    const validation = teacher.getByRole('alertdialog', { name: 'Cô kiểm tra lại' })
    await expect(validation.getByRole('listitem')).toHaveCount(3)
    await validation.getByRole('button', { name: 'Đã hiểu' }).click()
    await expect(teacher.locator('.card-picture-field').first()).toBeFocused()
    await expect(teacher.getByRole('textbox', { name: 'Tên bài', exact: true })).toHaveValue('Colors')

    for (const [index, emoji] of [[0, '🟥'], [2, '🟨']]) {
      const card = teacher.locator('.lesson-card').nth(index)
      await card.getByRole('button', { name: 'Chọn hình có sẵn', exact: true }).click()
      await card.getByRole('button', { name: 'Chọn hình ' + emoji, exact: true }).click()
    }
    await teacher.getByRole('button', { name: 'Lưu và tạo phòng', exact: true }).click()
    await expect(validation).toContainText('Thẻ 2 (blue)')
    await validation.getByRole('button', { name: 'Đã hiểu' }).click()
    await expect(teacher.getByRole('dialog', { name: 'Đặt tên giáo viên' })).toHaveCount(0)
    const blue = teacher.locator('.lesson-card').nth(1)
    await expect(blue.locator('.card-picture-field')).toBeFocused()
    await blue.locator('input[type=file]').setInputFiles({
      name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from([1, 2, 3, 4]),
    })
    await expect(blue.getByRole('alert')).toContainText('Thẻ “blue”. Hãy chọn một ảnh JPG, PNG hoặc WebP hợp lệ.')
    await expect(blue.getByRole('textbox', { name: 'Từ hoặc cụm từ tiếng Anh' })).toHaveValue('blue')
    await expect(teacher.getByRole('textbox', { name: 'Tên bài', exact: true })).toHaveValue('Colors')
    await blue.getByRole('button', { name: 'Chọn hình có sẵn', exact: true }).click()
    await blue.getByRole('button', { name: 'Chọn hình 🟦', exact: true }).click()
    await teacher.screenshot({ path: testInfo.outputPath('colors-editor.png') })
    await teacher.getByRole('button', { name: 'Lưu và tạo phòng', exact: true }).click()
    await nameTeacher(teacher, 'Mai Phương')
    await expect(teacher.getByRole('heading', { name: 'Phòng chờ' })).toBeVisible()
    await expect(teacher.getByRole('heading', { name: 'Colors', exact: true })).toBeVisible()
    await expect(teacher.getByText('Mai Phương', { exact: true })).toBeVisible()
    const invite = await inviteLink(teacher)
    const api = invite.replace('/join/', '/api/rooms/')
    await expect(teacher.getByRole('button', { name: 'Bắt đầu' })).toHaveCount(0)
    await Promise.all([child.goto(invite), friend.goto(invite)])
    await expect(child.getByText('Mai Phương', { exact: true })).toBeVisible()
    await expect(child.getByRole('button', { name: 'Chọn Thỏ' })).toBeDisabled()
    for (const button of await child.locator('.avatar-grid button').all()) {
      const bounds = await button.boundingBox()
      expect(bounds.width).toBeGreaterThanOrEqual(64)
      expect(bounds.height).toBeGreaterThanOrEqual(64)
      expect(bounds.y + bounds.height).toBeLessThan(640)
    }
    await child.screenshot({ path: testInfo.outputPath('colors-lobby-360.png'), animations: 'disabled' })
    await nameChild(child, 'Tú Anh')
    await nameChild(friend, 'Gia Bảo')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await friend.getByRole('button', { name: 'Chọn Gà con' }).tap()
    await expect(teacher.locator('.roster-count')).toHaveText('2/6 bé')
    await expect(teacher.getByText('Tú Anh', { exact: true })).toBeVisible()
    await expect(teacher.getByText('Gia Bảo', { exact: true })).toBeVisible()
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    await expect(teacher.getByRole('heading', { name: 'red', exact: true })).toBeVisible()
    await expect(child.locator('.option-grid button.animal-button')).toHaveCount(2)
    const snapshot = await (await child.request.get(api)).json()
    const options = snapshot.round.options
    const answerIndex = options.findIndex(option => snapshot.round.pictures[option].value === '🟥')
    expect(answerIndex).toBeGreaterThanOrEqual(0)
    const rightTile = 'Hình ' + (answerIndex + 1)
    const wrongTile = 'Hình ' + (2 - answerIndex)
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    for (const tile of await child.locator('.option-grid button.animal-button').all()) {
      const box = await tile.boundingBox()
      expect(box.width).toBeGreaterThanOrEqual(48)
      expect(box.height).toBeGreaterThanOrEqual(48)
    }

    let release
    const held = new Promise(resolve => { release = resolve })
    let submittedRequests = 0
    child.on('request', request => { if (request.url().endsWith('/choices')) submittedRequests++ })
    await child.route('**/choices', async route => {
      await held
      await route.continue()
    }, { times: 1 })
    try {
      const tile = child.getByRole('button', { name: rightTile, exact: true })
      await expect(tile).toBeEnabled()
      const before = await tile.boundingBox()
      const scroll = await child.evaluate(() => scrollY)
      await child.touchscreen.tap(before.x + before.width / 2, before.y + before.height / 2)
      await expect(child.locator('.choice-status')).toHaveText('Đang gửi…')
      await expect(child.locator('.tile-sending')).toHaveCount(1)
      await expect(child.locator('.tile-right, .tile-wrong')).toHaveCount(0)
      const tapped = await child.locator('.tile-sending').boundingBox()
      expect(tapped).toEqual(before)
      expect(await child.evaluate(() => scrollY)).toBe(scroll)
      await child.touchscreen.tap(tapped.x + tapped.width / 2, tapped.y + tapped.height / 2)
      expect(submittedRequests).toBe(1)
      await expect(teacher.locator('.round-control-status strong')).toHaveText('0/2 bé đã chọn')
    } finally {
      release()
    }
    await expect(child.locator('.choice-status')).toHaveText(chosen)
    await expect(child.locator('.tile-chosen')).toHaveCount(1)
    await expect(child.getByRole('img', { name: 'Thỏ đã chọn' })).toBeVisible()
    await expect(child.getByRole('img', { name: 'Gà con đang chờ' })).toBeVisible()
    await expect(child.locator('.waiting-rabbit')).toHaveCount(0)
    await expect(child.locator('.answer-revealed')).toHaveCount(0)
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/2 bé đã chọn')
    await expect(teacher.getByText('Còn 1 bé chưa chọn · Chờ thêm hoặc nhắc', { exact: true })).toBeVisible()
    await expect(teacher.getByRole('button', { name: 'Hiện đáp án', exact: true })).toBeEnabled()
    await expect(teacher.getByRole('button', { name: 'Câu tiếp theo' })).toHaveCount(0)
    const pictureWords = { '🟥': 'red', '🟦': 'blue', '🟨': 'yellow' }
    const wrongWord = pictureWords[snapshot.round.pictures[options[1 - answerIndex]].value]
    const firstRow = teacher.getByRole('listitem').filter({ hasText: 'Tú Anh' })
    const secondRow = teacher.getByRole('listitem').filter({ hasText: 'Gia Bảo' })
    await expect(firstRow.locator('.player-word')).toHaveText('red')
    await expect(child.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    await expect(friend.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    await child.screenshot({ path: testInfo.outputPath('colors-waiting-360.png') })

    for (const [page, frames, selection, name, other] of [
      [child, childFrames, options[answerIndex], 'Tú Anh', 'Gia Bảo'],
      [friend, friendFrames, undefined, 'Gia Bảo', 'Tú Anh'],
    ]) {
      await expect.poll(() => frames.some(frame => frame.room.state === 'ROUND_OPEN' && frame.selection === selection)).toBe(true)
      const rest = await (await page.request.get(api)).json()
      expect(rest.room.state).toBe('ROUND_OPEN')
      expect(rest.name).toBe(name)
      for (const view of [...frames, rest]) {
        for (const field of ['answer', 'answerWord', 'players', 'prompt', 'lessonName']) expect(view).not.toHaveProperty(field)
        if (view.room.state === 'LOBBY' && view.role === 'child') {
          for (const member of view.classroom.members) {
            expect(Object.keys(member).sort()).toEqual(['avatar', 'id', 'name'])
            expect([name, other]).toContain(member.name)
          }
        } else {
          expect(view).not.toHaveProperty('classroom')
          expect(JSON.stringify(view)).not.toContain(other)
        }
        expect(view.round ?? {}).not.toHaveProperty('listenWords')
        expect(view).not.toHaveProperty('correct')
        if (view.selection) expect(view.selection).toBe(selection)
      }
    }
    await child.reload()
    await expect(child.locator('.choice-status')).toHaveText(chosen)
    await expect(child.locator('.avatar-tag')).toHaveText('Tú Anh')
    await secondContext.setOffline(true)
    await expect(friend.getByText('Chưa kết nối được với phòng · Đang thử lại…')).toBeVisible()
    await expect(child.getByRole('heading', { name: 'Đáp án là red!' })).toHaveCount(0)
    await secondContext.setOffline(false)
    await expect(friend.getByText('Chưa kết nối được với phòng · Đang thử lại…')).toHaveCount(0)

    await openTeacherMenu(teacher)
    await teacher.getByRole('button', { name: 'Đóng phòng', exact: true }).click()
    const dialog = teacher.getByRole('dialog', { name: 'Đóng phòng chơi?' })
    await expect(dialog.getByText(/Link mời sẽ hết hiệu lực/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Ở lại', exact: true }).click()
    await expect(dialog).not.toBeVisible()
    await expect(child.locator('.choice-status')).toHaveText(chosen)

    await friend.getByRole('button', { name: wrongTile, exact: true }).tap()
    await expect(friend.locator('.choice-status')).toHaveText(chosen)
    await expect(teacher.locator('.round-control-status strong')).toHaveText('2/2 bé đã chọn')
    await expect(child.getByRole('heading', { name: 'Đáp án là red!' })).toHaveCount(0)
    await expect(friend.locator('.answer-revealed')).toHaveCount(0)
    await secondContext.setOffline(true)
    await expect(friend.getByText('Chưa kết nối được với phòng · Đang thử lại…')).toBeVisible()
    await showAnswers(teacher, 2)
    await expect(child.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    await expect.poll(() => child.evaluate(() => window.starFlights)).toBe(0)
    await secondContext.setOffline(false)
    for (const page of [child, friend]) {
      await expect(page.getByRole('heading', { name: 'Đáp án là red!' })).toBeVisible()
      await expect(page.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    }
    await expect(friend.getByText('Chưa kết nối được với phòng · Đang thử lại…')).toHaveCount(0)
    expect(await friend.evaluate(() => window.starFlights)).toBe(0)
    await expect(child.locator('.choice-status')).toHaveText(right)
    await expect(friend.locator('.choice-status')).toHaveText(wrong)
    await expect(secondRow.locator('.player-word')).toHaveText(wrongWord)
    await expect(friend.locator('.tile-wrong')).toHaveAttribute('aria-label', wrongTile + ', con đã chọn')
    await expect(friend.locator('.answer-revealed')).toHaveAttribute('aria-label', rightTile + ', đáp án đúng')
    const revealed = await (await friend.request.get(api)).json()
    expect(revealed).toMatchObject({ correct: false, answer: options[answerIndex], selection: options[1 - answerIndex] })
    await friend.screenshot({ path: testInfo.outputPath('colors-result-360.png') })

    await retryRound(teacher)
    await expect(child.locator('.choice-status')).toHaveText(/Nhìn câu hỏi nhé!|Chuẩn bị chọn…|Chạm để chọn!/)
    await expect(teacher.locator('.round-control-status strong')).toHaveText('0/2 bé đã chọn')
    await child.route('**/choices', route => route.abort('failed'), { times: 1 })
    await child.getByRole('button', { name: 'Hình 1', exact: true }).tap()
    await expect(child.getByRole('alert')).toContainText('Chưa nhận được xác nhận')
    await expect(child.locator('.choice-status')).toHaveText('Chạm để chọn!')
    await expect(child.getByRole('button', { name: 'Hình 1', exact: true })).toBeEnabled()
    await Promise.all([
      child.getByRole('button', { name: rightTile, exact: true }).tap(),
      friend.getByRole('button', { name: wrongTile, exact: true }).tap(),
    ])
    await expect(child.locator('.choice-status')).toHaveText(chosen)
    await showAnswers(teacher, 2)
    await expect(child.getByRole('heading', { name: 'Đáp án là red!' })).toBeVisible()
    await expect(child.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    expect(await child.evaluate(() => window.starFlights)).toBe(0)
    await child.reload()
    await expect(child.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    expect(await child.evaluate(() => window.starFlights)).toBe(0)
    for (const word of ['blue', 'yellow']) {
      await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
      await expect(teacher.getByRole('heading', { name: word, exact: true })).toBeVisible()
      const { round } = await (await child.request.get(api)).json()
      const index = round.options.findIndex(option => (pictureWords[round.pictures[option].value] === word) === (word === 'yellow'))
      const tile = { name: 'Hình ' + (index + 1), exact: true }
      await child.getByRole('button', tile).tap()
      await friend.getByRole('button', tile).tap()
      await showAnswers(teacher, 2)
      await expect(friend.getByRole('heading', { name: 'Đáp án là ' + word + '!' })).toBeVisible()
    }
    await teacher.getByRole('button', { name: 'Hoàn thành bài' }).click()
    await expect(child.getByRole('heading', { name: 'Cả lớp đã học xong!' })).toBeVisible()
    await expect(friend.locator('.reward-game strong')).toHaveText('4')
    await expect(child.locator('.garden-celebration .garden-rainbow')).toBeVisible()
    await expect(friend.locator('.finish-mascot use')).toHaveAttribute('href', '/art/animals.svg#a6')
    await expect(friend.locator('.finish-mascot')).toHaveCSS('animation-name', 'mascot-celebration')
    await expect(child.locator('.reward-summary > div').filter({ hasText: 'Câu đúng' }).locator('dd')).toHaveText('2/3')
    await expect(friend.locator('.reward-summary > div').filter({ hasText: 'Câu đúng' }).locator('dd')).toHaveText('1/3')
    const missed = child.getByRole('region', { name: 'Các câu con làm sai' })
    await expect(missed.getByRole('heading', { name: 'Câu 2' })).toBeVisible()
    await expect(missed.locator('li')).toHaveCount(1)
    await expect(missed.locator('.missed-answers dd').last()).toHaveText('blue')
    await expect(friend.getByRole('region', { name: 'Các câu con làm sai' }).locator('li')).toHaveCount(2)
    const childResult = await (await child.request.get(api)).json()
    expect(childResult.result).toMatchObject({ correctCount: 2, missedQuestions: [{ number: 2, answer: 'blue' }] })
    expect(childResult).not.toHaveProperty('report')
    expect(childResult).not.toHaveProperty('players')
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    await child.screenshot({ path: testInfo.outputPath('colors-finished-360.png'), animations: 'disabled' })
    await openTeacherMenu(teacher)
    await teacher.getByRole('button', { name: 'Đóng phòng', exact: true }).click()
    await dialog.getByRole('button', { name: 'Đóng phòng', exact: true }).click()
    for (const page of [child, friend]) await expect(page.getByRole('heading', { name: ended })).toBeVisible()
    const guest = await browser.newPage()
    try {
      await guest.goto(invite)
      await expect(guest.getByRole('heading', { name: ended })).toBeVisible()
      await expect(guest.getByRole('button', { name: 'Chọn Thỏ' })).toHaveCount(0)
    } finally {
      await guest.close()
    }

    await teacher.getByRole('link', { name: 'Về thư viện bài học' }).click()
    await expect(colors.getByRole('link', { name: 'Mở bài Colors' })).toBeVisible()
    await colors.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
    await expect(colors.getByRole('textbox', { name: 'Tên giáo viên' })).toHaveValue('Mai Phương')
    await colors.getByRole('combobox', { name: 'Phương án mỗi vòng' }).selectOption('3')
    await colors.getByRole('checkbox', { name: 'Giới thiệu từ trước khi chơi' }).uncheck()
    await colors.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    const nextInvite = await inviteLink(teacher)
    expect(nextInvite).not.toBe(invite)
    await child.goto(nextInvite)
    await nameChild(child, 'Tú Anh')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    await expect(child.locator('.option-grid button.animal-button')).toHaveCount(3)
    await expect(child.locator('.option-grid .speaker-button')).toHaveCount(0)
    await expect(child.getByRole('button', { name: 'Nghe câu đọc' })).toBeEnabled()
    const nextApi = nextInvite.replace('/join/', '/api/rooms/')
    const { round } = await (await child.request.get(nextApi)).json()
    const expectedWords = round.options.map(option => pictureWords[round.pictures[option].value])
    await expect(child.locator('.option-grid button.animal-button').first()).toBeEnabled()
    await child.locator('.option-grid button.animal-button').first().tap()
    await expect(child.locator('.option-grid .tile-chosen .tile-badge.chosen')).toBeVisible()
    await expect(child.locator('.choice-status')).toHaveText(chosen)
    await expect(child.locator('.tile-right, .tile-wrong')).toHaveCount(0)
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/1 bé đã chọn')
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    for (const index of expectedWords.keys()) {
      await child.getByRole('button', { name: 'Nghe Hình ' + (index + 1), exact: true }).tap()
      await expect.poll(() => child.evaluate(() => window.spokenWords)).toEqual(expectedWords.slice(0, index + 1))
    }
  } finally {
    await Promise.all([teacherContext.close(), firstContext.close(), secondContext.close()])
  }
})

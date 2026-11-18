import { expect, test } from '@playwright/test'
import { nameChild, nameTeacher } from './room-entry.js'

const right = 'Đúng rồi!'
const wrong = 'Gần đúng rồi! Mình nghe lại nhé.'
const waiting = 'Con đã chọn! Chờ các bạn nhé.'
const ended = 'Buổi chơi đã kết thúc. Hẹn gặp lại nhé!'

function watchRoom(page) {
  const frames = []
  page.on('websocket', socket => {
    if (socket.url().includes('/ws/rooms/')) socket.on('framereceived', ({ payload }) => frames.push(JSON.parse(payload)))
  })
  return frames
}

test('Colors hides results until the last player chooses and reveals for the whole room', async ({ browser, baseURL }, testInfo) => {
  test.setTimeout(120_000)
  const teacherContext = await browser.newContext({ viewport: { width: 1366, height: 900 } })
  const firstContext = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })
  const secondContext = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })
  try {
    const teacher = await teacherContext.newPage()
    const child = await firstContext.newPage()
    const friend = await secondContext.newPage()
    const childFrames = watchRoom(child)
    const friendFrames = watchRoom(friend)

    await teacher.goto(baseURL + '/lessons')
    await teacher.getByRole('button', { name: 'Mở thư viện', exact: true }).click()
    await teacher.getByRole('button', { name: 'Bài học mới', exact: true }).click()
    await teacher.getByRole('textbox', { name: 'Tên bài', exact: true }).fill('Colors')
    await teacher.getByText('Nhập nhanh từ vựng', { exact: true }).click()
    await teacher.getByRole('textbox', { name: 'Mỗi dòng một từ hoặc cụm từ tiếng Anh' })
      .fill('red\n\nblue\nyellow\n RED')
    await teacher.getByRole('button', { name: 'Thêm các thẻ' }).click()
    await expect(teacher.getByText('Đã thêm 3 thẻ.')).toBeVisible()
    await expect(teacher.getByText('Từ trùng đã bỏ qua gồm RED.')).toBeVisible()
    await expect(teacher.getByText('Thiếu hình', { exact: true })).toHaveCount(3)
    await expect(teacher.getByText('Chưa lưu', { exact: true })).toBeVisible()
    await teacher.getByRole('button', { name: 'Lưu bài', exact: true }).click()
    await expect(teacher.getByText('Đã lưu', { exact: true })).toBeVisible()
    await teacher.getByRole('link', { name: 'Về thư viện', exact: true }).click()

    const colors = teacher.getByRole('listitem').filter({ has: teacher.getByRole('link', { name: 'Mở bài Colors', exact: true }) })
    await colors.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
    await colors.getByRole('textbox', { name: 'Tên giáo viên' }).fill('Mai Phương')
    await expect(colors.getByRole('combobox', { name: 'Kiểu chơi' })).toHaveValue('LISTEN_PICTURE')
    await expect(colors.getByRole('combobox', { name: 'Phương án mỗi vòng' })).toHaveValue('2')
    await colors.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    await expect(teacher.getByRole('heading', { name: 'Soạn bài', exact: true })).toBeVisible()
    await expect(teacher.getByText('Chọn hoặc tải lên một hình cho thẻ này.')).toHaveCount(3)
    await expect(teacher.locator('.card-picture-field').first()).toBeFocused()
    await expect(teacher.getByRole('textbox', { name: 'Tên bài', exact: true })).toHaveValue('Colors')

    for (const [index, emoji] of ['🟥', '🟦', '🟨'].entries()) {
      const card = teacher.locator('.lesson-card').nth(index)
      await card.getByRole('button', { name: 'Chọn hình có sẵn', exact: true }).click()
      await card.getByRole('button', { name: 'Chọn hình ' + emoji, exact: true }).click()
    }
    await teacher.screenshot({ path: testInfo.outputPath('colors-editor.png') })
    await teacher.getByRole('button', { name: 'Lưu và tạo phòng', exact: true }).click()
    await nameTeacher(teacher, 'Mai Phương')
    await expect(teacher.getByRole('heading', { name: 'Phòng chờ' })).toBeVisible()
    await expect(teacher.getByText('Colors', { exact: true })).toBeVisible()
    await expect(teacher.getByText('Mai Phương', { exact: true })).toBeVisible()
    const invite = await teacher.getByRole('textbox', { name: 'Link mời' }).inputValue()
    const api = invite.replace('/join/', '/api/rooms/')
    await expect(teacher.getByRole('button', { name: 'Bắt đầu' })).toBeDisabled()
    await Promise.all([child.goto(invite), friend.goto(invite)])
    await expect(child.getByText('Mai Phương', { exact: true })).toBeVisible()
    await expect(child.getByRole('button', { name: 'Chọn Thỏ' })).toBeEnabled()
    await nameChild(child, 'Tú Anh')
    await nameChild(friend, 'Gia Bảo')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await friend.getByRole('button', { name: 'Chọn Gà con' }).tap()
    await expect(teacher.getByText('2 bé đã vào phòng', { exact: true })).toBeVisible()
    await expect(teacher.getByText('Tú Anh', { exact: true })).toBeVisible()
    await expect(teacher.getByText('Gia Bảo', { exact: true })).toBeVisible()
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    await expect(teacher.getByRole('heading', { name: 'red', exact: true })).toBeVisible()
    await expect(child.locator('.option-grid button')).toHaveCount(2)
    const snapshot = await (await child.request.get(api)).json()
    const options = snapshot.round.options
    const answerIndex = options.findIndex(option => snapshot.round.pictures[option].value === '🟥')
    expect(answerIndex).toBeGreaterThanOrEqual(0)
    const rightTile = 'Hình ' + (answerIndex + 1)
    const wrongTile = 'Hình ' + (2 - answerIndex)
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    for (const tile of await child.locator('.option-grid button').all()) {
      const box = await tile.boundingBox()
      expect(box.width).toBeGreaterThanOrEqual(48)
      expect(box.height).toBeGreaterThanOrEqual(48)
    }

    let release
    const held = new Promise(resolve => { release = resolve })
    await child.route('**/choices', async route => {
      await held
      await route.continue()
    }, { times: 1 })
    try {
      await child.getByRole('button', { name: rightTile, exact: true }).tap()
      await expect(child.locator('.choice-status')).toHaveText('Đang gửi…')
      await expect(child.locator('.tile-sending')).toHaveCount(1)
      await expect(teacher.getByText('Đã chọn 0/2', { exact: true })).toBeVisible()
    } finally {
      release()
    }
    await expect(child.locator('.choice-status')).toHaveText(waiting)
    await expect(child.locator('.tile-chosen')).toHaveCount(1)
    await expect(child.getByRole('img', { name: 'Thỏ đã chọn' })).toBeVisible()
    await expect(child.getByRole('img', { name: 'Gà con đang chờ' })).toBeVisible()
    await expect(child.locator('.waiting-rabbit')).toBeVisible()
    await expect(child.locator('.tile-right, .tile-wrong')).toHaveCount(0)
    await expect(teacher.getByText('Đã chọn 1/2', { exact: true })).toBeVisible()
    await expect(teacher.getByText('1 bé chưa chọn', { exact: true })).toBeVisible()
    await expect(teacher.getByText('Đáp án sẽ tự mở khi cả lớp chọn xong', { exact: true })).toBeVisible()
    await expect(teacher.getByRole('button', { name: 'Câu tiếp theo' })).toHaveCount(0)
    const pictureWords = { '🟥': 'red', '🟦': 'blue', '🟨': 'yellow' }
    const wrongWord = pictureWords[snapshot.round.pictures[options[1 - answerIndex]].value]
    const firstRow = teacher.getByRole('listitem').filter({ hasText: 'Tú Anh' })
    const secondRow = teacher.getByRole('listitem').filter({ hasText: 'Gia Bảo' })
    await expect(firstRow.locator('.player-word')).toHaveText('red')
    await expect(child.getByRole('img', { name: '0 trên 3 sao' })).toBeVisible()
    await expect(friend.getByRole('img', { name: '0 trên 3 sao' })).toBeVisible()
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
        for (const field of ['answer', 'answerWord', 'correct', 'players', 'prompt', 'lessonName']) expect(view).not.toHaveProperty(field)
        expect(JSON.stringify(view)).not.toContain(other)
        expect(view.round ?? {}).not.toHaveProperty('listenWords')
        if (view.selection) expect(view.selection).toBe(selection)
      }
    }
    await child.reload()
    await expect(child.locator('.choice-status')).toHaveText(waiting)
    await expect(child.locator('.avatar-tag')).toHaveText('Tú Anh')
    await secondContext.setOffline(true)
    await expect(friend.getByText('Đang chờ kết nối…')).toBeVisible()
    await expect(child.getByRole('heading', { name: 'Đáp án là red!' })).toHaveCount(0)
    await secondContext.setOffline(false)
    await expect(friend.getByText('Đang chờ kết nối…')).toHaveCount(0)

    await teacher.getByRole('button', { name: 'Đóng phòng', exact: true }).click()
    const dialog = teacher.getByRole('dialog', { name: 'Đóng phòng chơi?' })
    await expect(dialog.getByText(/Link mời sẽ hết hiệu lực/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Ở lại', exact: true }).click()
    await expect(dialog).not.toBeVisible()
    await expect(child.locator('.choice-status')).toHaveText(waiting)

    await friend.getByRole('button', { name: wrongTile, exact: true }).tap()
    for (const page of [child, friend]) {
      await expect(page.getByRole('heading', { name: 'Đáp án là red!' })).toBeVisible()
      await expect(page.getByRole('img', { name: '1 trên 3 sao' })).toBeVisible()
    }
    await expect(child.locator('.choice-status')).toHaveText(right)
    await expect(friend.locator('.choice-status')).toHaveText(wrong)
    await expect(secondRow.locator('.player-word')).toHaveText(wrongWord)
    await expect(friend.locator('.tile-wrong')).toHaveAttribute('aria-label', wrongTile + ', con đã chọn')
    await expect(friend.locator('.answer-revealed')).toHaveAttribute('aria-label', rightTile + ', đáp án đúng')
    await expect.poll(() => friendFrames.some(frame => frame.room.state === 'ROUND_REVEALED' && frame.correct === false &&
      frame.answer === options[answerIndex] && frame.selection === options[1 - answerIndex])).toBe(true)
    await friend.screenshot({ path: testInfo.outputPath('colors-result-360.png') })

    await teacher.getByRole('button', { name: 'Cho cả lớp thử lại' }).click()
    await expect(child.locator('.choice-status')).toBeEmpty()
    await expect(teacher.getByText('Đã chọn 0/2')).toBeVisible()
    await child.route('**/choices', route => route.abort('failed'), { times: 1 })
    await child.getByRole('button', { name: 'Hình 1', exact: true }).tap()
    await expect(child.getByRole('alert')).toContainText('Chưa nhận được xác nhận')
    await expect(child.locator('.choice-status')).toBeEmpty()
    await expect(child.getByRole('button', { name: 'Hình 1', exact: true })).toBeEnabled()
    await child.getByRole('button', { name: rightTile, exact: true }).tap()
    await expect(child.locator('.choice-status')).toHaveText(waiting)
    await friend.getByRole('button', { name: wrongTile, exact: true }).tap()
    await expect(child.getByRole('heading', { name: 'Đáp án là red!' })).toBeVisible()
    await expect(child.getByRole('img', { name: '1 trên 3 sao' })).toBeVisible()
    for (const word of ['blue', 'yellow']) {
      await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
      await expect(teacher.getByRole('heading', { name: word, exact: true })).toBeVisible()
      const { round } = await (await child.request.get(api)).json()
      const index = round.options.findIndex(option => (pictureWords[round.pictures[option].value] === word) === (word === 'yellow'))
      const tile = { name: 'Hình ' + (index + 1), exact: true }
      await child.getByRole('button', tile).tap()
      await friend.getByRole('button', tile).tap()
      await expect(friend.getByRole('heading', { name: 'Đáp án là ' + word + '!' })).toBeVisible()
    }
    await teacher.getByRole('button', { name: 'Hoàn thành bài' }).click()
    await expect(child.getByRole('heading', { name: 'Vườn sao đã sáng thêm rồi!' })).toBeVisible()
    await expect(friend.getByRole('img', { name: '2 trên 3 sao' })).toBeVisible()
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
    await colors.getByRole('checkbox', { name: 'Tự chèn vòng ôn' }).uncheck()
    await colors.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    const nextInvite = await teacher.getByRole('textbox', { name: 'Link mời' }).inputValue()
    expect(nextInvite).not.toBe(invite)
    await child.goto(nextInvite)
    await nameChild(child, 'Tú Anh')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    await expect(child.locator('.option-grid button')).toHaveCount(3)
  } finally {
    await Promise.all([teacherContext.close(), firstContext.close(), secondContext.close()])
  }
})

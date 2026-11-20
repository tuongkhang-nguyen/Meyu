import { expect, test } from '@playwright/test'
import { inviteLink, nameChild } from './room-entry.js'

test('two pupils take turns finding and placing pictures on the same board', async ({ browser, baseURL }) => {
  const sessions = await Promise.all([
    browser.newContext({ viewport: { width: 800, height: 700 } }),
    browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true }),
    browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true }),
  ])
  try {
    const [teacher, an, bao] = await Promise.all(sessions.map(context => context.newPage()))
    const button = (page, name) => page.getByRole('button', { name, exact: true })
    const heading = (page, name) => page.getByRole('heading', { name, exact: true })
    const board = page => page.getByRole('group', { name: 'Vườn đèn chung' })
    const lessonName = 'Tiếp sức · Màu sắc'
    await teacher.goto(baseURL + '/lessons')
    await button(teacher, 'Mở thư viện').click()
    await expect(button(teacher, 'Bài học mới')).toBeVisible()
    const saved = await teacher.request.post(baseURL + '/api/lessons', {
      headers: { Origin: baseURL },
      data: { name: lessonName, cards: [
        { word: 'blue', picture: { kind: 'EMOJI', value: '🟦' } },
        { word: 'yellow', picture: { kind: 'EMOJI', value: '🟨' } },
        { word: 'red', picture: { kind: 'EMOJI', value: '🟥' } },
        { word: 'green', picture: { kind: 'EMOJI', value: '🟩' } },
      ] },
    })
    expect(saved.ok()).toBeTruthy()
    await teacher.reload()
    const lesson = teacher.getByRole('listitem').filter({
      has: teacher.getByRole('link', { name: 'Mở bài ' + lessonName, exact: true }),
    })
    await button(lesson, 'Tạo phòng').click()
    await lesson.getByRole('textbox', { name: 'Tên giáo viên' }).fill('Mai')
    await lesson.getByRole('combobox', { name: 'Kiểu chơi' }).selectOption('RELAY')
    await lesson.getByRole('checkbox', { name: 'Giới thiệu từ trước khi chơi' }).uncheck()
    await button(lesson, 'Mở phòng').click()
    const invite = await inviteLink(teacher)
    const api = invite.replace('/join/', '/api/rooms/')
    await Promise.all([an.goto(invite), bao.goto(invite)])
    await nameChild(an, 'An')
    await button(an, 'Chọn Thỏ').tap()
    await expect(teacher.getByText('Cần thêm một bé để bắt đầu tiếp sức.')).toBeVisible()
    await expect(button(teacher, 'Bắt đầu')).toHaveCount(0)
    await nameChild(bao, 'Bảo')
    await button(bao, 'Chọn Gà con').tap()
    await button(teacher, 'Bắt đầu').click()

    await expect(teacher.locator('.teacher-prompt .prompt')).toHaveText('An, Find “red”.')
    await expect(heading(an, 'Con tìm hình nhé!')).toBeVisible()
    await expect(heading(bao, 'Đến lượt bạn tìm hình')).toBeVisible()
    await expect(button(bao, 'Hình 1')).toBeDisabled()
    expect(await an.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    const first = (await (await an.request.get(api)).json()).round
    const findTile = (page, round, word) => button(page, 'Hình ' +
      (1 + round.options.findIndex(choice => round.choiceWords[choice] === word)))

    await findTile(an, first, 'green').tap()
    await expect(an.getByText('Thử một hình khác nhé!')).toBeVisible()
    await expect(bao.getByText('Thử một hình khác nhé!')).toHaveCount(0)
    await expect(button(teacher, 'Trao lượt')).toHaveCount(0)
    await findTile(an, first, 'red').tap()
    for (const pupil of [an, bao]) await expect(pupil.getByRole('img', { name: 'red trong giỏ' })).toBeVisible()
    await bao.reload()
    await expect(bao.getByRole('img', { name: 'red trong giỏ' })).toBeVisible()
    await expect(button(bao, 'Đặt cạnh blue')).toHaveCount(0)

    await button(teacher, 'Trao lượt').click()
    await expect(teacher.locator('.teacher-prompt .prompt')).toHaveText('Bảo, Put “red” next to “blue”.')
    await expect(button(an, 'Đặt cạnh blue')).toHaveCount(0)
    await button(bao, 'Đặt cạnh yellow').tap()
    await expect(bao.getByText('Thử chỗ bên kia nhé!')).toBeVisible()
    await expect(board(an).getByRole('img', { name: 'red', exact: true })).toHaveCount(0)
    await button(bao, 'Đặt cạnh blue').tap()
    for (const page of [teacher, an, bao]) {
      const blueSlot = board(page).locator('.relay-slot').filter({ has: page.getByRole('img', { name: 'blue', exact: true }) })
      await expect(blueSlot.getByRole('img', { name: 'red', exact: true })).toBeVisible()
    }

    await button(teacher, 'Lượt tiếp theo').click()
    await expect(teacher.locator('.teacher-prompt .prompt')).toHaveText('Bảo, Find “green”.')
    await expect(heading(bao, 'Con tìm hình nhé!')).toBeVisible()
    const second = (await (await bao.request.get(api)).json()).round
    await findTile(bao, second, 'green').tap()
    await button(teacher, 'Trao lượt').click()
    await expect(heading(an, 'Con đặt hình nhé!')).toBeVisible()
    await button(an, 'Đặt cạnh yellow').tap()
    await button(teacher, 'Hoàn thành bài').click()
    const report = teacher.getByRole('region', { name: 'Tổng kết của lớp' })
    await expect(report.getByRole('button', { name: 'Xem màn hình An' })).toBeVisible()
    await expect(report.getByRole('button', { name: 'Xem màn hình Bảo' })).toBeVisible()
    for (const pupil of [an, bao]) {
      await expect(heading(pupil, 'Vườn đèn của chúng mình!')).toBeVisible()
      await expect(board(pupil).getByRole('img', { name: 'red', exact: true })).toBeVisible()
      await expect(board(pupil).getByRole('img', { name: 'green', exact: true })).toBeVisible()
      await button(pupil, 'Về phòng chờ').tap()
      await expect(button(pupil, 'Xem lại kết quả')).toBeVisible()
    }
  } finally {
    await Promise.all(sessions.map(context => context.close()))
  }
})

import { expect, test } from '@playwright/test'
import { inviteLink, nameChild, nameTeacher, showAnswers, openTeacherMenu } from './room-entry.js'

test('two children share an avatar and play another lesson in the same room', async ({ browser, baseURL }) => {
  test.setTimeout(75_000)
  const sessions = await Promise.all([
    browser.newContext(),
    browser.newContext({ viewport: { width: 360, height: 720 } }),
    browser.newContext({ viewport: { width: 360, height: 720 }, reducedMotion: 'reduce' }),
    browser.newContext(),
  ])
  try {
    const [teacher, child, friend, guest] = await Promise.all(sessions.map(session => session.newPage()))
    await teacher.goto(baseURL)
    await teacher.getByRole('button', { name: 'Bài chơi thử' }).click()
    await nameTeacher(teacher)
    const invite = await inviteLink(teacher)
    const roomApi = invite.replace('/join/', '/api/rooms/')
    const lessonName = 'Thời tiết · Luyện nói'
    const saved = await teacher.request.post(baseURL + '/api/lessons', {
      headers: { Origin: baseURL },
      data: { name: lessonName, cards: [{ word: 'sunny', meaning: 'Có nắng', picture: { kind: 'EMOJI', value: '☀️' } }] },
    })
    expect(saved.ok()).toBeTruthy()

    await child.goto(invite)
    await nameChild(child, 'Học viên')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await expect(child.getByText('Con vào phòng rồi. Mình đợi các bạn nhé!', { exact: true })).toBeVisible()
    await expect(teacher.locator('.roster-count')).toHaveText('1/6 bé')
    await friend.goto(invite)
    await nameChild(friend, 'Học viên')
    await friend.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await expect(teacher.locator('.roster-count')).toHaveText('2/6 bé')
    const original = await (await teacher.request.get(roomApi)).json()
    expect(original.players.map(player => player.avatar)).toEqual(['rabbit', 'rabbit'])
    expect(original.players[0].id).not.toBe(original.players[1].id)
    const lobby = page => page.getByRole('list', { name: 'Các bạn trong phòng' })
    const self = page => lobby(page).locator('[data-self="true"]')
    for (const page of [child, friend]) {
      await expect(lobby(page).getByRole('listitem')).toHaveCount(2)
      await expect(self(page).getByText('Con', { exact: true })).toBeVisible()
      for (const avatar of await lobby(page).locator('use').all()) {
        await expect(avatar).toHaveAttribute('href', '/art/animals.svg#a1')
      }
    }
    const childLobbyView = await (await child.request.get(roomApi)).json()
    expect(childLobbyView.classroom).toEqual({
      selfId: original.players[0].id,
      members: original.players.map(({ id, avatar, name }) => ({ id, avatar, name })),
    })
    expect(await (await guest.request.get(roomApi)).json()).not.toHaveProperty('classroom')
    const changedByChild = await friend.request.post(roomApi + '/game', {
      headers: { Origin: baseURL },
      data: { gameId: original.room.gameId, mode: 'FARM', choiceCount: 3, introduceWords: false, autoReview: false },
    })
    expect(changedByChild.status()).toBe(403)
    expect(await changedByChild.json()).toEqual({ code: 'TEACHER_ONLY' })

    for (const [index, name] of ['An', 'Bảo'].entries()) {
      const label = index === 0 ? 'Học viên · Bé 1' : 'Học viên'
      await teacher.getByRole('button', { name: 'Tùy chọn của ' + label, exact: true }).click()
      await teacher.getByRole('button', { name: 'Sửa tên ' + label, exact: true }).click()
      const edit = teacher.getByRole('dialog', { name: 'Đổi tên hiển thị' })
      await edit.getByRole('textbox', { name: 'Tên hiển thị' }).fill(name)
      await edit.getByRole('button', { name: 'Lưu tên' }).click()
    }
    await expect(self(child)).toContainText('An')
    await expect(self(friend)).toContainText('Bảo')
    await expect(lobby(child).getByRole('listitem').last()).toContainText('Bảo')
    await friend.reload()
    await expect(lobby(friend).getByRole('listitem').first()).toContainText('An')

    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await Promise.all([
      child.getByRole('button', { name: 'Vịt', exact: true }).click(),
      friend.getByRole('button', { name: 'Bò', exact: true }).click(),
    ])
    const readiness = (await (await child.request.get(roomApi)).json()).readiness
    expect(readiness.map(player => player.id)).toEqual(original.players.map(player => player.id))
    await showAnswers(teacher, 2)
    await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
    await openTeacherMenu(teacher, 'Thêm')
    await teacher.getByRole('button', { name: 'Bỏ qua câu' }).click()
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await teacher.getByRole('dialog', { name: 'Hiện đáp án ngay?' }).getByRole('button', { name: 'Hiện đáp án' }).click()
    await teacher.getByRole('button', { name: 'Hoàn thành bài' }).click()
    for (const page of [child, friend]) {
      await expect(page.getByRole('heading', { name: 'Cả lớp đã học xong!' })).toBeVisible()
      await expect(page.getByText('Con ở lại phòng nhé, cô có thể mở trò tiếp theo.')).toBeVisible()
    }
    await expect(child.locator('.finish-scene')).toHaveCSS('animation-name', 'finish-scene')
    await expect(child.locator('.finish-sparks .star').first()).toHaveCSS('animation-name', 'finish-spark')
    await expect(child.locator('.finish-mascot use')).toHaveAttribute('href', '/art/animals.svg#a1')
    await expect(child.locator('.finish-mascot')).toHaveCSS('animation-name', 'mascot-celebration')
    await expect(friend.locator('.finish-mascot')).toHaveCSS('animation-name', 'none')
    await expect(friend.locator('.finish-scene')).toHaveCSS('animation-name', 'none')
    await expect(friend.locator('.finish-score').first()).toHaveCSS('animation-name', 'none')
    await friend.getByRole('button', { name: 'Về phòng chờ' }).click()
    await expect(friend.getByRole('heading', { name: 'Phòng học của cô Mai', exact: true })).toBeVisible()
    await expect(lobby(friend).getByRole('listitem').first()).toContainText('An')
    await expect(friend).toHaveURL(invite)
    await friend.getByRole('button', { name: 'Xem lại kết quả' }).click()
    await expect(friend.locator('.personal-total')).toHaveText('0/3')
    await expect(friend.getByRole('region', { name: 'Các câu con làm sai' }).locator('li')).toHaveCount(1)
    await friend.getByRole('button', { name: 'Về phòng chờ' }).click()
    await child.reload()
    await expect(child.locator('.finish-scene')).toHaveCSS('animation-name', 'none')
    await expect(child.locator('.finish-mascot')).toHaveCSS('animation-name', 'none')
    const waiting = await (await friend.request.get(roomApi)).json()
    expect(waiting.room).toMatchObject({ gameId: original.room.gameId, state: 'FINISHED' })
    await guest.goto(invite)
    await expect(guest.getByText('Chờ cô mở trò tiếp theo nhé!')).toBeVisible()

    await teacher.getByRole('button', { name: 'Chọn trò tiếp theo' }).click()
    const picker = teacher.getByRole('dialog', { name: 'Chọn bài và kiểu chơi' })
    const contents = picker.getByRole('combobox', { name: 'Nội dung chơi' })
    await expect(contents.getByRole('option', { name: lessonName })).toBeAttached()
    await contents.selectOption({ label: lessonName })
    const apply = picker.getByRole('button', { name: 'Dùng trò này' })
    await apply.click()
    await expect(picker.getByRole('alert')).toContainText('Số thẻ phải ít nhất bằng số phương án')
    await expect(child.getByRole('heading', { name: 'Cả lớp đã học xong!' })).toBeVisible()
    await picker.getByRole('combobox', { name: 'Kiểu chơi' }).selectOption('SAY_IT')
    await apply.click()
    await expect(teacher.getByRole('heading', { name: lessonName })).toBeVisible()
    await expect(teacher.locator('.roster-count')).toHaveText('2/6 bé')
    expect(await inviteLink(teacher)).toBe(invite)
    await expect(child).toHaveURL(invite)
    await expect(friend).toHaveURL(invite)
    await nameChild(guest, 'Linh')
    await expect(guest.getByRole('button', { name: 'Chọn Thỏ', exact: true })).toBeEnabled()
    await expect(self(child)).toContainText('An')
    await expect(self(friend)).toContainText('Bảo')

    await teacher.getByText('Tổng kết các trò trước', { exact: true }).click()
    await teacher.getByRole('combobox', { name: 'Bài đã chơi' }).selectOption(original.room.gameId)
    const pastReport = teacher.getByRole('region', { name: 'Tổng kết của lớp' })
    await expect(pastReport.getByRole('row', { name: /An/ })).toContainText('1/3 từ')
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(teacher.getByRole('heading', { name: 'sunny', exact: true })).toBeVisible()
    for (const page of [child, friend]) {
      await expect(page.getByRole('img', { name: '0 trên 1 sao' })).toBeVisible()
      await page.getByRole('button', { name: 'Con nói xong rồi!' }).click()
    }
    const roster = teacher.getByRole('list', { name: 'Các bé trong phòng' })
    await roster.getByRole('listitem').filter({ has: teacher.getByRole('button', { name: 'Xem màn hình An', exact: true }) })
      .getByRole('button', { name: 'Đã nói được' }).click()
    await roster.getByRole('listitem').filter({ has: teacher.getByRole('button', { name: 'Xem màn hình Bảo', exact: true }) })
      .getByRole('button', { name: 'Thử thêm' }).click()
    await teacher.getByRole('button', { name: 'Xong vòng này' }).click()
    await expect(child.locator('.choice-status')).toHaveText('Đúng rồi!')
    await expect(friend.locator('.choice-status')).toHaveText('Cố lên, mình thử tiếp nhé!')
    await teacher.getByRole('button', { name: 'Hoàn thành bài' }).click()
    await expect(child.getByRole('heading', { name: 'Cả lớp đã học xong!' })).toBeVisible()
    await expect(child.locator('.garden-rainbow')).toHaveCSS('animation-name', 'garden-glow')
  } finally {
    await Promise.all(sessions.map(session => session.close()))
  }
})

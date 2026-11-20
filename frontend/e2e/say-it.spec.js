import { expect, test } from '@playwright/test'
import { inviteLink, nameChild, nameTeacher } from './room-entry.js'

test('children report speaking and the teacher finalizes their marks', async ({ page: teacher, browser, baseURL }) => {
  await teacher.goto(baseURL + '/lessons')
  await teacher.getByRole('button', { name: 'Mở thư viện', exact: true }).click()
  await expect(teacher.getByRole('button', { name: 'Bài học mới' })).toBeVisible()
  const saved = await teacher.request.post(baseURL + '/api/lessons', {
    headers: { Origin: baseURL },
    data: { name: 'Speaking practice', cards: [{ word: 'duck', meaning: 'Vịt', picture: { kind: 'EMOJI', value: '🦆' } }] },
  })
  expect(saved.status()).toBe(201)
  await teacher.goto(baseURL + '/lessons/' + (await saved.json()).id)
  await teacher.getByRole('radio', { name: 'Nói theo' }).check()
  await teacher.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
  await nameTeacher(teacher)
  const invite = await inviteLink(teacher)
  const api = invite.replace('/join/', '/api/rooms/')
  const first = await browser.newPage({ viewport: { width: 360, height: 640 }, hasTouch: true })
  const second = await browser.newPage()
  try {
    await Promise.all([first.goto(invite), second.goto(invite)])
    await nameChild(first, 'An')
    await first.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await nameChild(second, 'Bảo')
    await second.getByRole('button', { name: 'Chọn Bò' }).click()
  await expect(teacher.locator('.roster-count')).toHaveText('2/6 bé')
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    await expect(first.locator('.round-clue')).toContainText('duck')
    await expect(first.locator('.round-clue')).toContainText('🦆')
    await expect(first.getByRole('button', { name: 'Nghe mẫu' })).toBeEnabled()
    await expect(first.locator('.option-grid')).toHaveCount(0)
    await first.getByRole('button', { name: 'Con nói xong rồi!' }).tap()
    await second.getByRole('button', { name: 'Con nói xong rồi!' }).click()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('2/2 bé đã báo nói xong')
    const an = teacher.getByRole('listitem').filter({ has: teacher.getByRole('button', { name: 'Xem màn hình An', exact: true }) })
    const bao = teacher.getByRole('listitem').filter({ has: teacher.getByRole('button', { name: 'Xem màn hình Bảo', exact: true }) })
    await an.getByRole('button', { name: 'Đã nói được' }).click()
    await bao.getByRole('button', { name: 'Thử thêm' }).click()
    await expect(an.getByRole('button', { name: 'Đã nói được' })).toHaveAttribute('aria-pressed', 'true')
    await expect(bao.getByRole('button', { name: 'Thử thêm' })).toHaveAttribute('aria-pressed', 'true')
    const pending = await (await first.request.get(api)).json()
    expect(pending.room.state).toBe('ROUND_OPEN')
    expect(pending.round.options).toEqual([])
    for (const field of ['correct', 'speakingMark', 'players', 'answer', 'report']) expect(pending).not.toHaveProperty(field)

    await teacher.getByRole('button', { name: 'Xong vòng này' }).click()
    await expect(first.getByRole('heading', { name: 'Mình luyện nói xong rồi!' })).toBeVisible()
    await expect(first.locator('.choice-status')).toContainText('Đúng rồi!')
    await expect(second.locator('.choice-status')).toHaveText('Cố lên, mình thử tiếp nhé!')
    await teacher.getByRole('button', { name: 'Hoàn thành bài', exact: true }).click()
    const report = teacher.getByRole('region', { name: 'Tổng kết của lớp' })
    await expect(report.getByRole('row', { name: /An/ })).toContainText('1/1 từ')
    await expect(report.getByRole('row', { name: /Bảo/ })).toContainText('0/1 từ')
    await expect(report.getByRole('row', { name: /Bảo/ })).toContainText('duck')
    expect(await (await first.request.get(api)).json()).not.toHaveProperty('report')
  } finally {
    await Promise.all([first.close(), second.close()])
  }
})

test('the teacher can invite one speaker, switch pupils and clear the invitation', async ({ page: teacher, browser, baseURL }) => {
  const headers = { Origin: baseURL }
  const an = await browser.newPage({ viewport: { width: 360, height: 720 } })
  const binh = await browser.newPage({ viewport: { width: 360, height: 720 } })
  const turn = page => page.getByText('Đến lượt con nói!', { exact: true })
  const listen = (page, name) => page.getByText('Mình nghe bạn ' + name + ' nhé', { exact: true })
  try {
    expect((await teacher.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
    const saved = await teacher.request.post('/api/lessons', { headers, data: {
      name: 'Lượt nói về màu sắc',
      cards: [
        { word: 'red', picture: { kind: 'EMOJI', value: '🟥' } },
        { word: 'blue', picture: { kind: 'EMOJI', value: '🟦' } },
      ],
    } })
    expect(saved.ok()).toBe(true)
    const lesson = await saved.json()
    const opened = await teacher.request.post('/api/lessons/' + lesson.id + '/rooms', { headers, data: {
      teacherName: 'Mai', mode: 'SAY_IT', choiceCount: 0, introduceWords: false, autoReview: false,
    } })
    expect(opened.ok()).toBe(true)
    const { room } = await opened.json()
    const api = '/api/rooms/' + room.code
    const invite = baseURL + '/join/' + room.code
    await Promise.all([teacher.goto('/teacher/' + room.code), an.goto(invite), binh.goto(invite)])
    await nameChild(an, 'An')
    await an.getByRole('button', { name: 'Chọn Thỏ' }).click()
    await nameChild(binh, 'Bình')
    await binh.getByRole('button', { name: 'Chọn Thỏ' }).click()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await teacher.getByRole('button', { name: 'Mời bé nói An', exact: true }).click()
    await expect(turn(an)).toBeVisible()
    await expect(listen(binh, 'An')).toBeVisible()
    const before = await (await teacher.request.get(api)).json()
    const anId = before.players.find(player => player.name === 'An').id
    const binhId = before.players.find(player => player.name === 'Bình').id
    const command = { gameId: room.gameId, roundId: before.round.roundId, attemptId: before.round.attemptId }
    const forbidden = await an.request.post(api + '/commands', { headers,
      data: { ...command, command: 'INVITE_SPEAKER', playerId: binhId } })
    expect(forbidden.status()).toBe(403)
    await Promise.all([an.reload(), binh.reload(), teacher.reload()])
    await expect(turn(an)).toBeVisible()
    await expect(listen(binh, 'An')).toBeVisible()
    await expect(teacher.getByRole('button', { name: 'Xong lượt', exact: true })).toHaveCount(1)
    await an.getByRole('button', { name: 'Con nói xong rồi!' }).click()
    const anRow = teacher.getByRole('listitem').filter({ has: teacher.getByRole('button', { name: 'Xem màn hình An' }) })
    await anRow.getByRole('button', { name: 'Đã nói được', exact: true }).click()
    await teacher.getByRole('button', { name: 'Đổi bạn sang Bình', exact: true }).click()
    await expect(turn(binh)).toBeVisible()
    await expect(listen(an, 'Bình')).toBeVisible()
    const lateEnd = await teacher.request.post(api + '/commands', { headers,
      data: { ...command, command: 'FINISH_SPEAKER', playerId: anId } })
    expect((await lateEnd.json()).invitedSpeakerId).toBe(binhId)
    await teacher.getByRole('button', { name: 'Xong lượt', exact: true }).click()
    await expect(turn(binh)).toHaveCount(0)
    await expect(listen(an, 'Bình')).toHaveCount(0)
    const after = await (await teacher.request.get(api)).json()
    expect(after.room.state).toBe('ROUND_OPEN')
    expect(after.round.attemptId).toBe(before.round.attemptId)
    expect(after.players.find(player => player.id === anId).speakingMark).toBe(true)

    await teacher.getByRole('button', { name: 'Mời bé nói An', exact: true }).click()
    await expect(turn(an)).toBeVisible()
    await teacher.getByRole('button', { name: 'Xong vòng này', exact: true }).click()
    await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
    await expect(teacher.getByRole('button', { name: 'Mời bé nói An', exact: true })).toBeVisible()
    await expect(turn(an)).toHaveCount(0)
    await expect(listen(binh, 'An')).toHaveCount(0)

    await teacher.getByRole('button', { name: 'Mời bé nói Bình', exact: true }).click()
    await expect(listen(an, 'Bình')).toBeVisible()
    await teacher.getByRole('button', { name: 'Tùy chọn của Bình', exact: true }).click()
    await teacher.getByRole('button', { name: 'Mời bạn ra · Bình', exact: true }).click()
    await teacher.getByRole('dialog', { name: 'Mời bạn ra khỏi phòng?' }).getByRole('button', { name: 'Mời bạn ra', exact: true }).click()
    await expect(listen(an, 'Bình')).toHaveCount(0)
    await expect(binh.getByText(/Cô đã mời con ra khỏi phòng/)).toBeVisible()
  } finally {
    await Promise.all([an.close(), binh.close()])
  }
})

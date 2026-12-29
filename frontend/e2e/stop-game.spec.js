import { expect, test } from '@playwright/test'
import { endGame, nameChild } from './room-entry.js'
import { generationPost } from './storage-generation.js'

test('ending an active game shows the summary and returns the same pupil to the lobby', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage()
  const post = generationPost(teacher.request, baseURL)
  const scenarios = ['ready', 'manual', 'timer', 'buzzed', 'revealed', 'letters']
  try {
    expect((await post('/api/teacher-session', {})).ok()).toBe(true)
    const lesson = await (await post('/api/lessons', { name: 'Stop game test', cards: [
      { word: 'apple', picture: { kind: 'EMOJI', value: '🍎' } },
      { word: 'pear', picture: { kind: 'EMOJI', value: '🍐' } },
    ] })).json()
    for (const scenario of scenarios) {
      const mode = scenario === 'letters' ? 'MISSING_LETTERS' : 'GUESS_PICTURE'
      const created = await post('/api/lessons/' + lesson.id + '/rooms', { mode, choiceCount: 2, teacherName: 'Mai',
        mystery: { auto: scenario !== 'manual', gridSize: 3, durationSeconds: 20 } })
      expect(created.status()).toBe(201)
      const { room } = await created.json()
      const api = '/api/rooms/' + room.code
      const snapshot = async () => (await (await teacher.request.get(api)).json())
      const invite = baseURL + '/join/' + room.code
      await teacher.goto('/teacher/' + room.code)
      if (scenario === 'timer') await child.routeWebSocket('**/ws/rooms/' + room.code, socket => socket.close())
      await child.goto(invite)
      await nameChild(child, 'An')
      await child.getByRole('button', { name: 'Chọn Thỏ' }).click()
      const begin = teacher.getByRole('button', { name: 'Bắt đầu', exact: true })
      await begin.click()
      if (scenario === 'ready') await expect(child.locator('.mystery-feedback')).toHaveText('Get ready!')
      else if (scenario !== 'letters') await teacher.getByRole('button', { name: 'Bắt đầu câu hỏi', exact: true }).click()
      if (scenario === 'manual') await teacher.getByRole('button', { name: 'Mở ô 1', exact: true }).click()
      if (scenario === 'timer') {
        await expect(child.getByText('MeYu đang cập nhật phòng của con.')).toBeVisible()
        await expect(child.getByRole('timer')).toBeVisible()
      }
      if (scenario === 'buzzed') {
        await child.getByRole('button', { name: 'I KNOW!' }).click()
        await expect(child.getByText("It's your turn!")).toBeVisible()
      }
      if (scenario === 'revealed') {
        await teacher.getByRole('button', { name: 'Công bố đáp án' }).click()
        await expect(child.locator('.mystery-feedback')).toHaveText('Cùng xem đáp án nhé!')
      }
      if (scenario === 'letters') await expect(child.getByRole('region', { name: 'Điền chữ còn thiếu' })).toBeVisible()
      const before = await snapshot()
      let newSockets = 0
      const countSockets = () => newSockets++
      child.on('websocket', countSockets)
      if (scenario === 'manual') {
        await teacher.getByRole('button', { name: 'Kết thúc trò', exact: true }).click()
        await teacher.getByRole('dialog', { name: 'Kết thúc trò chơi?' }).getByRole('button', { name: 'Tiếp tục chơi' }).click()
        expect((await snapshot()).room).toMatchObject({ gameId: room.gameId, state: before.room.state })
      }
      await endGame(teacher)
      await expect.poll(async () => (await snapshot()).room.state).toBe('FINISHED')
      await teacher.getByRole('button', { name: 'Về phòng chờ', exact: true }).click()
      await expect(begin).toBeVisible()
      const childLobby = child.getByRole('heading', { name: 'Phòng học của cô Mai' })
      await expect(childLobby).toBeVisible()
      await expect(child.locator('.finish-live, .reward-pop[data-kind=complete]')).toHaveCount(0)
      if (scenario !== 'timer') expect(newSockets).toBe(0)
      child.off('websocket', countSockets)
      expect(child.url()).toBe(invite)
      const stopped = await snapshot()
      expect(stopped.room).toMatchObject({ code: room.code, state: 'LOBBY', mode, stars: 0 })
      expect(stopped.players.map(player => [player.id, player.avatar, player.name]))
        .toEqual(before.players.map(player => [player.id, player.avatar, player.name]))
      await child.reload()
      await expect(childLobby).toBeVisible()
      await begin.click()
      await expect.poll(async () => (await snapshot()).room.state).toBe('ROUND_OPEN')
      const restarted = await snapshot()
      expect(restarted.room.gameId).not.toBe(before.room.gameId)
      expect(restarted.round.attemptId).not.toBe(before.round.attemptId)
      expect((await post(api + '/commands', { command: 'STOP', gameId: before.room.gameId })).status()).toBe(409)
    }
  } finally { await child.close() }
})

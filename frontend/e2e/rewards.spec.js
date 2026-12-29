import { expect, test } from '@playwright/test'
import { createFarmRoom, inviteLink, nameChild } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

const answerStars = (page, count) => expect(page.locator('.reward-strip').getByText(count + ' sao trò chơi', { exact: true })).toBeVisible()
const sessionStars = (page, count) => expect(page.locator('.reward-strip').getByText(count + ' sao buổi học', { exact: true })).toBeVisible()

test('room rewards stay private until grading and survive duplicate frames and rejoin', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 360, height: 740 }, reducedMotion: 'reduce' })
  const friend = await browser.newPage()
  const replacement = await browser.newPage()
  try {
    await child.addInitScript(() => {
      window.rewardAppearances = []
      new MutationObserver(records => {
        for (const change of records) for (const node of change.addedNodes) {
          if (node instanceof HTMLElement && node.matches('.classroom-star-award')) window.rewardAppearances.push(node.closest('.classroom-sidekick')?.dataset.reaction)
        }
      }).observe(document, { childList: true, subtree: true })
    })
    await child.routeWebSocket('**/ws/rooms/**', client => {
      client.connectToServer().onMessage(frame => { client.send(frame); client.send(frame) })
    })
    await teacher.setViewportSize({ width: 800, height: 800 })
    await teacher.goto(baseURL)
    await createFarmRoom(teacher)
    const invite = await inviteLink(teacher)
    await Promise.all([child.goto(invite), friend.goto(invite)])
    await nameChild(child, 'An')
    await nameChild(friend, 'Bảo')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await friend.getByRole('button', { name: 'Chọn Gà con', exact: true }).click()
    const api = invite.replace('/join/', '/api/rooms/')
    const post = (page, path, data) => page.request.post(api + path, { headers: apiHeaders(baseURL), data })
    const lobby = await (await teacher.request.get(api)).json()
    const pupil = lobby.players[0].id
    const manual = '/players/' + pupil + '/reward'
    const requestId = crypto.randomUUID()
    expect((await post(friend, manual, { requestId })).status()).toBe(403)
    const gift = teacher.waitForRequest(request => request.method() === 'POST' && request.url().endsWith(manual))
    await teacher.getByRole('button', { name: 'Thưởng sao cho An', exact: true }).click()
    await sessionStars(child, 1)
    await expect(child.locator('.classroom-dialogue')).toContainText('Cô tặng con một ngôi sao!')
    await expect(teacher.getByText('Đã thưởng sao cho An', { exact: true })).toBeVisible()
    await expect(child.locator('.classroom-sidekick')).not.toHaveAttribute('data-celebrating', 'true')
    await expect(child.locator('.reward-flight')).toHaveCount(0)
    await sessionStars(friend, 0)
    await expect(friend.locator('.classroom-star-award')).toHaveCount(0)
    expect(await child.evaluate(() => window.rewardAppearances)).toEqual(['teacher'])
    await expect(teacher.getByRole('button', { name: 'Hoàn tác thưởng sao' })).toHaveCount(0)
    expect((await post(teacher, manual, (await gift).postDataJSON())).ok()).toBeTruthy()
    await sessionStars(child, 1)
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(child.locator('.gameplay-progress')).toHaveText('Câu 1/3')
    const turn = await (await child.request.get(api)).json()
    const correct = { 'Touch the duck!': 'Vịt', 'Touch the cow!': 'Bò', 'Touch the pig!': 'Heo' }[turn.spokenPrompt]
    await child.getByRole('button', { name: correct, exact: true }).click()
    await friend.getByRole('button', { name: correct === 'Bò' ? 'Vịt' : 'Bò', exact: true }).click()
    const hidden = await (await child.request.get(api)).json()
    expect(hidden).not.toHaveProperty('answer')
    expect(hidden.rewards).toMatchObject({ score: 0, gameStars: 0, combo: 0, sessionStars: 1 })
    expect(hidden).not.toHaveProperty('players')
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await answerStars(child, 2)
    await answerStars(friend, 0)
    await sessionStars(child, 3)
    const revealed = await (await child.request.get(api)).json()
    expect(revealed.rewards).toMatchObject({ gameStars: 2, score: 10, combo: 1 })
    expect((await post(teacher, '/commands', { command: 'REVEAL',
      roundId: revealed.round.roundId, attemptId: revealed.round.attemptId })).ok()).toBeTruthy()
    await sessionStars(child, 3)
    await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
    await sessionStars(child, 3)
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    expect(await teacher.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800)
    const nextRound = (await (await teacher.request.get(api)).json()).round
    expect((await post(teacher, '/commands', { command: 'SKIP_ROUND', roundId: nextRound.roundId, attemptId: nextRound.attemptId })).ok()).toBeTruthy()
    await expect(child.locator('.classroom-star-award')).toHaveCount(0)
    await answerStars(child, 2)
    await child.reload()
    await sessionStars(child, 3)
    await expect(child.locator('.classroom-star-award')).toHaveCount(0)
    const ticket = await (await post(teacher, '/players/' + pupil + '/rejoin-code', {})).json()
    await replacement.goto(invite)
    await replacement.getByText('Con có mã vào lại', { exact: true }).click()
    await replacement.getByRole('textbox', { name: 'Mã vào lại' }).fill(ticket.code)
    await replacement.getByRole('button', { name: 'Vào lại chỗ của con' }).click()
    await answerStars(replacement, 2)
    await replacement.reload()
    await answerStars(replacement, 2)
    await sessionStars(replacement, 3)
    await expect(replacement.locator('.classroom-star-award')).toHaveCount(0)
  } finally {
    await Promise.all([child.close(), friend.close(), replacement.close()])
  }
})

test('game preview can simulate a combo and a manual star entirely locally', async ({ page }) => {
  const writes = []
  page.on('request', request => { if (request.method() === 'POST') writes.push(request.url()) })
  await page.goto('/lessons?view=games&game=PICTURE_WORD')
  const button = name => page.getByRole('button', { name, exact: true })
  await button('Màn hình cô').click()
  await button('Thưởng sao').click()
  await sessionStars(page, 1)
  for (const [index, answer] of ['apple', 'bag', 'car'].entries()) {
    await button('Màn hình bé').click()
    await button(answer).click()
    await button('Màn hình cô').click()
    await button('Công bố đáp án').click()
    await answerStars(page, [2, 4, 7][index])
    await button(index === 2 ? 'Hoàn thành chơi thử' : 'Lượt tiếp theo').click()
  }
  await expect(page.locator('.reward-summary')).toContainText('Điểm học tập30')
  await expect(page.locator('.reward-summary')).toContainText('Combo cao nhất3')
  expect(writes).toEqual([])
})

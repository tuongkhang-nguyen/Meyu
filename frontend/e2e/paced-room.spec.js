import { expect, test } from '@playwright/test'
import { inviteLink, nameChild, createFarmRoom, openTeacherMenu } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

test('choices enter together and a slower pupil can choose until the teacher reveals', async ({ browser, baseURL }, testInfo) => {
  test.setTimeout(100_000)
  const sessions = await Promise.all([
    browser.newContext(),
    browser.newContext({ isMobile: true, hasTouch: true, viewport: { width: 360, height: 640 } }),
    browser.newContext({ hasTouch: true, viewport: { width: 360, height: 640 }, reducedMotion: 'reduce' }),
  ])
  try {
    const [teacher, child, friend] = await Promise.all(sessions.map(context => context.newPage()))
    await teacher.goto(baseURL)
    await createFarmRoom(teacher)
    const invite = await inviteLink(teacher)
    const api = invite.replace('/join/', '/api/rooms/')
    await Promise.all([child.goto(invite), friend.goto(invite)])
    await Promise.all([nameChild(child, 'An'), nameChild(friend, 'Bảo')])
    await Promise.all([
      child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).tap(),
      friend.getByRole('button', { name: 'Chọn Gà con', exact: true }).tap(),
    ])
    await expect(teacher.locator('.roster-count')).toHaveText('2/6 bé')
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()

    const firstChoice = child.getByRole('button', { name: 'Vịt', exact: true })
    const slowerChoice = friend.getByRole('button', { name: 'Bò', exact: true })
    await expect(child.getByText('Nhìn câu hỏi nhé!')).toBeVisible()
    await expect(child.locator('.option-grid')).toHaveCount(0)
    await expect(friend.locator('.option-grid')).toHaveCount(0)
    const cue = child.locator('.round-question .child-prompt strong')
    await expect(cue).toHaveText('Touch the duck!')
    const expandedSize = await cue.evaluate(el => parseFloat(getComputedStyle(el).fontSize))
    await expect(child.getByRole('timer')).toHaveCount(0)
    await expect(teacher.locator('.round-control')).not.toContainText(/\d+ giây/)
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    const first = await (await child.request.get(api)).json()
    const otherTiming = (await (await friend.request.get(api)).json()).room.timing
    expect(otherTiming.choicesOpenAt).toBe(first.room.timing.choicesOpenAt)
    const early = await child.request.post(api + '/choices', {
      headers: apiHeaders(baseURL),
      data: { roundId: first.round.roundId, attemptId: first.round.attemptId, choice: 'duck' },
    })
    expect(early.status()).toBe(409)
    expect(await early.json()).toEqual({ code: 'ROUND_NOT_READY' })
    await expect(child.locator('.avatar-tag use')).toHaveAttribute('href', '/art/animals.svg#a1')
    await expect(friend.locator('.avatar-tag use')).toHaveAttribute('href', '/art/animals.svg#a6')
    await child.screenshot({ path: testInfo.outputPath('question-first-360.png') })
    await expect(child.getByText('Chuẩn bị chọn…')).toBeVisible()
    expect(await firstChoice.isVisible()).toBe(false)
    await expect.poll(() => cue.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeLessThan(expandedSize)

    await expect(child.getByText('Chạm để chọn!')).toBeVisible()
    await expect(child.locator('.question-mascot')).toHaveCount(0)
    const press = await firstChoice.boundingBox()
    await child.touchscreen.tap(press.x + press.width / 2, press.y + press.height / 2)
    await expect(child.locator('.choice-status')).toHaveText('Con đã chọn!')
    await expect(child.locator('.choices-enter .play-option').first()).toHaveCSS('animation-name', 'choice-enter')
    await expect(friend.locator('.choices-enter .play-option').first()).toHaveCSS('animation-name', 'none')
    await child.screenshot({ path: testInfo.outputPath('choices-360.png') })
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/2 bé đã chọn')
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await teacher.getByRole('dialog', { name: 'Hiện đáp án ngay?' }).getByRole('button', { name: 'Chờ thêm' }).click()
    await new Promise(resolve => setTimeout(resolve, 16_000))
    await expect(slowerChoice).toBeEnabled()
    await slowerChoice.tap()
    await expect(friend.locator('.choice-status')).toHaveText('Con đã chọn!')
    await expect(child.locator('.answer-revealed')).toHaveCount(0)
    await expect(friend.locator('.answer-revealed')).toHaveCount(0)
    await expect(teacher.locator('.round-control-status strong')).toHaveText('2/2 bé đã chọn')
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await expect(child.getByRole('heading', { name: 'Đáp án là Vịt!' })).toBeVisible()
    await expect(child.locator('.choice-status')).toHaveText('Đúng rồi!')
    await expect(friend.locator('.choice-status')).toHaveText('Cố lên, mình thử tiếp nhé!')
    await expect(friend.locator('.result-medal')).toHaveCSS('animation-name', 'none')
    await expect(friend.locator('.round-result')).toHaveCSS('animation-name', 'none')
    await expect(child.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    await expect(child.locator('.round-result')).toHaveCSS('animation-name', 'answer-enter')
    await expect(child.getByText('Mình chờ cô nhé!', { exact: true })).toBeVisible()
    await expect(child.getByRole('timer')).toHaveCount(0)
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    await child.screenshot({ path: testInfo.outputPath('answer-360.png') })

    // Wait past the old six-second automatic transition, then check both pupils stay at the answer.
    await new Promise(resolve => setTimeout(resolve, 7_000))
    for (const page of [child, friend]) {
      await expect(page.getByText('Câu 1/3', { exact: true })).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Đáp án là Vịt!' })).toBeVisible()
    }
    await child.reload()
    await expect(child.locator('.choice-status')).toHaveText('Đúng rồi!')
    await expect(child.locator('.result-medal')).toHaveCSS('animation-name', 'none')
    await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
    for (const page of [child, friend]) {
      await expect(page.getByText('Câu 2/3', { exact: true })).toBeVisible({ timeout: 15_000 })
      await expect(page.locator('.question-mascot')).toHaveCount(0)
    }
    await openTeacherMenu(teacher, 'Thêm')
    await teacher.getByRole('button', { name: 'Bỏ qua câu', exact: true }).click()
    for (const page of [child, friend]) {
      await expect(page.getByText('Câu 3/3', { exact: true })).toBeVisible()
      await expect(page.locator('.option-grid')).toHaveCount(0)
      await expect(page.locator('.reward-strip').getByText((page === child ? 2 : 0) + ' sao trò chơi', { exact: true })).toBeVisible()
    }
  } finally {
    await Promise.all(sessions.map(context => context.close()))
  }
})

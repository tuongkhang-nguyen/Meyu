import { expect, test } from '@playwright/test'
import { inviteLink, nameChild, createFarmRoom, showAnswers } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

test('teacher can reveal early, with a neutral result for a child who skipped', async ({ browser, baseURL }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()])
  try {
    const [teacher, child, friend] = await Promise.all(contexts.map(context => context.newPage()))
    await friend.addInitScript(() => {
      const spoken = []
      const synthesis = new EventTarget()
      const voices = [{ lang: 'vi-VN', default: true }]
      window.spoken = spoken
      window.loadEnglishVoice = () => {
        voices.push({ lang: 'en-US', localService: true })
        synthesis.dispatchEvent(new Event('voiceschanged'))
      }
      synthesis.getVoices = () => voices
      synthesis.cancel = () => {}
      synthesis.speak = utterance => {
        spoken.push({ text: utterance.text, lang: utterance.lang })
        queueMicrotask(() => utterance.onend())
      }
      window.SpeechSynthesisUtterance = class {
        constructor(text) { this.text = text }
      }
      Object.defineProperty(window, 'speechSynthesis', { value: synthesis })
    })
    await friend.emulateMedia({ reducedMotion: 'reduce' })
    await teacher.goto(baseURL)
    await createFarmRoom(teacher)
    const invite = await inviteLink(teacher)
    await Promise.all([child.goto(invite), friend.goto(invite)])
    await nameChild(child, 'An')
    await nameChild(friend, 'Bảo')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).click()
    await friend.getByRole('button', { name: 'Chọn Gà con' }).click()
    await expect(teacher.locator('.roster-count')).toHaveText('2/6 bé')
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    const speaker = friend.getByRole('button', { name: 'Nghe câu đọc' })
    await expect(speaker).toBeEnabled()
    const target = await speaker.boundingBox()
    expect(target.width).toBeGreaterThanOrEqual(64)
    expect(target.height).toBeGreaterThanOrEqual(64)
    await expect.poll(() => friend.evaluate(() => window.spoken)).toEqual([])
    const prompt = { text: 'Touch the duck!', lang: 'en-US' }
    const word = { text: 'duck', lang: 'en-US' }
    await speaker.click()
    await expect.poll(() => friend.evaluate(() => window.spoken)).toEqual([prompt])
    await friend.evaluate(() => window.loadEnglishVoice())
    await child.getByRole('button', { name: 'Vịt', exact: true }).click()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/2 bé đã chọn')
    const reveal = teacher.getByRole('button', { name: 'Hiện đáp án', exact: true })
    await reveal.click()
    const dialog = teacher.getByRole('dialog', { name: 'Hiện đáp án ngay?' })
    await expect(dialog.getByText(/Còn 1 bé chưa chọn/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Chờ thêm' }).click()
    await expect(friend.getByRole('button', { name: 'Vịt', exact: true })).toBeEnabled()
    await reveal.click()
    await dialog.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await expect(child.locator('.choice-status')).toHaveText('Đúng rồi!')
    await expect(friend.locator('.choice-status')).toHaveText('Mình xem đáp án nhé!')
    await expect(friend.getByRole('heading', { name: 'Đáp án là Vịt!' })).toBeVisible()
    await expect(friend.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    await expect(friend.locator('.answer-revealed')).toHaveCSS('animation-name', 'none')
    await expect(friend.locator('.tile-badge.right')).toBeVisible()
    expect(await friend.evaluate(() => window.spoken)).toEqual([prompt])
    const repeat = friend.getByRole('button', { name: 'Nghe từ đúng' })
    await repeat.click()
    await expect.poll(() => friend.evaluate(() => window.spoken)).toEqual([prompt, word])
    await expect(friend.getByRole('button', { name: 'Âm thanh', exact: true })).toHaveCount(0)
    await expect.poll(() => friend.evaluate(() => window.spoken)).toEqual([prompt, word])
    await friend.reload()
    await expect(repeat).toBeEnabled()
    await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()

    let release
    const held = new Promise(resolve => { release = resolve })
    await friend.route('**/choices', async route => {
      await held
      await route.continue()
    }, { times: 1 })
    let rejected
    try {
      await friend.getByRole('button', { name: 'Bò', exact: true }).click()
      await expect(friend.locator('.choice-status')).toHaveText('Đang gửi…')
      await reveal.click()
      await expect(dialog.getByText(/Còn 2 bé chưa chọn/)).toBeVisible()
      await dialog.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
      await expect(friend.getByRole('heading', { name: 'Đáp án là Bò!' })).toBeVisible()
      rejected = friend.waitForResponse(response => response.url().endsWith('/choices') && response.status() === 409)
    } finally {
      release()
    }
    expect(await (await rejected).json()).toEqual({ code: 'INVALID_STATE' })
    await friend.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await expect(friend.locator('.choice-status')).toHaveText('Mình xem đáp án nhé!')
    await expect(friend.getByRole('alert')).toHaveCount(0)
    await expect(friend.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
})

test('children enter a name, customize the new lobby and can rejoin after being removed', async ({ browser, baseURL }, testInfo) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()])
  try {
    const [teacher, child, friend] = await Promise.all(contexts.map(context => context.newPage()))
    await teacher.goto(baseURL)
    await createFarmRoom(teacher)
    const invite = await inviteLink(teacher)
    await Promise.all([child.goto(invite), friend.goto(invite)])
    await child.setViewportSize({ width: 360, height: 720 })
    const rabbit = child.getByRole('button', { name: 'Chọn Thỏ', exact: true })
    await expect(rabbit).toBeDisabled()
    await nameChild(child, ' \u00a0 ')
    await expect(rabbit).toBeDisabled()
    await nameChild(child, '  An  ')
    await expect(rabbit).toBeEnabled()
    await nameChild(friend, 'Bảo')
    await rabbit.click()
    await friend.getByRole('button', { name: 'Chọn Gà con', exact: true }).click()
    await expect(child.locator('.lobby-profile')).toContainText('An')
    await expect(child.getByRole('heading', { name: 'Chào mừng An!' })).toBeVisible()
    await expect(child.getByRole('list', { name: 'Các bạn trong phòng' }).getByRole('listitem')).toHaveCount(1)
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    await child.screenshot({ path: testInfo.outputPath('child-lobby-360.png') })
    await child.getByLabel('Đổi nhân vật', { exact: true }).click()
    await expect(child.getByRole('button', { name: 'Chọn Gà con' })).toBeEnabled()
    await child.getByRole('button', { name: 'Chọn Dê', exact: true }).click()
    await expect(child.locator('.avatar-tag use')).toHaveAttribute('href', '/art/animals.svg#a8')
    const classmates = friend.getByRole('list', { name: 'Các bạn trong phòng' })
    await expect(classmates.getByRole('listitem').filter({ hasText: 'An' }).locator('use')).toHaveAttribute('href', '/art/animals.svg#a8')
    await expect(child.locator('.lobby-profile')).toContainText('An')
    await child.getByLabel('Đặt tên của con', { exact: true }).click()
    await child.getByRole('textbox', { name: 'Tên của con' }).fill('Minh')
    await child.getByRole('button', { name: 'Lưu tên', exact: true }).click()
    await teacher.getByRole('button', { name: 'Tùy chọn của Minh' }).click()
    await teacher.getByRole('button', { name: 'Sửa tên Minh', exact: true }).click()
    const edit = teacher.getByRole('dialog', { name: 'Đổi tên hiển thị' })
    await edit.getByRole('textbox', { name: 'Tên hiển thị' }).fill('Minh An')
    await edit.getByRole('button', { name: 'Lưu tên' }).click()
    await expect(child.locator('.lobby-profile')).toContainText('Minh An')
    await expect(classmates.getByText('Minh An', { exact: true })).toBeVisible()
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    await child.getByRole('button', { name: 'Vịt', exact: true }).click()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/2 bé đã chọn')
    await teacher.getByRole('button', { name: 'Tùy chọn của Bảo' }).click()
    await teacher.getByRole('button', { name: 'Mời bạn ra · Bảo', exact: true }).click()
    await teacher.getByRole('dialog', { name: 'Mời bạn ra khỏi phòng?' })
      .getByRole('button', { name: 'Mời bạn ra', exact: true }).click()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/1 bé đã chọn')
    await expect(child.getByRole('heading', { name: 'Đáp án là Vịt!' })).toHaveCount(0)
    await showAnswers(teacher, 1)
    await expect(child.getByRole('heading', { name: 'Đáp án là Vịt!' })).toBeVisible()
    await expect(child.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    await expect(friend.getByText(/Cô đã mời con ra khỏi phòng/)).toBeVisible()
    await expect(friend.getByRole('button', { name: 'Chọn Heo', exact: true })).toBeDisabled()
    await nameChild(friend, 'Bảo')
    await friend.getByRole('button', { name: 'Chọn Heo', exact: true }).click()
    await expect(friend.locator('.avatar-tag')).toHaveText('Bảo')
    await expect(teacher.getByText('Bảo', { exact: true })).toBeVisible()
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
})

test('character categories keep old avatars and sync a new avatar through rejoin and play', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const friend = await browser.newPage()
  const replacement = await browser.newPage()
  try {
    await teacher.goto(baseURL)
    await createFarmRoom(teacher)
    const invite = await inviteLink(teacher)
    const api = invite.replace('/join/', '/api/rooms/')
    const headers = apiHeaders(baseURL)
    await child.goto(invite)
    await nameChild(child, 'An')
    const categories = child.getByRole('group', { name: 'Danh mục nhân vật' })
    await expect(categories.getByRole('button', { name: 'Con vật', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(child.locator('.avatar-grid button')).toHaveCount(8)
    for (const [name, count] of [['Đồ ăn', 6], ['Sinh vật kỳ diệu', 3], ['Thiên nhiên', 5], ['Nhân vật', 6]]) {
      await categories.getByRole('button', { name, exact: true }).click()
      await expect(child.locator('.avatar-grid button')).toHaveCount(count)
    }
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await child.getByRole('button', { name: 'Chọn Robot', exact: true }).click()
    await expect(child.locator('.lobby-profile svg text')).toHaveText('🤖')
    await expect(teacher.locator('.roster svg text').first()).toHaveText('🤖')
    await friend.goto(invite)
    await nameChild(friend, 'Bảo')
    await friend.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    const peer = friend.getByRole('list', { name: 'Các bạn trong phòng' }).getByRole('listitem').filter({ hasText: 'An' })
    await expect(peer.locator('svg text')).toHaveText('🤖')

    const bad = await child.request.post(api + '/avatar', { headers, data: { avatar: 'unknown-avatar' } })
    expect(await bad.json()).toEqual({ code: 'INVALID_AVATAR' })
    await child.getByRole('button', { name: 'Đổi nhân vật' }).click()
    await categories.getByRole('button', { name: 'Nhân vật' }).click()
    await expect(child.getByRole('button', { name: 'Chọn Robot', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await categories.getByRole('button', { name: 'Thiên nhiên' }).click()
    await child.getByRole('button', { name: 'Chọn Mặt trăng', exact: true }).click()
    await expect(child.locator('.avatar-tag svg text')).toHaveText('🌙')
    await expect(peer.locator('svg text')).toHaveText('🌙')

    await teacher.getByRole('button', { name: 'Thưởng sao cho An', exact: true }).click()
    await expect(child.locator('.reward-session strong')).toHaveText('1')
    const { players } = await (await teacher.request.get(api)).json()
    const ticket = await teacher.request.post(api + '/players/' + players.find(player => player.name === 'An').id + '/rejoin-code', { headers, data: {} })
    await replacement.goto(invite)
    await replacement.getByText('Con có mã vào lại', { exact: true }).click()
    await replacement.getByRole('textbox', { name: 'Mã vào lại' }).fill((await ticket.json()).code)
    await replacement.getByRole('button', { name: 'Vào lại chỗ của con' }).click()
    await expect(replacement.locator('.lobby-profile svg text')).toHaveText('🌙')
    await expect(replacement.locator('.reward-session strong')).toHaveText('1')
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(replacement.locator('.avatar-tag svg text')).toHaveText('🌙')
    for (let i = 0; i < 3; i++) {
      const { room, round } = await (await teacher.request.get(api)).json()
      expect((await teacher.request.post(api + '/commands', { headers, data: {
        command: 'SKIP_ROUND', gameId: room.gameId, roundId: round.roundId, attemptId: round.attemptId,
      } })).ok()).toBe(true)
    }
    await expect(replacement.locator('.finish-mascot text')).toHaveText('🌙')
  } finally {
    await Promise.all([child.close(), friend.close(), replacement.close()])
  }
})

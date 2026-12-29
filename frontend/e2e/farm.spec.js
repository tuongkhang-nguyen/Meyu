import { devices, expect, test } from '@playwright/test'
import { BRAND_NAME } from '../src/brand.js'
import { inviteLink, nameChild, createFarmRoom, showAnswers, openTeacherMenu, retryRound } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

function collectSnapshots(page) {
  const frames = []
  const responses = []
  page.on('websocket', socket => {
    if (!socket.url().includes('/ws/rooms/')) return
    socket.on('framereceived', ({ payload }) => frames.push(JSON.parse(payload)))
  })
  page.on('response', async response => {
    if (!response.url().includes('/api/rooms/') || !response.ok()) return
    try {
      responses.push(await response.json())
    } catch {
      // Reloading a document can cancel a response body.
    }
  })
  return { frames, responses }
}

test('one teacher and two children finish the three rounds against the real server', async ({ browser, baseURL }, testInfo) => {
  test.setTimeout(90_000)
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const mobile = await browser.newContext(devices['iPhone 13'])
  const other = await browser.newContext({ viewport: { width: 412, height: 850 }, hasTouch: true })
  try {
    const teacher = await desktop.newPage()
    const child = await mobile.newPage()
    const friend = await other.newPage()
    for (const page of [child, friend]) await page.addInitScript(() => {
      window.effectNotes = []
      window.AudioContext = class {
        state = 'running'
        currentTime = 0
        createGain() {
          return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect: node => node, disconnect() {} }
        }
        createOscillator() {
          return {
            frequency: {}, connect: node => node, disconnect() {}, stop() {},
            start() { window.effectNotes.push(this.frequency.value) },
          }
        }
      }
    })
    await friend.addInitScript(() => {
      window.roundAudio = []
      Object.defineProperty(window, 'speechSynthesis', {
        value: {
          getVoices: () => [{ lang: 'en-US', localService: true }],
          cancel() {},
          speak(utterance) {
            window.roundAudio.push(utterance.text)
          },
        },
      })
      window.SpeechSynthesisUtterance = class {
        constructor(text) { this.text = text }
      }
    })
    const childNetwork = collectSnapshots(child)
    const friendNetwork = collectSnapshots(friend)

    await teacher.goto(baseURL)
    await expect(teacher.getByRole('heading', { name: 'Cô dạy sáng tạo, bé học say mê' })).toBeVisible()
    await expect(teacher.locator('.hero .primary:visible')).toHaveText('Bắt đầu buổi học')
    await expect(teacher.getByRole('list', { name: 'Cách chơi' })).toHaveCount(0)
    await teacher.screenshot({ path: testInfo.outputPath('home-desktop.png') })
    await createFarmRoom(teacher)
    await expect(teacher.getByRole('heading', { name: 'Phòng chờ' })).toBeVisible()
    await expect(teacher.getByRole('heading', { name: 'Farm Animals' })).toBeVisible()
    await expect(teacher.getByRole('list', { name: 'Giai đoạn buổi học' })).toHaveCount(0)
    await expect(teacher.locator('.teacher-connection')).toHaveCount(0)
    const invite = await inviteLink(teacher)
    await expect(teacher.locator('.teacher-room-code')).toContainText(invite.split('/').at(-1))
    await teacher.setViewportSize({ width: 800, height: 720 })
    await teacher.screenshot({ path: testInfo.outputPath('after-lobby-800.png') })
    await desktop.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL })
    const copy = teacher.getByRole('button', { name: 'Sao chép link mời', exact: true })
    await expect(teacher.locator('.teacher-top').getByRole('button', { name: /Sao chép link/ })).toHaveCount(0)
    await expect(teacher.locator('.teacher-lobby-guide').getByRole('button', { name: 'Sao chép link mời' })).toBeVisible()
    await copy.click()
    await expect(teacher.getByText('Đã sao chép link mời', { exact: true })).toBeVisible()
    expect(await teacher.evaluate(() => navigator.clipboard.readText())).toBe(invite)
    const fallback = teacher.getByRole('textbox', { name: 'Link mời' })
    await expect(fallback).toHaveCount(0)
    await teacher.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('clipboard unavailable'))
    })
    await copy.click()
    await expect(fallback).toBeFocused()
    await expect(fallback).toHaveValue(invite)
    expect(await fallback.evaluate(input => input.selectionEnd - input.selectionStart)).toBe(invite.length)
    await expect(teacher.getByRole('button', { name: 'Bắt đầu' })).toHaveCount(0)
    await Promise.all([child.goto(invite), friend.goto(invite)])
    await expect(child.locator('.brand')).toBeVisible()
    await expect(child.getByRole('link', { name: BRAND_NAME })).toHaveCount(0)
    await nameChild(child, 'An')
    await nameChild(friend, 'Bảo')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await expect(friend.getByRole('button', { name: 'Chọn Thỏ' })).toBeEnabled()
    await friend.getByRole('button', { name: 'Chọn Gà con' }).tap()
    await expect(teacher.locator('.roster-count')).toHaveText('2/6 bé')
    await expect(child.getByRole('heading', { name: 'Phòng học của cô Mai' })).toBeVisible()
    await expect(friend.getByRole('heading', { name: 'Phòng học của cô Mai' })).toBeVisible()

    const api = invite.replace('/join/', '/api/rooms/')
    const forbidden = await friend.request.post(api + '/commands', {
      data: { command: 'START', role: 'teacher' }, headers: apiHeaders(baseURL),
    })
    expect(forbidden.status()).toBe(403)
    const crossOrigin = await teacher.request.post(api + '/commands', {
      data: { command: 'START' }, headers: { Origin: 'http://different.example' },
    })
    expect(crossOrigin.status()).toBe(403)

    await teacher.reload()
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    await expect(teacher.getByRole('heading', { name: 'Touch the duck!' })).toBeVisible()
    await expect(teacher.getByText('Câu 1/3', { exact: true })).toBeVisible()
    await expect(teacher.getByRole('button', { name: 'Sao chép link', exact: true })).toBeVisible()
    const question = teacher.locator('.teacher-main')
    const roster = teacher.locator('.roster')
    const reveal = teacher.getByRole('button', { name: 'Hiện đáp án', exact: true })
    const rosterAt800 = await roster.boundingBox()
    const questionAt800 = await question.boundingBox()
    expect(rosterAt800.x).toBe(questionAt800.x)
    expect(rosterAt800.y).toBeGreaterThan(questionAt800.y + questionAt800.height)
    await expect(reveal).toBeInViewport({ ratio: 1 })
    const lastPupil = roster.getByText('Bảo', { exact: true })
    await lastPupil.scrollIntoViewIfNeeded()
    await expect(lastPupil).toBeInViewport({ ratio: 1 })
    await expect(reveal).toBeInViewport({ ratio: 1 })
    await teacher.evaluate(() => scrollTo(0, 0))
    await teacher.screenshot({ path: testInfo.outputPath('after-playing-800.png') })
    await teacher.setViewportSize({ width: 1280, height: 720 })
    expect((await roster.boundingBox()).x).toBeGreaterThan((await question.boundingBox()).x)
    await expect(reveal).toBeInViewport({ ratio: 1 })
    expect(await teacher.evaluate(() => document.documentElement.scrollWidth)).toBe(1280)
    const firstAttempt = (await (await child.request.get(api)).json()).round
    const tiles = child.locator('.option-grid button.animal-button')
    await expect(tiles).toHaveCount(3)
    for (const tile of await tiles.all()) {
      const bounds = await tile.boundingBox()
      expect(bounds.width).toBeGreaterThanOrEqual(48)
      expect(bounds.height).toBeGreaterThanOrEqual(48)
    }
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await child.screenshot({ path: testInfo.outputPath('round-mobile.png') })
    const firstName = teacher.getByText('An', { exact: true })
    const firstRow = roster.locator('li').filter({ has: firstName })
    const secondRow = roster.locator('li').filter({ has: teacher.getByText('Bảo', { exact: true }) })
    const firstMenu = firstRow.locator('button[id^=player-menu-]')
    await firstMenu.focus()
    await child.getByRole('button', { name: 'Vịt', exact: true }).tap()
    await expect(firstRow.locator('.player-selection')).toHaveText('Vịt')
    await expect(firstRow.locator('.player-result')).toHaveText('Đã chọn')
    await expect(secondRow.locator('.player-result')).toHaveText('Chưa chọn')
    await expect(roster.getByRole('listitem').first()).toContainText('Bảo')
    await expect(firstMenu).toBeFocused()
    await expect(child.locator('.choice-status')).toHaveText('Con đã chọn!')
    expect(await child.evaluate(() => window.effectNotes)).toEqual([])
    await expect(child.getByRole('heading', { name: 'Nghe và chạm hình' })).toHaveCount(0)
    await expect(child.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    await expect.poll(() => childNetwork.frames.some(frame => frame.selection === 'duck')).toBeTruthy()
    await expect.poll(() => childNetwork.responses.some(frame => frame.selection === 'duck')).toBeTruthy()
    for (const [network, ownChoice] of [[childNetwork, 'duck'], [friendNetwork, undefined]]) {
      for (const snapshot of [...network.frames, ...network.responses]) {
        expect(snapshot).not.toHaveProperty('answer')
        expect(snapshot).not.toHaveProperty('answerWord')
        expect(snapshot).not.toHaveProperty('players')
        expect(snapshot).not.toHaveProperty('prompt')
        expect(snapshot).not.toHaveProperty('correct')
        if (snapshot.selection) expect(snapshot.selection).toBe(ownChoice)
      }
    }

    await child.reload()
    await expect(child.locator('.choice-status')).toHaveText('Con đã chọn!')
    await expect(child.getByRole('button', { name: 'Vịt, con đã chọn' })).toBeDisabled()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/2 bé đã chọn')

    await desktop.setOffline(true)
    await expect(teacher.locator('.teacher-connection')).toHaveText(/Mất kết nối|Chưa kết nối được với phòng/)
    await expect(teacher.getByRole('heading', { name: 'Touch the duck!' })).toBeVisible()
    await expect(reveal).toBeDisabled()
    await openTeacherMenu(teacher)
    const close = teacher.getByRole('button', { name: 'Đóng phòng', exact: true })
    await expect(teacher.getByRole('button', { name: 'Âm thanh', exact: true })).toHaveCount(0)
    await expect(close).toBeDisabled()
    await friend.getByRole('button', { name: 'Bò', exact: true }).tap()
    await expect(friend.locator('.choice-status')).toHaveText('Con đã chọn!')
    expect(await friend.evaluate(() => window.effectNotes)).toEqual([])
    for (const page of [child, friend]) {
      await expect(page.locator('.tile-chosen')).toHaveCount(1)
      await expect(page.locator('.tile-right, .tile-wrong')).toHaveCount(0)
      await expect(page.locator('.round-mascot')).toHaveCount(0)
    }
    await expect(friend.getByRole('heading', { name: 'Đáp án là Vịt!' })).toHaveCount(0)
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/2 bé đã chọn')
    await desktop.setOffline(false)
    await expect(teacher.locator('.teacher-connection')).toHaveCount(0)
    await expect(teacher.locator('.round-control-status strong')).toHaveText('2/2 bé đã chọn')
    await expect(secondRow.locator('.player-selection')).toHaveText('Bò')

    await openTeacherMenu(teacher)
    await close.click()
    const closeDialog = teacher.getByRole('dialog', { name: 'Đóng phòng chơi?' })
    await expect(closeDialog.getByText(/Bài học đã lưu vẫn nằm trong thư viện/)).toBeVisible()
    await closeDialog.getByRole('button', { name: 'Ở lại' }).click()
    await expect(teacher.locator('.teacher-top .teacher-menu summary')).toBeFocused()
    await expect(teacher.getByText('Câu 1/3', { exact: true })).toBeVisible()
    await expect(firstRow.locator('.player-selection')).toHaveText('Vịt')

    let releaseReveal
    const heldReveal = new Promise(resolve => { releaseReveal = resolve })
    let revealRequests = 0
    teacher.on('request', request => {
      if (request.url().endsWith('/commands') && request.postDataJSON()?.command === 'REVEAL') revealRequests++
    })
    await teacher.route('**/commands', async route => {
      await heldReveal
      await route.continue()
    }, { times: 1 })
    try {
      await reveal.dblclick()
      await expect(teacher.getByRole('button', { name: 'Đang công bố…' })).toBeDisabled()
      await expect.poll(() => revealRequests).toBe(1)
      await expect(child.getByRole('heading', { name: 'Đáp án là Vịt!' })).toHaveCount(0)
    } finally {
      releaseReveal()
    }
    for (const page of [child, friend]) {
      await expect(page.getByRole('heading', { name: 'Đáp án là Vịt!' })).toBeVisible()
      await expect(page.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    }
    expect(revealRequests).toBe(1)
    await expect(secondRow.locator('.player-result')).toHaveText('Chưa đúng')
    await expect(firstRow.locator('.player-result')).toHaveText('Đúng')
    await expect(child.locator('.choice-status')).toHaveText('Đúng rồi!')
    await expect(friend.locator('.choice-status')).toHaveText('Cố lên, mình thử tiếp nhé!')
    await expect(child.locator('.round-mascot img[data-loaded]')).toHaveAttribute('src', '/mascots/celebrating.webp')
    await expect(friend.locator('.round-mascot img[data-loaded]')).toHaveAttribute('src', '/mascots/encouraging.webp')
    await expect(child.getByText('Great job!', { exact: true })).toBeVisible()
    await expect(friend.getByText('Nice try!', { exact: true })).toBeVisible()
    await expect(child.locator('.round-result .result-medal')).toHaveCSS('animation-name', 'feedback-check')
    await expect(friend.locator('.round-result .result-medal')).toHaveCSS('animation-name', 'feedback-heart')
    expect(await friend.evaluate(() => window.effectNotes)).toEqual([])
    expect(await child.evaluate(() => window.effectNotes)).toEqual([])
    expect(await friend.evaluate(() => window.roundAudio)).toEqual([])
    await friend.getByRole('button', { name: 'Nghe từ đúng', exact: true }).tap()
    await expect.poll(() => friend.evaluate(() => window.roundAudio)).toEqual(['duck'])
    await expect(friend.getByRole('button', { name: 'Âm thanh', exact: true })).toHaveCount(0)
    await teacher.screenshot({ path: testInfo.outputPath('teacher-desktop.png') })
    // The manually revealed answer used to advance after six seconds.
    await new Promise(resolve => setTimeout(resolve, 7_000))
    await expect(child.locator('.round-mascot')).toHaveCount(0)
    await expect(teacher.getByRole('button', { name: 'Câu tiếp theo' })).toBeEnabled()
    await expect(child.getByRole('heading', { name: 'Đáp án là Vịt!' })).toBeVisible()
    await expect(friend.getByRole('heading', { name: 'Đáp án là Vịt!' })).toBeVisible()
    await retryRound(teacher)
    for (const page of [child, friend]) {
      await expect(page.locator('.choice-status')).toHaveText(/Nhìn câu hỏi nhé!|Chuẩn bị chọn…|Chạm để chọn!/)
      await expect(page.getByRole('button', { name: 'Vịt', exact: true })).toBeEnabled()
    }
    const stale = await child.request.post(api + '/choices', {
      data: { ...firstAttempt, choice: 'duck' }, headers: apiHeaders(baseURL),
    })
    expect(stale.status()).toBe(409)
    expect(await stale.json()).toEqual({ code: 'STALE_ATTEMPT' })
    await Promise.all([child, friend].map(page => page.getByRole('button', { name: 'Vịt', exact: true }).tap()))
    await showAnswers(teacher, 2)
    await expect(child.getByRole('heading', { name: 'Đáp án là Vịt!' })).toBeVisible()
    await expect(child.locator('.reward-strip').getByText('0 sao trò chơi', { exact: true })).toBeVisible()
    expect(await child.evaluate(() => window.effectNotes)).toEqual([])
    expect(await friend.evaluate(() => window.effectNotes)).toEqual([])

    await mobile.setOffline(true)
    await expect(child.getByRole('status').filter({ hasText: /Mất kết nối|Chưa kết nối được với phòng/ })).toBeVisible()
    await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
    await expect(teacher.getByRole('heading', { name: 'Touch the cow!' })).toBeVisible()
    await expect(friend.getByText('Câu 2/3', { exact: true })).toBeVisible()
    await mobile.setOffline(false)
    await expect(child.getByText('Câu 2/3', { exact: true })).toBeVisible()
    await expect(child.getByRole('button', { name: 'Bò', exact: true })).toBeEnabled()
    await child.getByRole('button', { name: 'Bò', exact: true }).press('Enter')
    await expect(child.locator('.choice-status')).toHaveText('Con đã chọn!')
    await friend.getByRole('button', { name: 'Bò', exact: true }).tap()
    await showAnswers(teacher, 2)
    await expect(friend.getByRole('heading', { name: 'Đáp án là Bò!' })).toBeVisible()
    await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
    await expect(teacher.getByRole('heading', { name: 'Touch the pig!' })).toBeVisible()
    await child.getByRole('button', { name: 'Heo', exact: true }).tap()
    await friend.getByRole('button', { name: 'Heo', exact: true }).tap()
    await showAnswers(teacher, 2)
    await teacher.getByRole('button', { name: 'Hoàn thành' }).click()
    await expect(teacher.getByRole('heading', { name: 'Đã hoàn thành bài' })).toBeVisible()
    await expect(teacher.getByText('7 sao buổi học · 30 điểm', { exact: true }).first()).toBeVisible()
    const libraryOpen = teacher.waitForEvent('popup')
    await teacher.getByRole('link', { name: 'Về thư viện bài học' }).click()
    const library = await libraryOpen
    await expect(library).toHaveURL(baseURL + '/lessons')
    await expect(teacher.getByRole('heading', { name: 'Đã hoàn thành bài' })).toBeVisible()
    await library.close()
    for (const page of [child, friend]) {
      await expect(page.getByRole('heading', { name: 'Cả lớp đã học xong!' })).toBeVisible()
      await expect(page.locator('.reward-game strong')).toHaveText('7')
    }
    await child.screenshot({ path: testInfo.outputPath('finished-mobile.png') })

    await openTeacherMenu(teacher)
    await teacher.getByRole('button', { name: 'Đóng phòng' }).click()
    await teacher.getByRole('dialog').getByRole('button', { name: 'Đóng phòng' }).click()
    await expect(teacher.getByRole('heading', { name: 'Buổi học đã kết thúc' })).toBeVisible()
    for (const page of [child, friend]) {
      await expect(page.getByRole('heading', { name: 'See you next time!' })).toBeVisible()
    }
    const guest = await browser.newPage()
    await guest.goto(invite)
    await expect(guest.getByRole('heading', { name: 'See you next time!' })).toBeVisible()
    await guest.close()
    const invalid = await browser.newPage()
    try {
      await invalid.goto(baseURL + '/join/INVALID')
      await expect(invalid.getByRole('heading', { name: 'Không tìm thấy phòng. Hãy kiểm tra lại link mời.' })).toBeVisible()
    } finally {
      await invalid.close()
    }
  } finally {
    await Promise.all([desktop.close(), mobile.close(), other.close()])
  }
})

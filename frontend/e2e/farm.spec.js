import { devices, expect, test } from '@playwright/test'
import { nameChild, nameTeacher } from './room-entry.js'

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
  const desktop = await browser.newContext({ viewport: { width: 1366, height: 900 } })
  const mobile = await browser.newContext(devices['iPhone 13'])
  const other = await browser.newContext({ viewport: { width: 412, height: 850 }, hasTouch: true })
  try {
    const teacher = await desktop.newPage()
    const child = await mobile.newPage()
    const friend = await other.newPage()
    await friend.addInitScript(() => {
      const audio = { words: [], notes: [] }
      window.roundAudio = audio
      Object.defineProperty(window, 'speechSynthesis', {
        value: {
          getVoices: () => [{ lang: 'en-US', localService: true }],
          cancel() {},
          speak(utterance) {
            audio.words.push(utterance.text)
            audio.finishWord = utterance.onend
          },
        },
      })
      window.SpeechSynthesisUtterance = class {
        constructor(text) { this.text = text }
      }
      const connect = node => node
      window.AudioContext = class {
        state = 'running'
        currentTime = 0
        createGain() {
          return {
            connect, disconnect() {},
            gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} },
          }
        }
        createOscillator() {
          return {
            connect, disconnect() {}, stop() {},
            frequency: {},
            start() { audio.notes.push(this.frequency.value) },
          }
        }
      }
    })
    const childNetwork = collectSnapshots(child)
    const friendNetwork = collectSnapshots(friend)

    await teacher.goto(baseURL)
    await expect(teacher.getByRole('heading', { name: 'Cùng trồng vườn sao!' })).toBeVisible()
    await teacher.screenshot({ path: testInfo.outputPath('home-desktop.png') })
    await teacher.getByRole('button', { name: 'Bài chơi thử' }).click()
    await nameTeacher(teacher)
    await expect(teacher.getByRole('heading', { name: 'Phòng chờ' })).toBeVisible()
    const invite = await teacher.getByRole('textbox', { name: 'Link mời' }).inputValue()
    await desktop.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL })
    await teacher.getByRole('button', { name: 'Sao chép link' }).click()
    await expect(teacher.getByText('Đã sao chép link.', { exact: true })).toBeVisible()
    expect(await teacher.evaluate(() => navigator.clipboard.readText())).toBe(invite)
    await expect(teacher.getByRole('button', { name: 'Bắt đầu' })).toBeDisabled()
    await Promise.all([child.goto(invite), friend.goto(invite)])
    await nameChild(child, 'An')
    await nameChild(friend, 'Bảo')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await expect(friend.getByRole('button', { name: 'Chọn Thỏ' })).toHaveCount(0)
    await friend.getByRole('button', { name: 'Chọn Gà con' }).tap()
    await expect(teacher.locator('.roster-count')).toHaveText('2/6')
    await expect(child.getByRole('heading', { name: 'Con đã vào phòng!' })).toBeVisible()
    await expect(friend.getByRole('heading', { name: 'Con đã vào phòng!' })).toBeVisible()

    const api = invite.replace('/join/', '/api/rooms/')
    const forbidden = await friend.request.post(api + '/commands', {
      data: { command: 'START', role: 'teacher' }, headers: { Origin: baseURL },
    })
    expect(forbidden.status()).toBe(403)
    const crossOrigin = await teacher.request.post(api + '/commands', {
      data: { command: 'START' }, headers: { Origin: 'http://different.example' },
    })
    expect(crossOrigin.status()).toBe(403)

    await teacher.reload()
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    await expect(teacher.getByRole('heading', { name: 'Touch the duck!' })).toBeVisible()
    const firstAttempt = (await (await child.request.get(api)).json()).round
    const tiles = child.locator('.option-grid button')
    await expect(tiles).toHaveCount(3)
    for (const tile of await tiles.all()) {
      const bounds = await tile.boundingBox()
      expect(bounds.width).toBeGreaterThanOrEqual(48)
      expect(bounds.height).toBeGreaterThanOrEqual(48)
    }
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await child.screenshot({ path: testInfo.outputPath('round-mobile.png') })
    await child.getByRole('button', { name: 'Vịt', exact: true }).tap()
    await expect(teacher.getByText('Vịt', { exact: true }).last()).toBeVisible()
    await expect(teacher.getByText('Vịt · Đúng', { exact: true })).toHaveCount(0)
    await expect(child.locator('.choice-status')).toHaveText('Con đã chọn! Chờ các bạn nhé.')
    await expect(child.getByRole('heading', { name: 'Nghe và chạm hình' })).toBeVisible()
    await expect(child.getByRole('img', { name: '0 trên 3 sao' })).toBeVisible()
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
    await expect(child.locator('.choice-status')).toHaveText('Con đã chọn! Chờ các bạn nhé.')
    await expect(child.getByRole('button', { name: 'Vịt, con đã chọn' })).toBeDisabled()
    await expect(teacher.locator('.roster-count')).toHaveText('Đã chọn 1/2')

    const previousNotes = await friend.evaluate(() => window.roundAudio.notes.length)
    await friend.getByRole('button', { name: 'Bò', exact: true }).tap()
    for (const page of [child, friend]) {
      await expect(page.getByRole('heading', { name: 'Đáp án là Vịt!' })).toBeVisible()
      await expect(page.getByRole('img', { name: '1 trên 3 sao' })).toBeVisible()
    }
    await expect(teacher.getByText('Bò · Chưa đúng', { exact: true })).toBeVisible()
    await expect(teacher.getByText('Vịt · Đúng', { exact: true })).toBeVisible()
    await expect(child.locator('.choice-status')).toHaveText('Đúng rồi!')
    await expect(friend.locator('.choice-status')).toHaveText('Gần đúng rồi! Mình nghe lại nhé.')
    await expect.poll(() => friend.evaluate(() => window.roundAudio.words)).toEqual(['duck'])
    expect(await friend.evaluate(from => window.roundAudio.notes.slice(from), previousNotes)).toEqual([392])
    await friend.evaluate(() => window.roundAudio.finishWord())
    expect(await friend.evaluate(from => window.roundAudio.notes.slice(from), previousNotes)).toEqual([392, 494, 392])
    await teacher.screenshot({ path: testInfo.outputPath('teacher-desktop.png') })
    await teacher.getByRole('button', { name: 'Thử lại' }).click()
    for (const page of [child, friend]) {
      await expect(page.locator('.choice-status')).toBeEmpty()
      await expect(page.getByRole('button', { name: 'Vịt', exact: true })).toBeEnabled()
    }
    const stale = await child.request.post(api + '/choices', {
      data: { ...firstAttempt, choice: 'duck' }, headers: { Origin: baseURL },
    })
    expect(stale.status()).toBe(409)
    expect(await stale.json()).toEqual({ code: 'STALE_ATTEMPT' })
    await child.getByRole('button', { name: 'Vịt', exact: true }).tap()
    await friend.getByRole('button', { name: 'Vịt', exact: true }).tap()
    await expect(child.getByRole('heading', { name: 'Đáp án là Vịt!' })).toBeVisible()
    await expect(child.getByRole('img', { name: '1 trên 3 sao' })).toBeVisible()

    await mobile.setOffline(true)
    await expect(child.getByText('Đang chờ kết nối…')).toBeVisible()
    await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
    await expect(teacher.getByRole('heading', { name: 'Touch the cow!' })).toBeVisible()
    await expect(friend.getByText('Vòng 2/3', { exact: true })).toBeVisible()
    await mobile.setOffline(false)
    await expect(child.getByText('Vòng 2/3', { exact: true })).toBeVisible()
    await expect(child.getByRole('button', { name: 'Bò', exact: true })).toBeEnabled()
    await child.getByRole('button', { name: 'Bò', exact: true }).press('Enter')
    await expect(child.locator('.choice-status')).toHaveText('Con đã chọn! Chờ các bạn nhé.')
    await friend.getByRole('button', { name: 'Bò', exact: true }).tap()
    await expect(friend.getByRole('heading', { name: 'Đáp án là Bò!' })).toBeVisible()
    await teacher.getByRole('button', { name: 'Câu tiếp theo' }).click()
    await expect(teacher.getByRole('heading', { name: 'Touch the pig!' })).toBeVisible()
    await child.getByRole('button', { name: 'Heo', exact: true }).tap()
    await friend.getByRole('button', { name: 'Heo', exact: true }).tap()
    await teacher.getByRole('button', { name: 'Hoàn thành' }).click()
    for (const page of [teacher, child, friend]) {
      await expect(page.getByRole('heading', { name: 'Cổng nông trại đã mở!' })).toBeVisible()
      await expect(page.getByRole('img', { name: '3 trên 3 sao' })).toBeVisible()
    }
    await child.screenshot({ path: testInfo.outputPath('finished-mobile.png') })

    await teacher.getByRole('button', { name: 'Đóng phòng' }).click()
    await teacher.getByRole('dialog').getByRole('button', { name: 'Đóng phòng' }).click()
    await expect(teacher.getByRole('heading', { name: 'Cô đã đóng phòng chơi.' })).toBeVisible()
    for (const page of [child, friend]) {
      await expect(page.getByRole('heading', { name: 'Buổi chơi đã kết thúc. Hẹn gặp lại nhé!' })).toBeVisible()
    }
    const guest = await browser.newPage()
    await guest.goto(invite)
    await expect(guest.getByRole('heading', { name: 'Buổi chơi đã kết thúc. Hẹn gặp lại nhé!' })).toBeVisible()
    await guest.goto(baseURL + '/join/INVALID')
    await expect(guest.getByRole('heading', { name: 'Không tìm thấy phòng. Hãy kiểm tra lại link mời.' })).toBeVisible()
    await guest.close()
  } finally {
    await Promise.all([desktop.close(), mobile.close(), other.close()])
  }
})

import { expect, test } from '@playwright/test'
import { nameChild } from './room-entry.js'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const listening = page => page.getByText('Cô đang nói, các con nghe cô nhé', { exact: true })

async function classroom(teacher, child, baseURL, introduceWords = false) {
  const created = await teacher.request.post(baseURL + '/api/rooms', {
    headers: { Origin: baseURL }, data: { teacherName: 'Mai', introduceWords },
  })
  expect(created.ok()).toBeTruthy()
  const { room } = await created.json()
  const invite = baseURL + '/join/' + room.code
  await teacher.goto(baseURL + '/teacher/' + room.code)
  await child.goto(invite)
  await nameChild(child, 'An')
  await button(child, 'Chọn Thỏ').click()
  await button(teacher, 'Bắt đầu').click()
  return { invite, api: baseURL + '/api/rooms/' + room.code }
}

test('a pupil waits through a rejected choice, a reconnect and a seat handover', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 360, height: 720 } })
  const replacement = await browser.newPage({ viewport: { width: 360, height: 720 } })
  let releaseChoice
  try {
    await child.addInitScript(() => {
      window.questSpeechActive = false
      Object.defineProperty(window, 'speechSynthesis', { value: {
        getVoices: () => [{ lang: 'en-US', localService: true }],
        speak() { window.questSpeechActive = true },
        cancel() { window.questSpeechActive = false },
      } })
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class {
        constructor(text) { this.text = text }
      } })
    })
    const { invite, api } = await classroom(teacher, child, baseURL)
    const pause = button(teacher, 'Cô đang nói')
    const speaker = button(child, 'Nghe câu đọc')
    await speaker.click()
    expect(await child.evaluate(() => window.questSpeechActive)).toBe(true)
    const delayed = new Promise(resolve => { releaseChoice = resolve })
    await child.route(api + '/choices', async route => {
      await delayed
      await route.continue()
    }, { times: 1 })
    const sent = child.waitForRequest(request => request.url() === api + '/choices')
    const refused = child.waitForResponse(response => response.url() === api + '/choices')
    await button(child, 'Vịt').click()
    await sent
    await pause.click()
    await expect(pause).toHaveAttribute('aria-pressed', 'true')
    await expect(listening(child)).toBeInViewport()
    await expect(child.locator('.child-prompt')).toContainText('Touch the duck!')
    await expect(child.locator('.question-mascot use')).toHaveAttribute('href', /#a1$/)
    const choices = child.locator('.option-grid button')
    await expect(choices).toHaveCount(3)
    for (const choice of await choices.all()) {
      await expect(choice).toBeVisible()
      await expect(choice).toBeDisabled()
    }
    await expect(child.locator('.answer-card, .answer-revealed')).toHaveCount(0)
    await expect(speaker).toBeDisabled()
    await expect.poll(() => child.evaluate(() => window.questSpeechActive)).toBe(false)
    const sound = button(child, 'Âm thanh')
    await sound.click()
    await expect(sound).toHaveAttribute('aria-pressed', 'false')
    releaseChoice()
    const response = await refused
    expect(response.status()).toBe(409)
    expect(await response.json()).toEqual({ code: 'TEACHER_SPEAKING' })
    await expect(child.locator('.connection')).toHaveCount(0)

    await child.context().setOffline(true)
    await expect(child.getByText('Mất kết nối · Đang nối lại…')).toBeVisible()
    await child.context().setOffline(false)
    await expect(child.locator('.connection')).toHaveCount(0)
    await expect(listening(child)).toBeVisible()
    await expect(button(child, 'Vịt')).toBeDisabled()

    await teacher.getByRole('button', { name: 'Tùy chọn của An' }).click()
    await teacher.getByRole('button', { name: 'Tạo mã vào lại', exact: true }).click()
    const dialog = teacher.getByRole('dialog', { name: 'Mã vào lại' })
    const ticket = dialog.locator('.teacher-rejoin-code')
    await expect(ticket).toHaveText(/^[A-Z2-9]{6}$/)
    const code = await ticket.innerText()
    await button(dialog, 'Đóng').click()
    await replacement.goto(invite)
    await replacement.getByText('Con có mã vào lại', { exact: true }).click()
    await replacement.getByRole('textbox', { name: 'Mã vào lại' }).fill(code)
    await button(replacement, 'Vào lại chỗ của con').click()
    await expect(replacement.locator('.avatar-tag')).toHaveText('An')
    await expect(listening(replacement)).toBeVisible()
    await expect(button(replacement, 'Vịt')).toBeDisabled()
    await expect(child.getByText(/Cô đã mời con ra khỏi phòng/)).toBeVisible()

    await pause.click()
    await expect(button(replacement, 'Vịt')).toBeEnabled()
    await expect(button(replacement, 'Nghe câu đọc')).toBeEnabled()
    await button(replacement, 'Vịt').click()
    await expect(teacher.locator('.round-control-status strong')).toHaveText('1/1 bé đã chọn')
    await pause.click()
    await expect(listening(replacement)).toBeVisible()
    await button(teacher, 'Hiện đáp án').click()
    await expect(listening(replacement)).toHaveCount(0)
    await expect(replacement.getByRole('heading', { name: 'Đáp án là Vịt!' })).toBeVisible()
  } finally {
    releaseChoice?.()
    await replacement.close()
    await child.close()
  }
})

test('two teacher tabs can request the same pause and the next intro card clears it', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage()
  let second
  let release
  try {
    const { api } = await classroom(teacher, child, baseURL, true)
    second = await browser.newPage({ storageState: await teacher.context().storageState() })
    await second.goto(teacher.url())
    const buttons = [teacher, second].map(page => button(page, 'Cô đang nói'))
    const before = await (await teacher.request.get(api)).json()
    const barrier = new Promise(resolve => { release = resolve })
    const bodies = []
    for (const page of [teacher, second]) {
      await page.route(api + '/pause', async route => {
        bodies.push(route.request().postDataJSON())
        await barrier
        await route.continue()
      }, { times: 1 })
    }
    await Promise.all(buttons.map(toggle => toggle.click()))
    await expect.poll(() => bodies.length).toBe(2)
    expect(bodies[0]).toEqual(bodies[1])
    release()
    await Promise.all(buttons.map(toggle => expect(toggle).toHaveAttribute('aria-pressed', 'true')))
    const after = await (await teacher.request.get(api)).json()
    expect(after.room.revision).toBe(before.room.revision + 1)
    await expect(listening(child)).toBeVisible()
    const intro = child.getByRole('region', { name: 'Thẻ giới thiệu' })
    await expect(intro.getByRole('heading', { name: 'duck', exact: true })).toBeVisible()
    await expect(button(intro, 'Nghe từ tiếng Anh')).toBeDisabled()
    await button(second, 'Thẻ tiếp theo').click()
    await expect(listening(child)).toHaveCount(0)
    await expect(intro.getByRole('heading', { name: 'cow', exact: true })).toBeVisible()
    await expect(button(intro, 'Nghe từ tiếng Anh')).toBeEnabled()
    await expect(buttons[0]).toHaveAttribute('aria-pressed', 'false')
  } finally {
    release?.()
    await second?.close()
    await child.close()
  }
})

test('the room resumes if the teacher disconnects while speaking', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage()
  try {
    await classroom(teacher, child, baseURL)
    await button(teacher, 'Cô đang nói').click()
    await expect(listening(child)).toBeVisible()
    await teacher.context().setOffline(true)
    await expect(listening(child)).toHaveCount(0, { timeout: 40_000 })
    await expect(button(child, 'Vịt')).toBeEnabled()
  } finally {
    await child.close()
  }
})

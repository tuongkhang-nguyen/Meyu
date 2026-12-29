import { expect, test } from '@playwright/test'
import { apiHeaders } from './storage-generation.js'

const exactButton = (page, name) => page.getByRole('button', { name, exact: true })

test('teacher quick actions follow the classroom state and preserve the existing commands', async ({ page, playwright, baseURL }) => {
  const headers = apiHeaders(baseURL)
  const seat = await playwright.request.newContext({ extraHTTPHeaders: headers })
  try {
    // Deterministic local speech: no dependency on installed OS voices.
    await page.addInitScript(() => {
      window.quickSpeech = []
      Object.defineProperty(window, 'speechSynthesis', { value: {
        getVoices: () => [{ lang: 'en-US', localService: true }],
        speak(utterance) { window.quickSpeech.push(utterance.text); queueMicrotask(() => utterance.onend?.()) },
        cancel() {},
      } })
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(text) { this.text = text } } })
    })
    expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBeTruthy()
    const created = await page.request.post('/api/rooms', { headers, data: { teacherName: 'Mai', introduceWords: false } })
    expect(created.ok()).toBeTruthy()
    const { room } = await created.json()
    const api = baseURL + '/api/rooms/' + room.code
    await page.goto('/teacher/' + room.code)
    const panel = page.getByRole('region', { name: 'Điều khiển trò chơi', exact: true })
    const tools = panel.getByRole('group', { name: 'Thao tác nhanh', exact: true })
    const stage = panel.locator('.teacher-control-stage')
    await expect(stage).toHaveText('Phòng chờ')
    await expect(tools).toHaveCount(0)
    await expect(exactButton(page, 'Sao chép link mời')).toBeEnabled()
    expect((await seat.post(api + '/join', { data: { avatar: 'rabbit', name: 'An' } })).ok()).toBeTruthy()
    await exactButton(page, 'Bắt đầu').click()
    await expect(stage).toHaveText('Đang chơi')
    await expect(tools).toBeVisible()
    const speech = exactButton(tools, 'Phát âm nhanh')
    await speech.click()
    const current = await (await page.request.get(api)).json()
    await expect.poll(() => page.evaluate(() => window.quickSpeech.at(-1))).toBe(current.prompt)
    const pause = exactButton(tools, 'Cô đang nói')
    await pause.click()
    await expect(pause).toHaveAttribute('aria-pressed', 'true')
    await expect(pause).toContainText('Bấm để tiếp tục')
    await pause.click()
    await expect(pause).toHaveAttribute('aria-pressed', 'false')
    const pointer = exactButton(tools, 'Con trỏ của cô')
    await pointer.click()
    await expect(pointer).toHaveAttribute('aria-pressed', 'true')
    await pointer.click()
    await expect(pointer).toHaveAttribute('aria-pressed', 'false')
    const more = exactButton(panel, 'Thêm thao tác')
    await more.click()
    await expect(more).toHaveAttribute('aria-expanded', 'true')
    await expect(panel.getByRole('group', { name: 'Thêm thao tác', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    const reveal = exactButton(panel, 'Hiện đáp án')
    await reveal.click()
    await page.getByRole('dialog', { name: 'Hiện đáp án ngay?' }).getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await expect(stage).toHaveText('Đã công bố')
    await expect(pause).toHaveCount(0)
    await expect(exactButton(panel, 'Câu tiếp theo')).toBeVisible()
    await expect(exactButton(page, 'Sao chép link')).toBeEnabled()
    for (const width of [280, 360, 800, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
  } finally {
    await seat.dispose()
  }
})

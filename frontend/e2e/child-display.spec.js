import { expect, test } from '@playwright/test'
import { nameChild } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

test('a pupil without an English voice gets Meet guidance and the teacher can show large print', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 360, height: 720 }, reducedMotion: 'reduce' })
  try {
    await child.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { value: {
        getVoices: () => [{ lang: 'vi-VN' }], speak() {}, cancel() {},
      } })
    })
    const created = await teacher.request.post('/api/rooms', {
      headers: apiHeaders(baseURL), data: { teacherName: 'Mai' },
    })
    expect(created.ok()).toBeTruthy()
    const { room } = await created.json()
    await teacher.goto('/teacher/' + room.code)
    await child.goto(baseURL + '/join/' + room.code)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(child.getByRole('button', { name: 'Vịt', exact: true })).toBeEnabled()
    const large = child.locator('.child-prompt strong')
    await expect(large).toHaveText(/^Touch the (duck|cow|pig)!$/)
    expect(await large.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(20)
  } finally {
    await child.close()
  }
})

test('a long listening prompt leaves the answers in reach in portrait and landscape', async ({ page: teacher, browser, baseURL }) => {
  const context = await browser.newContext({ hasTouch: true, reducedMotion: 'reduce', viewport: { width: 360, height: 720 } })
  try {
    const child = await context.newPage()
    const headers = apiHeaders(baseURL)
    const session = await teacher.request.post(baseURL + '/api/teacher-session', { headers, data: {} })
    expect(session.ok()).toBeTruthy()
    const prompt = 'Look at the three pictures in front of you. Find the little yellow duck next to the blue pond. When you are ready, touch the picture of the duck so we can all say its name together and help it find its friends.'
    const saved = await teacher.request.post(baseURL + '/api/lessons', { headers, data: {
      name: 'Câu đọc dài trên điện thoại', cards: [
        { word: 'duck', picture: { kind: 'ANIMAL', value: 'a2' }, readPrompt: prompt },
        { word: 'cow', picture: { kind: 'ANIMAL', value: 'a3' }, readPrompt: prompt.replaceAll('duck', 'cow') },
        { word: 'pig', picture: { kind: 'ANIMAL', value: 'a4' }, readPrompt: prompt.replaceAll('duck', 'pig') },
      ],
    } })
    expect(saved.ok()).toBeTruthy()
    const lesson = await saved.json()
    const opened = await teacher.request.post(`${baseURL}/api/lessons/${lesson.id}/rooms`, { headers, data: {
      mode: 'LISTEN_PICTURE', choiceCount: 3, teacherName: 'Mai', introduceWords: false, autoReview: false,
    } })
    expect(opened.ok()).toBeTruthy()
    const { room } = await opened.json()
    await teacher.goto(baseURL + '/teacher/' + room.code)
    await child.goto(baseURL + '/join/' + room.code)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).tap()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()

    const cards = child.locator('.option-grid button.animal-button')
    await expect(cards).toHaveCount(3)
    await expect(cards.first()).toBeEnabled()
    await expect(child.locator('.round-question strong[lang="en"]')).toHaveText(/^Look at the three pictures.*find its friends\.$/)
    await expect(child.getByRole('button', { name: 'Nghe câu đọc', exact: true })).toBeVisible()
    await expect(child.locator('.option-grid .speaker-button')).toHaveCount(0)
    for (const size of [{ width: 360, height: 720 }, { width: 800, height: 360 }, { width: 800, height: 760 }]) {
      await child.setViewportSize(size)
      for (const card of await cards.all()) {
        await expect(card).toBeInViewport({ ratio: 1 })
        const { width, height } = await card.boundingBox()
        expect(width).toBeGreaterThanOrEqual(56)
        expect(height).toBeGreaterThanOrEqual(56)
      }
    }
    await cards.first().tap()
    await expect(cards.first()).toHaveAttribute('aria-pressed', 'true')
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await expect(child.locator('.option-grid .speaker-button')).toHaveCount(3)
    expect((await child.locator('.option-grid .speaker-button').first().boundingBox()).height).toBeGreaterThanOrEqual(56)
  } finally {
    await context.close()
  }
})

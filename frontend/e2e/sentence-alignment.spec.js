import { expect, test } from '@playwright/test'
import { apiHeaders } from './storage-generation.js'

const words = ['has', 'have', "doesn't", 'comfortable', 'turn right']
const button = (page, name) => page.getByRole('button', { name, exact: true })

async function measure(tiles) {
  const offsets = await tiles.evaluateAll(buttons => buttons.map(button => {
    const label = button.firstElementChild
    const range = document.createRange()
    range.selectNodeContents(label)
    const text = range.getBoundingClientRect()
    const box = button.getBoundingClientRect()
    const mark = button.querySelector('.sentence-tile-mark')?.getBoundingClientRect()
    return {
      x: text.x + text.width / 2 - box.x - box.width / 2,
      y: text.y + text.height / 2 - box.y - box.height / 2,
      overlap: Boolean(mark && mark.left < text.right && mark.right > text.left && mark.top < text.bottom && mark.bottom > text.top),
    }
  }))
  for (const { x, y, overlap } of offsets) {
    expect(Math.abs(x)).toBeLessThanOrEqual(2)
    expect(Math.abs(y)).toBeLessThanOrEqual(2)
    expect(overlap).toBe(false)
  }
  return offsets
}

for (const [width, kind] of [[1366, 'FILL'], [360, 'FILL'], [360, 'ORDER']]) {
  test(`student sentence ${kind} at ${width}px`, async ({ page: teacher, browser, baseURL }) => {
    const child = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: 'reduce' })
    const headers = apiHeaders(baseURL)
    async function post(page, path, data) {
      const response = await page.request.post(baseURL + path, { headers, data })
      expect(response.ok(), await response.text()).toBeTruthy()
      return response.json()
    }
    try {
      await post(teacher, '/api/teacher-session', {})
      headers['X-Storage-Generation'] = (await teacher.request.get('/api/lessons')).headers()['x-storage-generation']
      const cards = kind === 'FILL' ? words.map((word, index) =>
        ({ word, meaning: 'Nghĩa ' + index, readPrompt: `Example ${index}: they say ___ today.` }))
        : [{ word: 'cat', readPrompt: 'I see a ___.' }, { word: 'dog', readPrompt: 'I have a ___.' }]
      const { id } = await post(teacher, '/api/lessons', { name: 'Sentence alignment', cards })
      const { room } = await post(teacher, `/api/lessons/${id}/rooms`, {
        teacherName: 'Mai', mode: 'SENTENCE_FRAME', choiceCount: 2, sentence: { kind }, introduceWords: false, autoReveal: false,
      })
      await post(child, `/api/rooms/${room.code}/join`, { name: 'An', avatar: 'rabbit' })
      await child.goto(baseURL + '/join/' + room.code)
      await teacher.goto('/teacher/' + room.code)
      await button(teacher, 'Bắt đầu').click()
      const tiles = child.locator('.sentence-options .sentence-tile')
      await expect(tiles.first()).toBeEnabled()
      if (kind === 'ORDER') {
        await expect(child.locator('[data-sentence-mode="order"]')).toBeVisible()
        const label = await tiles.first().innerText()
        await tiles.first().click()
        await expect(tiles.first()).toHaveAttribute('aria-pressed', 'true')
        await expect(child.locator('.sentence-slot').first()).toHaveText(label)
        await button(child, 'Xếp lại').click()
        await expect(tiles.first()).toBeEnabled()
        return
      }
      const seen = new Set()
      for (let index = 0; index < words.length; index++) {
        await expect(tiles.first()).toBeEnabled()
        for (const word of await tiles.allTextContents()) seen.add(word)
        const before = await measure(tiles)
        const frame = await child.locator('.sentence-frame').innerText()
        const answer = words[Number(/Example (\d+)/.exec(frame)[1])]
        const tile = index === 0 ? tiles.filter({ hasNotText: answer }) : button(child, answer)
        await tile.click()
        await expect(tile).toHaveAttribute('aria-pressed', 'true')
        expect(await measure(tiles)).toEqual(before)
        await button(teacher, 'Hiện đáp án').click()
        await expect(child.locator('.sentence-tile[data-tone="right"]')).toHaveCount(1)
        if (index === 0) await expect(child.locator('.sentence-tile[data-tone="wrong"]')).toHaveCount(1)
        await expect(tiles.first()).toBeDisabled()
        await measure(tiles)
        expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        if (index + 1 < words.length) await button(teacher, 'Câu tiếp theo').click()
      }
      expect([...seen].sort()).toEqual([...words].sort())
    } finally {
      await child.close()
    }
  })
}

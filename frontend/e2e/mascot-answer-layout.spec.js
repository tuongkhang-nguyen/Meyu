import { expect, test } from '@playwright/test'
import { mascotArtworkFor, mascotExpressions } from '../src/mascot.js'
import { apiHeaders } from './storage-generation.js'

const cards = [
  { word: 'metal', meaning: 'kim loại', picture: { kind: 'EMOJI', value: '⭐' } },
  { word: 'comfortable', meaning: 'thoải mái', picture: { kind: 'EMOJI', value: '🌈' } },
  { word: 'turn right', meaning: 'rẽ phải', picture: { kind: 'EMOJI', value: '☂️' } },
]
const button = (page, name) => page.getByRole('button', { name, exact: true })
const answerCards = page => page.locator('.child-room-content .answer-option-card[data-text-answer]')

async function measure(page) {
  return answerCards(page).evaluateAll(elements => elements.map(card => {
    const word = card.querySelector('.choice-word')
    const range = document.createRange()
    range.selectNodeContents(word)
    const label = range.getBoundingClientRect()
    const box = card.getBoundingClientRect()
    const badge = card.querySelector('.tile-badge')?.getBoundingClientRect()
    // A word that occupies two lines was broken in the middle.
    const text = document.createTreeWalker(word, NodeFilter.SHOW_TEXT).nextNode()
    const broken = [...text.data.matchAll(/\S+/g)].some(({ index, 0: part }) => {
      const letters = document.createRange()
      letters.setStart(text, index)
      letters.setEnd(text, index + part.length)
      return new Set([...letters.getClientRects()].map(rect => Math.round(rect.top))).size > 1
    })
    return {
      broken,
      text: word.textContent,
      x: label.x + label.width / 2 - box.x - box.width / 2,
      y: label.y + label.height / 2 - box.y - box.height / 2,
      height: box.height,
      overlap: badge ? badge.x < label.right && badge.right > label.x && badge.y < label.bottom && badge.bottom > label.y : false,
      clipped: label.left < box.left || label.right > box.right,
    }
  }))
}

async function centered(page, count) {
  await expect(answerCards(page)).toHaveCount(count)
  const layout = await measure(page)
  for (const item of layout) {
    expect(Math.abs(item.x), item.text).toBeLessThanOrEqual(2)
    expect(Math.abs(item.y), item.text).toBeLessThanOrEqual(2)
    expect(item.overlap || item.clipped || item.broken, JSON.stringify(item)).toBe(false)
    expect(Math.abs(item.height - layout[0].height)).toBeLessThanOrEqual(1)
  }
  return layout
}

async function checkArtwork(page, expectedPath) {
  const artwork = page.locator('.classroom-sidekick .quest-mascot-frame img[data-loaded]')
  await expect(artwork).toHaveAttribute('src', expectedPath)
  expect(await artwork.evaluate(image => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0, 64, 64)
    const corners = [[0, 0], [63, 0], [0, 63], [63, 63]].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3])
    return image.naturalWidth > 0 && corners.every(alpha => alpha === 0) &&
      ctx.getImageData(0, 0, 64, 64).data.some((alpha, i) => i % 4 === 3 && alpha === 255)
  })).toBe(true)
}

test('each registered expression resolves to transparent artwork', async ({ page }) => {
  await page.goto('/')
  const paths = [...new Set(Object.keys(mascotExpressions).map(id => mascotArtworkFor(id).src))]
  const opaque = await page.evaluate(async paths => {
    const invalid = []
    for (const path of paths) {
      const image = new Image()
      image.src = path
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 8
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0, 8, 8)
      if ([[0, 0], [7, 0], [0, 7], [7, 7]].some(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3])) invalid.push(path)
    }
    return invalid
  }, paths)
  expect(opaque).toEqual([])
})

for (const mode of ['PICTURE_WORD', 'MEANING_WORD']) {
  for (const [choiceCount, theme, width] of [[2, 'DEFAULT', 1366], [3, 'CHRISTMAS', 360]]) {
    test(`${mode} centers live answers and preserves transparent reactions at ${width}px in ${theme}`, async ({ page: teacher, browser, baseURL }, testInfo) => {
      const child = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: 'reduce' })
      const headers = apiHeaders(baseURL)
      async function post(page, path, data) {
        const response = await page.request.post(baseURL + path, { headers, data })
        expect(response.ok(), await response.text()).toBe(true)
        return response.json()
      }
      try {
        await post(teacher, '/api/teacher-session', {})
        headers['X-Storage-Generation'] = (await teacher.request.get('/api/lessons')).headers()['x-storage-generation']
        await post(teacher, '/api/website-settings/manage/appearance', { theme, palette: theme === 'DEFAULT' ? 'GARDEN' : 'CHRISTMAS', reduceMotion: true })
        const lesson = await post(teacher, '/api/lessons', { name: mode + ' layout', cards })
        const { room } = await post(teacher, '/api/lessons/' + lesson.id + '/rooms', { teacherName: 'Mai', mode, choiceCount, introduceWords: false, autoReveal: false })
        const api = '/api/rooms/' + room.code
        await post(child, api + '/join', { name: 'An', avatar: 'rabbit' })
        await child.goto(baseURL + '/join/' + room.code)
        await teacher.goto('/teacher/' + room.code)
        await button(teacher, 'Bắt đầu').click()
        await expect(child.locator('.room-frame')).toHaveAttribute('data-room-theme', theme)
        const visited = new Set()
        for (const correct of [true, false]) {
          await expect(answerCards(child).first()).toBeEnabled()
          await checkArtwork(child, '/mascots/happy.webp')
          const before = await centered(child, choiceCount)
          before.forEach(item => visited.add(item.text))
          const { round, answer } = await (await child.request.get(baseURL + api)).json()
          expect(answer).toBeUndefined()
          const word = cards.find(card => card.meaning === round.clue || card.picture.value === round.cluePicture?.value).word
          const selected = answerCards(child).filter({ hasText: correct ? word : before.find(item => item.text !== word).text })
          let release
          const gate = new Promise(resolve => { release = resolve })
          const hold = async route => { await gate; await route.continue() }
          await child.route(baseURL + api + '/choices', hold)
          try {
            await selected.click()
            await expect(selected).toHaveClass(/tile-sending/)
            expect(await centered(child, choiceCount)).toEqual(before)
          } finally { release() }
          await expect(selected).toHaveClass(/tile-chosen/)
          expect(await centered(child, choiceCount)).toEqual(before)
          await child.unroute(baseURL + api + '/choices', hold)
          await button(teacher, 'Hiện đáp án').click()
          await expect(selected).toHaveClass(correct ? /tile-right/ : /tile-wrong/)
          await expect(answerCards(child).filter({ hasText: word })).toHaveClass(/tile-right/)
          const revealed = await centered(child, choiceCount)
          expect(revealed.map(item => item.text)).toEqual(before.map(item => item.text))
          await checkArtwork(child, correct ? '/mascots/proud.webp' : '/mascots/encouraging.webp')
          expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
          if (correct) await child.screenshot({ path: testInfo.outputPath('revealed.png') })
          if (correct) await button(teacher, 'Câu tiếp theo').click()
        }
        if (choiceCount === 3) expect([...visited].sort()).toEqual(cards.map(card => card.word).sort())
      } finally { await child.close() }
    })
  }
}

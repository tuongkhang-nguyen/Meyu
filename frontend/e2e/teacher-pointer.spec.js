import { expect, test } from '@playwright/test'
import { nameChild } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

const cards = [
  { word: 'rabbit', meaning: 'con thỏ', readPrompt: 'In the sunny garden I can see a ___ jumping beside the wooden fence.',
    picture: { kind: 'EMOJI', value: '🐇' } },
  { word: 'cat', meaning: 'con mèo', readPrompt: 'In the sunny garden I can see a ___ sleeping beside the wooden fence.',
    picture: { kind: 'EMOJI', value: '🐈' } },
  { word: 'dog', meaning: 'con chó', readPrompt: 'In the sunny garden I can see a ___ playing beside the wooden fence.',
    picture: { kind: 'EMOJI', value: '🐕' } },
]

async function start(teacher, child, origin, mode, choiceCount = 3) {
  const headers = apiHeaders(origin)
  expect((await teacher.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  let lessonCards = cards
  if (choiceCount === 4) lessonCards = [...cards, {
    word: 'turtle', meaning: 'con rùa',
    readPrompt: 'In the sunny garden I can see a ___ walking beside the wooden fence.',
    picture: { kind: 'EMOJI', value: '🐢' },
  }]
  if (mode === 'PICTURE_WORD') {
    const longWords = ['extraordinarily', 'a very friendly little cat', 'a dog with a very long tail']
    const images = await teacher.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 90
      canvas.height = 30
      const ctx = canvas.getContext('2d')
      return ['purple', 'green', 'orange'].map(color => {
        ctx.fillStyle = color
        ctx.fillRect(0, 0, 90, 30)
        return canvas.toDataURL().split(',')[1]
      })
    })
    lessonCards = await Promise.all(cards.map(async (card, index) => {
      const image = await teacher.request.post('/api/lessons/images', {
        headers, multipart: { image: { name: card.word + '.png', mimeType: 'image/png', buffer: Buffer.from(images[index], 'base64') } },
      })
      expect(image.status()).toBe(201)
      return { ...card, word: longWords[index], picture: await image.json() }
    }))
  }
  const saved = await teacher.request.post('/api/lessons', { headers, data: { name: 'Teacher pointer', cards: lessonCards } })
  expect(saved.status()).toBe(201)
  const { id } = await saved.json()
  const created = await teacher.request.post('/api/lessons/' + id + '/rooms', {
    headers, data: { teacherName: 'Mai', mode, choiceCount, autoReveal: false },
  })
  expect(created.status(), await created.text()).toBe(201)
  const { room } = await created.json()
  await Promise.all([teacher.goto('/teacher/' + room.code), child.goto('/join/' + room.code)])
  await nameChild(child, 'An')
  await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
  await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  const toggle = teacher.getByRole('button', { name: 'Con trỏ của cô', exact: true })
  await toggle.click()
  return toggle
}

function target(page, key) {
  return page.locator('[data-pointer-target="' + key + '"]')
}

async function expectPosition(pointer, target, x = .5, y = .5) {
  await expect(pointer).toBeVisible()
  await expect.poll(async () => {
    const [point, box] = await Promise.all([
      pointer.evaluate(node => new DOMMatrix(node.style.transform).transformPoint(new DOMPoint())),
      target.boundingBox(),
    ])
    if (!box) return Infinity
    return Math.hypot(point.x - box.x - box.width * x, point.y - box.y - box.height * y)
  }).toBeLessThan(3)
}

test('points to the same sentence word and blank across wrapping, resize and reveal', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 375, height: 820 } })
  try {
    await teacher.setViewportSize({ width: 1440, height: 850 })
    const toggle = await start(teacher, child, baseURL, 'SENTENCE_FRAME', 4)
    const board = teacher.locator('.teacher-synced-board')
    const pointer = child.locator('.live-teacher-pointer')
    const word = board.locator('[data-pointer-target^="sentence-text:"]').filter({ hasText: 'wooden' })
    const key = await word.getAttribute('data-pointer-target')
    await word.hover()
    await expect(pointer).toHaveAttribute('data-target', key)
    await expectPosition(pointer, target(child, key))
    await child.setViewportSize({ width: 475, height: 820 })
    await expectPosition(pointer, target(child, key))
    const blank = board.locator('[data-pointer-target="sentence-blank"]')
    await expect(child.locator('.sentence-tile')).toHaveCount(4)
    await blank.hover()
    await expect(pointer).toHaveAttribute('data-target', 'sentence-blank')
    await expectPosition(pointer, target(child, 'sentence-blank'))
    await child.locator('.sentence-tile').first().click()
    await blank.click()
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await expect(child.locator('.sentence-answer')).toBeVisible()
    await expect(pointer).toBeHidden()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await blank.hover()
    await expectPosition(pointer, target(child, 'sentence-blank'))
    await toggle.click()
    await expect(pointer).toBeHidden()
  } finally {
    await child.close()
  }
})

test('keeps picture-word pointing continuous across nested content and card gaps', async ({ page: teacher, browser, baseURL }) => {
  const frames = []
  teacher.on('websocket', socket => socket.on('framesent', ({ payload }) => {
    if (typeof payload === 'string' && payload.startsWith('p ')) frames.push(JSON.parse(payload.slice(2)))
  }))
  const child = await browser.newPage({ viewport: { width: 850, height: 840 } })
  try {
    await teacher.setViewportSize({ width: 1440, height: 850 })
    const toggle = await start(teacher, child, baseURL, 'PICTURE_WORD')
    const board = teacher.locator('.teacher-synced-board')
    const pointer = child.locator('.live-teacher-pointer')
    const teacherImage = board.locator('[data-pointer-target="clue-picture"] img')
    const childImage = target(child, 'clue-picture').locator('img')
    await expect(child.locator('.answer-option-card').first()).toBeEnabled()
    await expect(board.locator('.option-grid')).not.toHaveAttribute('data-preparing', 'true')
    const fitImage = (image, width, offset) => image.evaluate((element, style) => {
      for (const [name, value] of Object.entries(style)) element.style.setProperty(name, value, 'important')
    }, { width: width + 'px', height: '120px', 'object-fit': 'contain', 'object-position': '50% ' + offset + '%' })
    await Promise.all([fitImage(teacherImage, 180, 20), fitImage(childImage, 150, 80)])
    await expect.poll(() => teacherImage.evaluate(image => image.naturalWidth)).toBe(90)
    const clue = await teacherImage.boundingBox()
    const teacherArtHeight = clue.width / 3
    await teacher.mouse.move(clue.x + clue.width * .3,
      clue.y + (clue.height - teacherArtHeight) * .2 + teacherArtHeight * .4)
    await expect(pointer).toHaveAttribute('data-target', 'clue-picture')
    const imageBox = await childImage.boundingBox()
    const childArtHeight = imageBox.width / 3
    const imageY = ((imageBox.height - childArtHeight) * .8 + childArtHeight * .4) / imageBox.height
    await expectPosition(pointer, childImage, .3, imageY)
    expect(frames.some(frame => frame.t === 'art:clue-picture')).toBe(true)
    const options = board.locator('.play-option[data-pointer-target]')
    const first = options.nth(0).locator('[data-pointer-anchor]')
    const second = options.nth(1).locator('[data-pointer-anchor]')
    await expect(second).toBeVisible()
    const a = await first.boundingBox()
    const b = await second.boundingBox()
    const y = a.y + a.height * .48
    await teacher.mouse.move(a.x + a.width * .8, y)
    const aKey = await options.nth(0).getAttribute('data-pointer-target')
    const bKey = await options.nth(1).getAttribute('data-pointer-target')
    const lastMove = key => frames.findLast(frame => frame.t === key && !frame.h && !frame.p)
    await expect(pointer).toHaveAttribute('data-target', aKey)
    const from = lastMove(aKey)
    expect(from.x).toBeCloseTo(.8, 1)
    await expectPosition(pointer, target(child, aKey).locator('[data-pointer-anchor]'), from.x, from.y)
    await teacher.mouse.move((a.x + a.width + b.x) / 2, y, { steps: 12 })
    await expect(pointer).toHaveAttribute('data-target', 'board:options')
    await expect(pointer).toBeVisible()
    await teacher.mouse.move(b.x + b.width * .2, y, { steps: 12 })
    await expect(pointer).toHaveAttribute('data-target', bKey)
    await expect.poll(() => lastMove(bKey)?.x).toBeCloseTo(.2, 1)
    const to = lastMove(bKey)
    await expectPosition(pointer, target(child, bKey).locator('[data-pointer-anchor]'), to.x, to.y)
    const before = frames.length
    await second.evaluate((element, row) => {
      const rect = element.getBoundingClientRect()
      for (let i = 0; i < 100; i++) {
        element.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, clientX: rect.left + rect.width * (.2 + i / 200), clientY: row,
        }))
      }
    }, y)
    await expect.poll(() => lastMove(bKey)?.x).toBeCloseTo(.695, 2)
    await expectPosition(pointer, target(child, bKey).locator('[data-pointer-anchor]'), lastMove(bKey).x, lastMove(bKey).y)
    expect(frames.length - before).toBeLessThanOrEqual(2)
    await teacher.mouse.click(b.x + b.width * .2, y)
    await expect.poll(() => frames.some(frame => frame.p === true)).toBe(true)
    await teacher.getByRole('button', { name: 'Sao chép link' }).hover()
    await expect(pointer).toBeHidden()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    const roomUrl = teacher.url().replace('/teacher/', '/api/rooms/')
    const { prompt } = await (await teacher.request.get(roomUrl)).json()
    const wrongCard = child.locator('.answer-option-card').filter({ hasNotText: prompt }).first()
    await wrongCard.click()
    await expect(teacher.getByText('1/1 bé đã chọn')).toBeVisible()
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await child.setViewportSize({ width: 420, height: 900 })
    for (const page of [teacher, child]) {
      for (const result of ['right', 'wrong']) {
        const option = page.locator('.answer-option-card.tile-' + result)
        await expect(option).toBeVisible()
        const [badge, word] = await Promise.all([
          option.locator('.tile-badge').boundingBox(), option.locator('.choice-word').boundingBox(),
        ])
        expect(badge.y + badge.height).toBeLessThanOrEqual(word.y)
      }
    }
  } finally {
    await child.close()
  }
})

test('the shared listening board updates without screen polling and points to the matching speaker', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 420, height: 900 } })
  try {
    let screenReads = 0
    await teacher.route('**/players/*/screen', route => {
      screenReads++
      return route.abort()
    })
    await teacher.setViewportSize({ width: 1440, height: 900 })
    await start(teacher, child, baseURL, 'LISTEN_PICTURE')
    const board = teacher.locator('.teacher-synced-board')
    const pointer = child.locator('.live-teacher-pointer')
    const speak = board.locator('[data-pointer-target="speaker:prompt"]')
    const speakOnChild = target(child, 'speaker:prompt')
    const rect = await speak.boundingBox()
    await teacher.mouse.move(rect.x + rect.width * .7, rect.y + rect.height * .35)
    await expect(pointer).toHaveAttribute('data-target', 'speaker:prompt')
    await expectPosition(pointer, speakOnChild, .7, .35)
    const childOptions = child.locator('.play-option[data-pointer-target]')
    const teacherOptions = board.locator('.play-option[data-pointer-target]')
    const keys = options => options.evaluateAll(cards => cards.map(card => card.dataset.pointerTarget))
    await expect(childOptions.first().locator('button')).toBeEnabled()
    await expect.poll(() => keys(teacherOptions)).toEqual(await keys(childOptions))
    await childOptions.first().locator('button').click()
    await expect(board.locator('.tile-chosen')).toHaveCount(1)
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await expect(board.locator('.answer-card-copy strong')).toHaveText(await child.locator('.answer-card-copy strong').textContent())
    await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
    await expect(board.locator('.round-progress')).toContainText('Câu 2')
    await expect(child.locator('.round-progress')).toContainText('Câu 2')
    await expect.poll(() => keys(teacherOptions)).toEqual(await keys(childOptions))
    expect(screenReads).toBe(0)
  } finally {
    await child.close()
  }
})

test('two-option true/false cards keep the indicator above the label on a small viewport', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 360, height: 800 } })
  try {
    await start(teacher, child, baseURL, 'TRUE_FALSE', 2)
    const options = child.locator('.answer-option-card')
    await expect(options).toHaveCount(2)
    await options.first().click()
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    const correct = options.filter({ has: child.locator('.tile-badge.right') })
    await expect(correct).toBeVisible()
    const [badge, label] = await Promise.all([
      correct.locator('.tile-badge').boundingBox(), correct.locator('.choice-word').boundingBox(),
    ])
    expect(badge.y + badge.height).toBeLessThanOrEqual(label.y)
  } finally {
    await child.close()
  }
})

import { expect, test } from '@playwright/test'
import { nameChild } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

test('the learning board changes on teacher commands and rewards stay by the mascot', async ({ page: teacher, browser, baseURL }) => {
  const pupil = await browser.newPage({ viewport: { width: 360, height: 760 } })
  try {
    const response = await teacher.request.post('/api/rooms', {
      headers: apiHeaders(baseURL), data: { teacherName: 'Mai', introduceWords: true },
    })
    expect(response.ok()).toBeTruthy()
    const { room } = await response.json()
    expect((await teacher.request.post('/api/rooms/' + room.code + '/settings', {
      headers: apiHeaders(baseURL), data: { showReadingPrompt: false },
    })).ok()).toBeTruthy()
    await teacher.goto('/teacher/' + room.code)
    await pupil.goto(baseURL + '/join/' + room.code)
    await nameChild(pupil, 'An')
    await pupil.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    const board = pupil.locator('.teaching-board')
    const mascot = pupil.locator('.classroom-sidekick')
    await expect(board.getByRole('region', { name: 'Thẻ giới thiệu' })).toBeVisible()
    await expect(board.getByRole('button', { name: 'Nghe từ tiếng Anh' })).toBeEnabled()
    const hud = pupil.locator('.reward-hud')
    await expect(hud.getByText('Thẻ 1/3', { exact: true })).toBeVisible()
    await expect(hud.getByRole('progressbar', { name: 'Tiến độ giới thiệu từ' })).toHaveAttribute('aria-valuenow', '1')
    await expect(board.locator('.intro-count')).toBeHidden()
    await expect(mascot).toContainText('Cùng học từ mới nhé!')
    await teacher.getByRole('button', { name: 'Bỏ qua giới thiệu', exact: true }).click()
    await expect(hud.getByText('Câu 1/3', { exact: true })).toBeVisible()
    const turn = await (await pupil.request.get('/api/rooms/' + room.code)).json()
    const correct = { 'Touch the duck!': 'Vịt', 'Touch the cow!': 'Bò', 'Touch the pig!': 'Heo' }[turn.spokenPrompt]
    await board.getByRole('button', { name: correct, exact: true }).click()
    await expect(mascot).toHaveAttribute('data-reaction', 'waiting')
    await expect(mascot.locator('.classroom-star-award')).toHaveCount(0)
    const originalChoices = await board.locator('.option-grid button').count()
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await expect(board.getByRole('img', { name: correct + ', con đã chọn, đáp án đúng' })).toBeVisible()
    await expect(board.locator('.option-grid .play-option')).toHaveCount(originalChoices)
    await expect(mascot).toHaveAttribute('data-reaction', 'correct')
    await expect(board.getByRole('button', { name: 'Nghe câu đọc', exact: true })).toBeVisible()
    await expect(mascot.locator('.classroom-star-award')).toContainText('+2')
    await expect(pupil.locator('.reward-flight')).toHaveCount(2)
    await expect(pupil.locator('.reward-game strong')).toHaveText('2')
    await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
    await expect(hud.getByText('Câu 2/3', { exact: true })).toBeVisible()
    await expect(hud.getByRole('progressbar', { name: 'Tiến độ trò chơi' })).toHaveAttribute('aria-valuenow', '1')
    await expect(board.locator('.round-progress')).toBeHidden()
    await expect(board.getByRole('button', { name: 'Nghe câu đọc', exact: true })).toBeVisible()
    await expect(board.locator('.option-grid .animal-button').first()).toBeVisible()
    await expect(board.locator('.option-grid .animal-button').first()).toBeDisabled()
    await expect(board.locator('.answer-revealed')).toHaveCount(0)
    await expect(pupil.locator('.reward-pop, .reward-overlay')).toHaveCount(0)
    expect(await pupil.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    await pupil.setViewportSize({ width: 1280, height: 800 })
    const frame = await board.boundingBox()
    const actor = await mascot.boundingBox()
    expect(actor.x).toBeGreaterThanOrEqual(frame.x + frame.width)
    expect(frame.width + actor.width).toBeGreaterThan(1280 * .89)
    expect(frame.width / (frame.width + actor.width)).toBeCloseTo(.73, 2)
    await pupil.reload()
    await expect(pupil.locator('.reward-game strong')).toHaveText('2')
    await expect(mascot.locator('.classroom-star-award')).toHaveCount(0)
  } finally {
    await pupil.close()
  }
})

test('preview stars launch by the mascot and reduced motion preserves the official count', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1050 })
  await page.goto('/lessons?view=games&game=PICTURE_WORD')
  await page.getByRole('button', { name: 'Màn hình cô', exact: true }).click()
  const sample = page.locator('.reward-sandbox')
  await sample.locator('summary').click()
  for (const [count, tier] of [[2, 'spark'], [3, 'warm'], [10, 'super']]) {
    await sample.getByRole('button', { name: 'Combo ×' + count, exact: true }).click()
    await expect(sample.locator('.reward-combo')).toHaveAttribute('data-tier', tier)
  }
  await sample.getByRole('button', { name: 'Combo ×5', exact: true }).click()
  await expect(sample.locator('.reward-combo')).toHaveAttribute('data-tier', 'flaming')
  await expect(sample.locator('.classroom-dialogue')).toContainText('Combo ×5')
  await expect(sample.locator('.classroom-star-award')).toContainText('+4')
  const flights = page.locator('.reward-flight')
  await expect(flights).toHaveCount(4)
  const displacement = await flights.first().evaluate(node => {
    const style = getComputedStyle(node)
    const hud = document.querySelector('.reward-sandbox .reward-game .reward-counter-medal').getBoundingClientRect()
    return Math.hypot(parseFloat(style.left) + parseFloat(style.getPropertyValue('--dx')) - hud.left - hud.width / 2,
      parseFloat(style.top) + parseFloat(style.getPropertyValue('--dy')) - hud.top - hud.height / 2)
  })
  expect(displacement).toBeLessThan(3)
  await expect(sample.locator('.reward-game strong')).toHaveText('13')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await sample.getByRole('button', { name: 'Cô thưởng sao', exact: true }).click()
  await expect(sample.locator('.classroom-sidekick')).toHaveAttribute('data-reaction', 'teacher')
  await expect(sample.locator('.reward-session strong')).toHaveText('1')
  await expect(page.locator('.reward-flight, .reward-pop')).toHaveCount(0)
})

test('student gameplay fits the viewport and keeps the answer card and combo visible', async ({ page: teacher, browser, baseURL }, testInfo) => {
  const pupil = await browser.newPage({ viewport: { width: 390, height: 740 }, hasTouch: true })
  const headers = apiHeaders(baseURL)
  const post = (path, data) => teacher.request.post(path, { headers, data })
  const cards = [['umbrella', 'Chiếc ô', '☂️'], ['apple', 'Quả táo', '🍎'], ['star', 'Ngôi sao', '⭐']]
    .map(([word, meaning, value]) => ({ word, meaning, readPrompt: 'Touch the ' + word + '.', picture: { kind: 'EMOJI', value } }))
  async function checkAndCapture(name) {
    const size = await pupil.evaluate(() => {
      const board = document.querySelector('.teaching-board')
      return { height: innerHeight, width: innerWidth, documentHeight: document.documentElement.scrollHeight,
        documentWidth: document.documentElement.scrollWidth, bottom: board.getBoundingClientRect().bottom,
        overflow: board.scrollHeight - board.clientHeight }
    })
    expect(size.documentHeight).toBeLessThanOrEqual(size.height + 1)
    expect(size.documentWidth).toBeLessThanOrEqual(size.width)
    expect(size.bottom).toBeLessThanOrEqual(size.height)
    expect(size.overflow).toBeLessThanOrEqual(1)
    await pupil.screenshot({ path: testInfo.outputPath(name + '.png'), animations: 'disabled' })
  }
  try {
    expect((await post('/api/teacher-session', {})).ok()).toBe(true)
    const saved = await post('/api/lessons', { name: 'Viewport practice', cards })
    expect(saved.ok()).toBe(true)
    const opened = await post('/api/lessons/' + (await saved.json()).id + '/rooms', {
      teacherName: 'Mai', mode: 'LISTEN_PICTURE', choiceCount: 2, oneToOne: false, introduceWords: false, autoReview: false,
    })
    expect(opened.ok()).toBe(true)
    const { room } = await opened.json()
    const api = '/api/rooms/' + room.code
    await Promise.all([teacher.goto('/teacher/' + room.code), pupil.goto(baseURL + '/join/' + room.code)])
    await nameChild(pupil, 'An')
    await pupil.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    for (let i = 0; i < 2; i++) {
      await expect(pupil.locator('.gameplay-progress')).toHaveText('Câu ' + (i + 1) + '/3')
      const { round, spokenPrompt } = await (await pupil.request.get(api)).json()
      const value = cards.find(card => card.readPrompt === spokenPrompt).picture.value
      const option = round.options.findIndex(id => round.pictures[id].value === value)
      const button = pupil.locator('.option-grid .animal-button').nth(option)
      await expect(button).toBeEnabled()
      if (i === 0) {
        await pupil.setViewportSize({ width: 1280, height: 720 })
        await checkAndCapture('student-desktop')
        await pupil.setViewportSize({ width: 390, height: 740 })
      }
      await button.click()
      await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
      await expect(pupil.getByRole('region', { name: 'Thẻ đáp án' })).toBeVisible()
      if (i === 0) {
        await checkAndCapture('listen-picture')
        await pupil.setViewportSize({ width: 360, height: 640 })
        await checkAndCapture('listen-picture-compact')
        await pupil.setViewportSize({ width: 390, height: 740 })
      }
      if (i === 1) {
        await expect(pupil.locator('.reward-combo[data-visible]')).toHaveText(/Combo ×2/)
        await checkAndCapture('combo')
      }
      await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
    }
  } finally {
    await pupil.close()
  }
})

test('shared results stay centered between the question and options across themes', async ({ page: teacher, browser, baseURL }) => {
  const pupil = await browser.newPage({ reducedMotion: 'reduce' })
  const post = (url, data) => teacher.request.post(url, { headers: apiHeaders(baseURL), data })
  const cards = [['apple', 'Táo', '🍎'], ['pear', 'Lê', '🍐'], ['star', 'Ngôi sao', '⭐']]
    .map(([word, meaning, value]) => ({ word, meaning, picture: { kind: 'EMOJI', value } }))
  try {
    expect((await post('/api/teacher-session', {})).ok()).toBe(true)
    const saved = await post('/api/lessons', { name: 'Aligned classroom feedback', cards })
    expect(saved.ok()).toBe(true)
    const lesson = await saved.json()
    for (const [mode, theme, palette] of [
      ['PICTURE_WORD', 'DEFAULT', 'GARDEN'], ['MEANING_WORD', 'TET', 'TET'], ['TRUE_FALSE', 'MID_AUTUMN', 'MOON'],
      ['PICTURE_WORD', 'HALLOWEEN', 'PUMPKIN'], ['MEANING_WORD', 'CHRISTMAS', 'CHRISTMAS'],
    ]) {
      expect((await post('/api/website-settings/manage/appearance', { theme, palette })).ok()).toBe(true)
      const created = await post('/api/lessons/' + lesson.id + '/rooms', {
        teacherName: 'Mai', mode, choiceCount: theme === 'HALLOWEEN' ? 3 : 2, oneToOne: true, introduceWords: false,
      })
      expect(created.ok(), await created.text()).toBe(true)
      const { room } = await created.json()
      await teacher.setViewportSize({ width: 800, height: 800 })
      await Promise.all([teacher.goto('/teacher/' + room.code), pupil.goto(baseURL + '/join/' + room.code)])
      await nameChild(pupil, 'An')
      await pupil.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
      const api = '/api/rooms/' + room.code + '/commands'
      const started = await post(api, { command: 'START', gameId: room.gameId })
      expect(started.ok()).toBe(true)
      const { round, prompt } = await started.json()
      const teacherBoard = teacher.locator('.teacher-main[data-centered-choice]')
      await expect(teacherBoard.locator('.teacher-synced-board .option-grid')).toBeVisible({ timeout: 9000 })
      await expect(teacherBoard.getByRole('button', { name: 'Nghe thử câu đọc' })).toBeVisible()
      const area = pupil.locator('.play-board')
      const result = area.locator('.round-result')
      const choices = area.locator('.option-grid')
      await pupil.setViewportSize({ width: 360, height: 740 })
      await expect(choices.getByRole('button').first()).toBeEnabled()
      const positions = () => area.evaluate(node => Object.fromEntries(
        ['.round-question', '.round-result', '.option-grid', '.play-board', '.teaching-board', '.classroom-sidekick'].map(selector => {
          const item = document.querySelector(selector)
          const { y, height } = item.getBoundingClientRect()
          return [selector, { y, height }]
        })))
      const optionsOffset = layout => layout['.option-grid'].y - layout['.play-board'].y
      const before = await positions()
      const firstChoice = mode === 'TRUE_FALSE' ? 0 : round.options.findIndex(id => round.labels[id] === prompt)
      const previewChoices = teacherBoard.locator('.teacher-synced-board .option-grid .play-option')
      await expect(previewChoices).toHaveCount(round.options.length)
      await previewChoices.nth(firstChoice).click()
      await expect(choices.locator('.tile-chosen')).toHaveCount(0)
      await choices.getByRole('button').nth(firstChoice).click()
      await expect(choices.locator('.tile-chosen')).toHaveCount(1)
      expect(Math.abs(optionsOffset(await positions()) - optionsOffset(before))).toBeLessThan(2)
      expect((await post(api, { command: 'REVEAL', gameId: room.gameId, roundId: round.roundId, attemptId: round.attemptId })).ok()).toBe(true)
      await expect(result.getByRole('heading')).toBeVisible()
      await expect(teacherBoard.locator('.teacher-synced-board .answer-revealed')).toHaveCount(1)
      const after = await positions()
      expect(after['.teaching-board'].height).toBe(before['.teaching-board'].height)
      expect(Math.abs(optionsOffset(after) - optionsOffset(before)), JSON.stringify({ mode, before, after })).toBeLessThan(2)
      for (const [width, height] of [[360, 740], [1280, 720]]) {
        await pupil.setViewportSize({ width, height })
        await expect(pupil.locator('.room-frame')).toHaveAttribute('data-room-theme', theme)
        const [board, heading, options] = await Promise.all([area, result, choices].map(node => node.boundingBox()))
        expect(Math.abs(heading.x + heading.width / 2 - board.x - board.width / 2)).toBeLessThan(1)
        expect(heading.y + heading.height).toBeLessThan(options.y)
        expect(await pupil.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        const fit = await area.evaluate(node => {
          const box = node.parentElement
          return box.scrollHeight - box.clientHeight
        })
        expect(fit).toBeLessThanOrEqual(1)
      }
      await teacher.setViewportSize({ width: 390, height: 820 })
      expect(await teacher.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      if (theme === 'DEFAULT') {
        await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
        await expect(result.getByRole('heading')).toHaveCount(0)
        await expect(choices.getByRole('button').first()).toBeEnabled()
        const next = await (await teacher.request.get(api.replace('/commands', ''))).json()
        const correctOption = next.round.options.findIndex(id => next.round.labels[id] === next.prompt)
        const nextLayout = await positions()
        await choices.getByRole('button').nth(correctOption).click()
        await expect(choices.locator('.tile-chosen')).toHaveCount(1)
        await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
        await expect(pupil.locator('.reward-combo[data-visible]')).toHaveText(/Combo ×2/)
        const comboLayout = await positions()
        expect(comboLayout['.teaching-board'].height).toBe(nextLayout['.teaching-board'].height)
        expect(Math.abs(optionsOffset(comboLayout) - optionsOffset(nextLayout))).toBeLessThan(2)
      }
    }
  } finally {
    await post('/api/website-settings/manage/reset', { group: 'appearance' })
    await pupil.close()
  }
})

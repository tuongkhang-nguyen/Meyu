import { expect, test } from '@playwright/test'
import { inviteLink, nameChild, openTeacherMenu, expectGameplayInViewport } from './room-entry.js'

const wheelTitle = 'Vòng quay may mắn'
const spinLabel = 'Quay vòng quay'

test('the class shares public wheel feedback and says goodbye when the teacher closes the room', async ({ page: teacher, browser, baseURL }) => {
  const headers = { Origin: baseURL }
  expect((await teacher.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  const meaning = 'Nội dung minh họa dài để các bé dễ hiểu nghĩa của từ vựng trong buổi học.'
  const saved = await teacher.request.post('/api/lessons', { headers, data: { name: 'Wheel challenge', cards: [
    { word: 'kite', meaning, picture: { kind: 'EMOJI', value: '🪁' } },
    { word: 'book', meaning, picture: { kind: 'EMOJI', value: '📘' } },
  ] } })
  expect(saved.status()).toBe(201)
  const { id } = await saved.json()
  const created = await teacher.request.post('/api/lessons/' + id + '/rooms', { headers, data: {
    teacherName: 'Mai', mode: 'LUCKY_WHEEL', choiceCount: 2,
    wheel: { mode: 'WORD_CHALLENGE', permission: 'TEACHER', size: 4, acceptFewer: true, prompt: 'Can you read it?' },
  } })
  expect(created.status(), await created.text()).toBe(201)
  const { room } = await created.json()
  const child = await browser.newPage({ viewport: { width: 375, height: 850 }, reducedMotion: 'reduce' })
  const friend = await browser.newPage({ viewport: { width: 360, height: 740 }, reducedMotion: 'reduce' })
  try {
    await teacher.setViewportSize({ width: 1366, height: 768 })
    await Promise.all([teacher.goto('/teacher/' + room.code), child.goto('/join/' + room.code)])
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await friend.goto('/join/' + room.code)
    await nameChild(friend, 'Bảo')
    await friend.getByRole('button', { name: 'Chọn Gà con', exact: true }).click()
    await teacher.getByRole('button', { name: 'Đổi bài hoặc đổi kiểu chơi' }).click()
    const picker = teacher.getByRole('dialog', { name: 'Chọn trò chơi' })
    await expect(picker.getByRole('combobox', { name: 'Nội dung chơi' })).toHaveCount(0)
    await picker.getByRole('button', { name: 'Hủy', exact: true }).click()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    const teacherPanel = teacher.getByRole('region', { name: 'Thử thách vòng quay' })
    const pupilPanel = child.getByRole('region', { name: 'Thử thách vòng quay' })
    const friendPanel = friend.getByRole('region', { name: 'Thử thách vòng quay' })
    await expect(teacherPanel).toBeVisible()
    await teacher.getByRole('button', { name: 'Chọn An thực hiện lượt' }).click()
    await teacher.getByRole('button', { name: spinLabel }).click()
    await expect(teacherPanel).toHaveAttribute('data-phase', 'CHALLENGE')
    await expect(pupilPanel).toHaveAttribute('data-phase', 'CHALLENGE')
    await expect(teacherPanel.locator('.wheel-selected strong')).toHaveText(await pupilPanel.locator('.wheel-selected strong').textContent())
    await expect(pupilPanel.locator('.wheel-meaning')).toHaveCount(0)
    await expect(friendPanel.locator('.wheel-feedback')).toHaveCount(0)
    await teacher.getByRole('button', { name: 'Bé trả lời đúng' }).click()
    for (const panel of [teacherPanel, pupilPanel, friendPanel]) {
      await expect(panel).toHaveAttribute('data-phase', 'REVIEWED')
      await expect(panel.locator('.wheel-meaning')).toHaveText(meaning)
      await expect(panel.locator('.wheel-feedback')).toHaveText('Well done!')
      expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBeTruthy()
    }
    await friend.reload()
    await expect(friendPanel.locator('.wheel-feedback')).toHaveText('Well done!')
    await openTeacherMenu(teacher)
    await teacher.getByRole('button', { name: 'Đóng phòng', exact: true }).click()
    await teacher.getByRole('dialog').getByRole('button', { name: 'Đóng phòng', exact: true }).click()
    await expect(teacher.getByRole('heading', { name: 'Buổi học đã kết thúc' })).toBeVisible()
    await expect(teacher.locator('.room-farewell .quest-mascot')).toHaveCount(0)
    for (const page of [child, friend]) {
      await expect(page.getByRole('heading', { name: 'See you next time!' })).toBeVisible()
      await expect(page.locator('.room-farewell img[data-loaded]')).toHaveAttribute('src', /waving\.webp$/)
      expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBeTruthy()
    }
    for (const page of [teacher, child, friend]) {
      await page.getByRole('link', { name: 'Về trang chủ' }).click()
      await expect(page).toHaveURL(baseURL + '/')
    }
  } finally {
    await Promise.all([child.close(), friend.close()])
  }
})

async function expectWheelPreparation(scope, { mobile = false, hasName = true } = {}) {
  const settings = scope.locator('.wheel-configuration')
  await expect(settings.locator('.wheel-face')).toBeVisible()
  const layout = await settings.evaluate((element, hasName) => {
    const parent = element.parentElement
    const rect = element.getBoundingClientRect()
    const controls = [...element.querySelectorAll('select, input:not([type="checkbox"])')].map(control => control.getBoundingClientRect())
    const face = element.querySelector('.wheel-face').getBoundingClientRect()
    const name = hasName ? parent.querySelector('input[autocomplete="nickname"]')?.getBoundingClientRect() : null
    return {
      usesFullWidth: Math.abs(rect.width - parent.clientWidth + parseFloat(getComputedStyle(parent).paddingLeft) + parseFloat(getComputedStyle(parent).paddingRight)) < 3,
      controlWidth: Math.min(...controls.map(control => control.width)),
      columns: new Set(controls.slice(0, 4).map(control => Math.round(control.x))).size,
      faceWidth: face.width, faceHeight: face.height,
      nameBelow: !hasName || Boolean(name && name.top >= rect.bottom),
      pageFits: document.documentElement.scrollWidth <= innerWidth,
      formFits: parent.scrollWidth <= parent.clientWidth,
    }
  }, hasName)
  expect(layout).toMatchObject({ usesFullWidth: true, columns: mobile ? 1 : 2, nameBelow: true, pageFits: true, formFits: true })
  expect(layout.controlWidth).toBeGreaterThanOrEqual(mobile ? 180 : 185)
  expect(layout.faceWidth).toBeGreaterThanOrEqual(mobile ? 235 : 280)
  expect(layout.faceHeight).toBeCloseTo(layout.faceWidth, 0)
}

test('picture wheel shares a single result, hides answers and survives reload, reconnect and replay', async ({ page: teacher, browser, baseURL }, testInfo) => {
  test.setTimeout(120_000)
  const headers = { Origin: baseURL }
  expect((await teacher.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  await teacher.goto('/lessons?view=games')
  await teacher.getByRole('link', { name: /^Vòng quay may mắn/ }).click()
  await teacher.getByRole('link', { name: 'Sử dụng trò chơi' }).click()
  const cards = ['kite', 'book', 'star', 'apple'].map((word, i) => ({
    word, meaning: 'Nghĩa riêng ' + i, picture: { kind: 'EMOJI', value: ['🪁', '📘', '⭐', '🍎'][i] },
  }))
  const saved = await teacher.request.post('/api/lessons', { headers, data: { name: 'Wheel words', cards } })
  expect(saved.ok()).toBe(true)
  await teacher.getByRole('link', { name: 'Dùng bài học của tôi' }).click()
  await teacher.getByRole('link', { name: /^Wheel words/ }).click()
  await teacher.getByLabel('Chế độ học').selectOption('PICTURE_CHALLENGE')
  await teacher.getByLabel('Số ô vòng quay').selectOption('4')
  await expect(teacher.getByText('4 từ hợp lệ cho chế độ này.')).toBeVisible()
  await expect(teacher.getByRole('img', { name: 'Vòng quay 4 ô' })).toBeVisible()
  for (const [width, height] of [[1280, 720], [1366, 768], [360, 780]]) {
    await teacher.setViewportSize({ width, height })
    await expectWheelPreparation(teacher, { mobile: width < 500 })
    if (width !== 1366) await teacher.locator('.wheel-preparation').screenshot({ path: testInfo.outputPath(`preparation-${width}.png`) })
  }
  await teacher.setViewportSize({ width: 1280, height: 720 })
  await teacher.getByLabel('Câu hỏi gợi ý').fill('Can you name it?')
  await teacher.getByLabel('Tên giáo viên').fill('Mai')
  await teacher.getByRole('radio', { name: 'Lớp nhiều học sinh' }).check()
  await teacher.getByRole('button', { name: 'Mở phòng', exact: true }).click()
  const invite = await inviteLink(teacher)
  const api = invite.replace('/join/', '/api/rooms/')
  const aContext = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })
  const a = await aContext.newPage()
  const b = await browser.newPage({ viewport: { width: 768, height: 850 } })
  const snapshots = []
  let connections = 0
  a.on('websocket', ws => {
    if (!ws.url().includes('/ws/rooms/')) return
    connections++
    ws.on('framereceived', frame => {
      try { snapshots.push(JSON.parse(frame.payload)) } catch {}
    })
  })
  const get = async page => (await page.request.get(api)).json()
  try {
    for (const [page, name, avatar] of [[a, 'An', 'Thỏ'], [b, 'Bảo', 'Gà con']]) {
      await page.goto(invite)
      await nameChild(page, name)
      await page.getByRole('button', { name: 'Chọn ' + avatar, exact: true }).click()
    }
    for (const page of [teacher, a, b]) await expect(page.locator('.upcoming-game')).toContainText('Vòng quay may mắn')
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(a.locator('.classroom-sidekick')).toHaveAttribute('data-reaction', 'wheel-assign')
    const rosterRow = teacher.locator('.roster[data-wheel] li').first()
    await expect(rosterRow.locator('.wheel-roster-stars')).toBeVisible()
    const [identity, actions] = await Promise.all(['.roster-player', '.roster-row-actions'].map(part => rosterRow.locator(part).boundingBox()))
    expect(actions.y).toBeGreaterThanOrEqual(identity.y + identity.height - 1)
    await expect(a.getByRole('button', { name: spinLabel })).toBeVisible()
    await expect(a.getByRole('button', { name: spinLabel })).toBeDisabled()
    await expect(b.getByRole('button', { name: spinLabel })).toBeDisabled()
    await expect(a.getByText('Wait for your turn!')).toBeVisible()
    await expectGameplayInViewport(a)
    await expect(a.locator('.gameplay-progress')).toContainText('Lượt 1/4')
    await expect(a.locator('.gameplay-progress').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
    await expect(a.locator('.wheel-heading > span')).toBeHidden()
    const ready = await get(teacher)
    const body = { gameId: ready.room.gameId, roundId: ready.round.roundId, attemptId: ready.round.attemptId }
    const post = (page, action, fields) => page.request.post(api + '/wheel', { headers, data: { ...body, action, ...fields } })
    expect(ready.round.wheel.pupil ?? null).toBeNull()
    expect((await post(teacher, 'SPIN')).status()).toBe(409)
    expect((await post(b, 'SPIN')).status()).toBe(403)
    expect((await post(a, 'SPIN')).status()).toBe(403)
    expect((await post(a, 'UNLOCK_SPIN')).status()).toBe(403)
    const assign = name => teacher.getByRole('button', { name: `Chọn ${name} thực hiện lượt`, exact: true }).click()
    await assign('An')
    await a.reload()
    await expect(a.getByText('Wait for your teacher!')).toBeVisible()
    await expect(a.locator('.classroom-sidekick')).toHaveAttribute('data-reaction', 'wheel-await')
    await teacher.getByRole('button', { name: 'Cho phép An quay' }).click()
    await expect(a.getByRole('button', { name: spinLabel })).toBeEnabled()
    await assign('Bảo')
    await expect(b.getByRole('button', { name: spinLabel })).toBeDisabled()
    await expect(a.getByRole('button', { name: spinLabel })).toBeDisabled()
    expect((await post(teacher, 'UNLOCK_SPIN', { playerId: ready.players.find(player => player.name === 'An').id })).status()).toBe(409)
    await teacher.getByRole('button', { name: 'Cho phép Bảo quay' }).click()
    await expect(b.getByRole('button', { name: spinLabel })).toBeEnabled()
    const oldControl = (await get(b)).round.wheel.controlId
    await teacher.getByRole('button', { name: 'Khóa quyền quay' }).click()
    await expect(b.getByRole('button', { name: spinLabel })).toBeDisabled()
    await teacher.getByRole('button', { name: 'Cho phép Bảo quay' }).click()
    await b.reload()
    await expect(b.getByRole('button', { name: spinLabel })).toBeEnabled()
    await expect(b.locator('[data-pulse]')).toHaveCount(0)
    expect((await post(b, 'SPIN', { controlId: oldControl })).status()).toBe(409)
    const controlId = (await get(b)).round.wheel.controlId
    expect(controlId).not.toBe(oldControl)
    await b.setViewportSize({ width: 1280, height: 720 })
    const board = b.locator('.teaching-board')
    const wheelSize = () => board.evaluate(node => ({ width: node.clientWidth, height: node.clientHeight,
      scrollX: node.scrollWidth - node.clientWidth, scrollY: node.scrollHeight - node.clientHeight }))
    const readySize = await wheelSize()
    expect(readySize.scrollX).toBe(0)
    expect(readySize.scrollY).toBe(0)
    const results = await Promise.all([post(teacher, 'SPIN', { controlId }), post(b, 'SPIN', { controlId })])
    await expect(b.locator('.wheel-rim-animation')).toBeVisible()
    expect(await wheelSize()).toEqual(readySize)
    expect(results.map(result => result.status()).sort()).toEqual([200, 409])
    const first = (await get(teacher)).round.wheel
    const second = (await get(b)).round.wheel
    expect(second.pupilSpinUnlocked).toBe(false)
    expect(second.spin).toEqual(first.spin)
    expect((await post(teacher, 'ASSIGN', { playerId: ready.players.find(player => player.name === 'An').id })).status()).toBe(409)
    expect(second.wheelId).toBe(first.wheelId)
    expect(first.spin.targetId).toBe(first.segments[first.spin.index].id)
    expect(second.answer ?? null).toBeNull()
    expect(second.segments.every(segment => !segment.word && segment.picture)).toBe(true)
    expect((await post(teacher, 'ASSESS', { mark: 'CORRECT' })).status()).toBe(409)
    const throttled = await aContext.newCDPSession(a)
    await throttled.send('Emulation.setCPUThrottlingRate', { rate: 2 })
    await a.reload()
    await expect(a.getByRole('img', { name: 'Vòng quay 4 ô' })).toBeVisible()
    const received = (await get(a)).round.wheel
    expect(received.spin.id).toBe(first.spin.id)
    expect(received.answer ?? null).toBeNull()
    const otherTab = await a.context().newPage()
    await otherTab.bringToFront()
    await expect(teacher.getByRole('button', { name: 'Bé trả lời đúng' })).toBeVisible()
    await a.bringToFront()
    await otherTab.close()
    await throttled.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await throttled.detach()
    await expect(a.getByText('Can you name it?', { exact: true })).toBeVisible()
    const wheelFrames = snapshots.filter(view => view.round?.wheel?.spin)
    expect(wheelFrames.length).toBeGreaterThan(0)
    expect(wheelFrames.every(view =>
      view.round.wheel.answer == null && view.round.wheel.segments.every(segment => segment.word == null))).toBe(true)
    const disc = a.locator('.wheel-disc')
    await expect(disc.locator('path[data-selected]')).toHaveCount(1)
    const angle = 360 * 5 - (first.spin.index + .5) * 360 / 4
    await expect(disc).toHaveAttribute('style', new RegExp('rotate\\(' + angle + 'deg\\)'))
    expect(await disc.locator('path[data-selected]').evaluate(path => {
      const { left, width, bottom } = path.closest('.wheel-face').querySelector('.wheel-pointer').getBoundingClientRect()
      const point = new DOMPoint(left + width / 2, bottom).matrixTransform(path.getScreenCTM().inverse())
      return path.isPointInFill(point)
    })).toBe(true)
    expect(await a.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    await a.locator('.wheel-workspace').screenshot({ path: testInfo.outputPath('lucky-wheel-mobile.png') })
    const previous = connections
    await a.context().setOffline(true)
    await a.context().setOffline(false)
    await expect.poll(() => connections).toBeGreaterThan(previous)
    expect((await get(a)).round.wheel.spin).toEqual(first.spin)
    await b.context().setOffline(true)
    const monitor = a
    await expect(monitor.locator('.wheel-face')).toBeVisible()
    await expect(monitor.getByText('Can you name it?', { exact: true })).toBeVisible()
    await teacher.getByRole('button', { name: 'Bé trả lời đúng' }).click()
    await b.context().setOffline(false)
    await expect(b.locator('.classroom-sidekick')).toHaveAttribute('data-reaction', 'wheel-correct')
    await expect(b.locator('.gameplay-progress').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
    await expect(b.getByText(first.answer.word, { exact: true })).toBeVisible()
    await expect(b.getByText(first.answer.meaning, { exact: true })).toBeVisible()
    await expect(b.locator('.wheel-rim-animation')).toHaveCount(0)
    expect(await wheelSize()).toEqual(readySize)
    await expect(a.locator('.classroom-sidekick')).toHaveAttribute('data-reaction', 'wheel-peer')
    await expect(a.getByText(first.answer.meaning, { exact: true })).toBeVisible()
    await expect(teacher.getByText('Đã luyện tập 1/4 từ')).toBeVisible()
    await expect(teacher.getByText('Đã quay 1/4 từ')).toBeVisible()
    await expect(teacher.getByText('Đã đánh giá 1 lượt')).toBeVisible()
    expect((await post(teacher, 'ASSESS', { mark: 'INCORRECT' })).status()).toBe(409)
    for (let remaining = 3; remaining > 0; remaining--) {
      await teacher.getByRole('button', { name: 'Lượt tiếp theo', exact: true }).click()
      if (remaining === 3) expect((await post(teacher, 'SPIN')).status()).toBe(409)
      await expect(a.getByText('Wait for your turn!')).toBeVisible()
      expect((await get(teacher)).round.wheel.pupil ?? null).toBeNull()
      await assign('An')
      await teacher.getByRole('button', { name: 'Bỏ qua lượt', exact: true }).click()
    }
    await teacher.getByRole('button', { name: 'Kết thúc trò chơi' }).click()
    const finished = (await get(teacher)).report.wheel
    expect(finished.counts).toEqual({ correct: 1, incorrect: 0, completed: 0, skipped: 3 })
    expect(finished.pupils.find(result => result.pupil.name === 'Bảo').counts.correct).toBe(1)
    expect((await get(a)).result.wheel.counts.correct).toBe(0)
    await teacher.getByRole('button', { name: 'Chơi lại', exact: true }).click()
    await expect(teacher.getByRole('img', { name: 'Vòng quay 4 ô' }).first()).toBeVisible()
    const replay = await get(teacher)
    expect(replay.room.gameId).not.toBe(ready.room.gameId)
    expect(replay.round.wheel.wheelId).not.toBe(first.wheelId)
    expect(replay.round.wheel.spin ?? null).toBeNull()
    expect(replay.round.wheel.pupil ?? null).toBeNull()
    expect(replay.round.wheel.progress.practicedWords).toBe(0)
    await (await openTeacherMenu(teacher)).getByRole('button', { name: 'Dừng trò chơi' }).click()
    await teacher.getByRole('dialog', { name: 'Dừng trò chơi?' }).getByRole('button', { name: 'Dừng và về phòng chờ' }).click()
    await expect(teacher.getByRole('button', { name: 'Bắt đầu', exact: true })).toBeVisible()
    const stopped = await get(teacher)
    expect(stopped.room.state).toBe('LOBBY')
    expect(stopped.room.code).toBe(ready.room.code)
    expect(stopped.pastGames.some(game => game.gameId === ready.room.gameId)).toBe(true)
    await expect.poll(async () => (await get(b)).room.state).toBe('LOBBY')
  } finally { await Promise.all([aContext.close(), b.close()]) }
})

test('the wheel keeps long labels and extreme image ratios inside sectors from two to twelve slots', async ({ page, baseURL }, testInfo) => {
  test.setTimeout(90_000)
  const headers = { Origin: baseURL }
  expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  await page.goto('/')
  const pictures = []
  for (const [width, height] of [[240, 32], [32, 240]]) {
    const encoded = await page.evaluate(([width, height]) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d').fillRect(0, 0, width, height)
      return canvas.toDataURL().split(',')[1]
    }, [width, height])
    const response = await page.request.post('/api/lessons/images', { headers, multipart: {
      image: { name: 'wheel.png', mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64') },
    } })
    expect(response.ok()).toBe(true)
    pictures.push(await response.json())
  }
  const cards = ['extraordinary long vocabulary umbrella', 'hippopotamus', 'butterfly', 'book', 'clock', 'ruler',
    'bag', 'apple', 'star', 'fish', 'bicycle', 'ball'].map((word, index) => ({ word, picture: pictures[index % 2] }))
  for (const count of [12, 2]) {
    const response = await page.request.post('/api/lessons', { headers, data: { name: `Wheel art ${count}`, cards: cards.slice(0, count) } })
    expect(response.ok()).toBe(true)
    const { id } = await response.json()
    await page.goto(`/lessons?view=study&game=LUCKY_WHEEL&source=lessons&saved=${id}&configure=1`)
    const options = page.locator('.wheel-configuration')
    const face = options.locator('.wheel-face')
    for (const [width, height] of [[1440, 900], [360, 760]]) {
      await page.setViewportSize({ width, height })
      for (const mode of ['PICTURE_CHALLENGE', 'WORD_CHALLENGE', 'FLASHCARD_REVIEW']) {
        await options.getByLabel('Chế độ học').selectOption(mode)
        for (const size of count === 2 ? [4] : [4, 6, 8, 10, 12]) {
          await options.getByLabel('Số ô vòng quay').selectOption(String(size))
          await expect(face.locator('.wheel-segment')).toHaveCount(Math.min(size, count))
          const layout = await face.evaluate(element => {
            const svg = element.querySelector('.wheel-disc > svg')
            const inverse = svg.getScreenCTM().inverse()
            const paths = [...svg.querySelectorAll(':scope > path')]
            const insideSectors = [...element.querySelectorAll('.wheel-segment')].every((label, index) => {
              return [label, ...label.querySelectorAll('.wheel-segment-word, .wheel-segment-picture, img')].every(part => {
                const { left, top, right, bottom } = part.getBoundingClientRect()
                return [[left, top], [left, bottom], [right, top], [right, bottom]].every(([x, y]) =>
                  paths[index].isPointInFill(new DOMPoint(x, y).matrixTransform(inverse)))
              })
            })
            const minimumFont = Math.min(...[...element.querySelectorAll('.wheel-segment-word')].map(label => parseFloat(getComputedStyle(label).fontSize)))
            const imagesContained = [...element.querySelectorAll('.wheel-segment img')].every(image => getComputedStyle(image).objectFit === 'contain')
            return { insideSectors, fontReadable: minimumFont >= 12, imagesContained, pageFits: document.documentElement.scrollWidth <= innerWidth }
          })
          expect(layout).toEqual({ insideSectors: true, fontReadable: true, imagesContained: true, pageFits: true })
        }
      }
      if (count === 12) await face.screenshot({ path: testInfo.outputPath(`wheel-dense-${width}.png`) })
    }
  }
})

test('wheel can switch from word challenge to flashcard review in the same room', async ({ page: teacher, browser, baseURL }, testInfo) => {
  test.setTimeout(120_000)
  const headers = { Origin: baseURL }
  expect((await teacher.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  const row = (fields, lessons = []) => ({ fields, lessons })
  const words = ['rabbit', 'cow', 'duck', 'pig']
  await teacher.goto('/')
  const png = await teacher.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 180
    canvas.height = 100
    const paint = canvas.getContext('2d')
    paint.fillStyle = '#59499b'
    paint.fillRect(12, 10, 155, 80)
    return canvas.toDataURL().split(',')[1]
  })
  const uploaded = await teacher.request.post('/api/curricula/images', { headers, multipart: {
    name: 'Picture vocabulary', image: { name: 'word.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
  } })
  expect(uploaded.status()).toBe(201)
  const { key } = await uploaded.json()
  const book = await teacher.request.post('/api/curricula', { headers, data: { revision: 0,
    info: row({ curriculum_code: 'wheel-course', title: 'Wheel curriculum' }),
    tables: {
      Units: [row({ unit_code: 'wheel-unit', title: 'Wheel unit', unit_type: 'STANDARD', sort_order: '1' })],
      Lessons: [row({ lesson_code: 'wheel-words', unit_code: 'wheel-unit', title: 'Wheel words', lesson_type: 'WORDS', sort_order: '1' })],
      Vocabulary: words.map(word => row({ vocabulary_code: word, word, meaning: 'nghĩa ' + word, image_key: key }, ['wheel-words'])),
    },
  } })
  expect(book.ok()).toBe(true)
  await teacher.goto('/')
  await teacher.getByRole('link', { name: 'Bắt đầu buổi học', exact: true }).click()
  await teacher.getByRole('link', { name: 'Học theo giáo trình' }).click()
  await teacher.getByRole('link', { name: /^Wheel curriculum/ }).click()
  await teacher.getByRole('link', { name: /^Wheel unit/ }).click()
  await teacher.getByRole('button', { name: 'Chọn trò chơi', exact: true }).click()
  await teacher.getByRole('combobox', { name: 'Kiểu chơi' }).selectOption('LUCKY_WHEEL')
  await teacher.getByLabel('Ai được quay').selectOption('TEACHER')
  await teacher.getByLabel('Số ô vòng quay').selectOption('4')
  await expectWheelPreparation(teacher)
  await teacher.getByLabel('Cho phép lặp từ').check()
  await teacher.getByLabel('Số lượt chơi').fill('1')
  await expect(teacher.getByText('Dự kiến luyện 1/4 từ.', { exact: false })).toBeVisible()
  await teacher.getByLabel('Tên giáo viên').fill('Mai')
  await teacher.getByRole('radio', { name: 'Một cô – một bé' }).check()
  await teacher.getByRole('button', { name: 'Mở phòng', exact: true }).click()
  const invite = await inviteLink(teacher)
  const api = invite.replace('/join/', '/api/rooms/')
  const child = await browser.newPage({ reducedMotion: 'reduce' })
  try {
    await child.goto(invite)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(child.getByRole('img', { name: 'Vòng quay 4 ô' })).toBeVisible()
    const solo = await (await teacher.request.get(api)).json()
    expect(solo.room.capacity).toBe(1)
    expect(solo.round.wheel.pupil.name).toBe('An')
    expect(solo.round.wheel.pupilSpinUnlocked).toBe(false)
    await expect(child.getByRole('button', { name: spinLabel })).toBeDisabled()
    await teacher.getByRole('button', { name: spinLabel }).click()
    await expect(child.getByText('Can you read it?', { exact: true })).toBeVisible()
    await expect(child.locator('.wheel-selected img')).toHaveCount(0)
    const pending = (await (await child.request.get(api)).json()).round.wheel
    expect(pending.segments.every(segment => segment.word && !segment.picture)).toBe(true)
    expect(pending.answer ?? null).toBeNull()
    await teacher.getByRole('button', { name: 'Bé trả lời sai' }).click()
    await expect(child.getByText('Nice try!', { exact: false })).toBeVisible()
    const revealed = (await (await child.request.get(api)).json()).round.wheel.answer
    await expect(child.locator('.wheel-selected img')).toHaveJSProperty('naturalWidth', 180)
    await expect(child.getByText(revealed.meaning, { exact: true })).toBeVisible()
    await child.reload()
    await expect(child.locator('.wheel-selected img')).toBeVisible()
    await expect(child.getByText(revealed.meaning, { exact: true })).toBeVisible()
    await teacher.getByRole('button', { name: 'Kết thúc trò chơi' }).click()
    const photo = { kind: 'EMOJI', value: '🎨' }
    const newLesson = await teacher.request.post('/api/lessons', { headers, data: {
      name: 'Flashcard wheel', cards: [{ word: 'paint', picture: photo }, { word: 'book', picture: { kind: 'EMOJI', value: '📘' } }],
    } })
    expect(newLesson.ok()).toBe(true)
    await teacher.getByRole('button', { name: 'Về phòng chờ', exact: true }).click()
    await teacher.getByRole('button', { name: 'Đổi bài hoặc đổi kiểu chơi', exact: true }).click()
    const dialog = teacher.getByRole('dialog', { name: 'Chọn trò chơi' })
    await dialog.getByText('Đổi bài học', { exact: true }).click()
    await dialog.getByRole('button', { name: 'Flashcard wheel', exact: true }).click()
    await dialog.getByLabel('Chế độ học').selectOption('FLASHCARD_REVIEW')
    await dialog.getByLabel('Ai được quay').selectOption('PUPIL')
    await dialog.getByLabel('Dùng 2 ô trên vòng quay').check()
    await expectWheelPreparation(dialog, { hasName: false })
    await dialog.getByRole('button', { name: 'Áp dụng thay đổi' }).click()
    await expect(dialog).toBeHidden()
    await expect(child).toHaveURL(invite)
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(teacher.getByRole('heading', { name: wheelTitle })).toBeVisible()
    const boxes = [[1280, 720], [1366, 768], [1440, 900], [1920, 1080], [768, 830], [360, 760], [740, 360]]
    for (const [width, height] of boxes) {
      await teacher.setViewportSize({ width, height })
      await child.setViewportSize({ width, height })
      for (const page of [teacher, child]) {
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        const wheel = page.locator('.wheel-stage .wheel-face')
        const box = await wheel.boundingBox()
        expect(box.width).toBeCloseTo(box.height, 0)
        expect(box.width).toBeGreaterThanOrEqual(width >= 1280 ? 480 : 160)
        expect(box.x + box.width).toBeLessThanOrEqual(width)
        await expect(wheel.locator('.wheel-rim circle')).toHaveCount(24)
        if (width >= 1280) {
          await page.evaluate(() => window.scrollTo(0, 0))
          const controls = await page.locator(page === teacher ? '.wheel-actions' : '.wheel-challenge').boundingBox()
          expect(Math.round(controls.y + controls.height)).toBeLessThanOrEqual(height)
        }
      }
    }
    await teacher.setViewportSize({ width: 1280, height: 720 })
    await child.setViewportSize({ width: 1280, height: 720 })
    await expect(teacher.locator('#classroom-sidebar')).toBeVisible()
    await expect(teacher.locator('.wheel-stage .wheel-face')).toBeInViewport()
    await expect(teacher.getByRole('button', { name: spinLabel })).toHaveCount(0)
    await expect(child.getByRole('button', { name: spinLabel })).toBeDisabled()
    const monitor = child
    await expect(monitor.getByText('Wait for your teacher!')).toBeVisible()
    await expect(teacher.locator('.wheel-sound')).toHaveCount(0)
    await teacher.getByRole('button', { name: 'Cho phép An quay' }).click()
    await expect(monitor.getByText('Spin the wheel!')).toBeVisible()
    await child.getByRole('button', { name: spinLabel }).click()
    const assess = teacher.getByRole('button', { name: 'Hoàn thành lượt' })
    await expect(assess).toBeVisible()
    for (const [width, height] of [[1280, 720], [1366, 768]]) {
      await teacher.setViewportSize({ width, height })
      await teacher.evaluate(() => window.scrollTo(0, 0))
      const box = await assess.boundingBox()
      expect(box.y + box.height).toBeLessThanOrEqual(height)
    }
    await assess.click()
    await expect(child.getByText('Great work!', { exact: false })).toBeVisible()
    await teacher.locator('.wheel-workspace').screenshot({ path: testInfo.outputPath('lucky-wheel-teacher.png') })
  } finally { await child.close() }
})

test('the library and lesson editor share the full-width wheel preparation', async ({ page, baseURL }) => {
  const headers = { Origin: baseURL }
  expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  const response = await page.request.post('/api/lessons', { headers, data: {
    name: 'Wheel layout lesson', cards: ['pen', 'folder', 'book', 'bag'].map(word => ({ word })),
  } })
  expect(response.ok()).toBe(true)
  const { id } = await response.json()
  await page.goto('/lessons')
  const lesson = page.locator('li').filter({ has: page.getByRole('link', { name: 'Mở bài Wheel layout lesson' }) })
  await lesson.getByRole('button', { name: 'Tạo phòng' }).click()
  await lesson.getByRole('combobox', { name: 'Kiểu chơi' }).selectOption('LUCKY_WHEEL')
  await lesson.getByLabel('Số ô vòng quay').selectOption('4')
  await expectWheelPreparation(lesson)
  await page.goto('/lessons/' + id + '?mode=LUCKY_WHEEL')
  const gameSettings = page.locator('.vocabulary-panel').filter({ has: page.locator('.wheel-configuration') })
  await gameSettings.getByLabel('Số ô vòng quay').selectOption('4')
  await expectWheelPreparation(gameSettings, { hasName: false })
  await page.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Đặt tên giáo viên' })
  await expectWheelPreparation(dialog)
  await page.setViewportSize({ width: 360, height: 780 })
  await expectWheelPreparation(dialog, { mobile: true })
})

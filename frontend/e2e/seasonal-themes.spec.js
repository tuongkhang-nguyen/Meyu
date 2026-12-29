import { expect, test } from '@playwright/test'
import { nameChild } from './room-entry.js'
import { apiHeaders, generationPost } from './storage-generation.js'

const manage = '/api/website-settings/manage'
const appearance = manage + '/appearance'

test('the teacher previews and applies a season while open rooms keep their original look', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })
  let sockets = 0
  child.on('websocket', socket => { if (socket.url().includes('/ws/rooms/')) sockets++ })
  const headers = apiHeaders(baseURL)
  const post = generationPost(teacher.request, baseURL)
  try {
    await teacher.setViewportSize({ width: 800, height: 850 })
    await teacher.goto('/website-settings')
    const theme = teacher.getByRole('tabpanel', { name: 'Giao diện' })
    const preview = theme.locator('.theme-preview')
    const current = teacher.locator('.website-settings-footer').getByRole('status')
    const cards = theme.getByRole('group', { name: 'Chủ đề giao diện' })
    const select = name => cards.getByRole('button', { name: new RegExp('^' + name) }).click()
    const apply = teacher.getByRole('button', { name: 'Lưu thay đổi' })
    await expect(preview).toBeVisible()
    await expect(cards.getByRole('button', { name: /Mặc định.*Đang sử dụng/ })).toBeVisible()
    const initial = await (await teacher.request.get(manage)).json()
    const brand = await post(manage + '/details', {
      name: 'Phòng học của Mai', welcome: initial.branding.welcome,
    })
    expect(brand.ok()).toBe(true)
    await teacher.reload()

    const motifSet = preview.locator('.theme-motifs')
    for (const [name, id, art, motif] of [
      ['Tết', 'TET', 'tet', 'apricot'], ['Trung Thu', 'MID_AUTUMN', 'mid-autumn', 'lantern'],
      ['Halloween dễ thương', 'HALLOWEEN', 'halloween', 'pumpkin'],
      ['Giáng sinh', 'CHRISTMAS', 'christmas', 'tree'], ['Mặc định', 'DEFAULT', 'classroom-theme'],
    ]) {
      await select(name)
      await expect(preview).toHaveAttribute('data-room-theme', id)
      const cardArt = cards.locator('.theme-choice[aria-pressed="true"] img')
      await expect(cardArt).toHaveAttribute('src', '/art/' + art + '.svg')
      expect(await cardArt.evaluate(img => img.decode().then(() => img.naturalWidth))).toBeGreaterThan(0)
      await expect(motifSet.locator('use')).toHaveCount(motif ? 3 : 0)
      if (motif) await expect(motifSet.locator('use').first()).toHaveAttribute('href', '/art/theme-motifs.svg#' + motif)
      for (const [screen, samples] of [['Đang chơi', 2], ['Màn hình cô', 1]]) {
      await theme.getByRole('button', { name: screen, exact: true }).click()
      const ratios = await preview.locator('.primary, .website-correct, .website-incorrect').evaluateAll(elements => {
        const luminance = value => {
          const channels = value.match(/[\d.]+/g).slice(0, 3).map(Number)
          return channels.reduce((sum, channel, index) => {
            const x = channel / 255
            return sum + [0.2126, 0.7152, 0.0722][index] * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
          }, 0)
        }
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        const asRgb = color => { ctx.fillStyle = color; ctx.clearRect(0, 0, 1, 1); ctx.fillRect(0, 0, 1, 1); return Array.from(ctx.getImageData(0, 0, 1, 1).data).join(',') }
        return elements.map(el => {
          const style = getComputedStyle(el)
          const fill = style.backgroundColor === 'rgba(0, 0, 0, 0)' ? getComputedStyle(el.closest('.theme-preview-board')).backgroundColor : style.backgroundColor
          const colors = [luminance(asRgb(style.color)), luminance(asRgb(fill))]
          return (Math.max(...colors) + .05) / (Math.min(...colors) + .05)
        })
      })
      expect(ratios).toHaveLength(samples)
      expect(ratios.every(ratio => ratio >= 4.5)).toBe(true)
      }
    }

    await select('Trung Thu')
    const purple = theme.getByRole('button', { name: 'Tím oải hương', exact: true })
    await purple.click()
    await select('Trung Thu')
    await expect(purple).toHaveAttribute('aria-pressed', 'true')
    await expect(current).toHaveText('Chưa lưu')
    await theme.getByRole('button', { name: 'Màu mặc định của chủ đề', exact: true }).click()
    await expect(preview).toHaveAttribute('data-website-palette', 'MOON')
    await purple.click()
    await teacher.setViewportSize({ width: 360, height: 740 })
    await expect(preview.getByText('umbrella')).toBeVisible()
    await theme.getByRole('button', { name: 'Phòng chờ', exact: true }).click()
    await expect(preview.getByText('Chào mừng bé!')).toBeVisible()
    await expect(preview.getByText('Phòng học của Mai')).toBeVisible()
    expect(await teacher.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    await teacher.route('**/manage/appearance', route => route.fulfill({ status: 500, json: { code: 'STORAGE_ERROR' } }), { times: 1 })
    await apply.click()
    await expect(teacher.getByRole('alert')).toBeVisible()
    await expect(purple).toHaveAttribute('aria-pressed', 'true')
    await expect(apply).toBeDisabled()
    await teacher.getByRole('button', { name: 'Kiểm tra lại' }).click()
    await expect(current).toHaveText('Thay đổi chưa được lưu. Cô có thể lưu lại.')
    await expect(purple).toHaveAttribute('aria-pressed', 'true')
    await apply.click()
    await expect(current).toHaveText('Đã lưu thay đổi')
    await select('Halloween dễ thương')
    await teacher.getByRole('button', { name: 'Hủy thay đổi', exact: true }).click()
    await expect(purple).toHaveAttribute('aria-pressed', 'true')
    await teacher.reload()
    await expect(cards.getByRole('button', { name: /Trung Thu.*Đang sử dụng/ })).toBeVisible()

    const lesson = await (await post('/api/lessons', { name: 'Rainy day', cards: [
      { word: 'umbrella', picture: { kind: 'EMOJI', value: '☂️' } }, { word: 'rainbow', picture: { kind: 'EMOJI', value: '🌈' } },
    ] })).json()
    async function openRoom() {
      const result = await post('/api/lessons/' + lesson.id + '/rooms', { teacherName: 'Mai', mode: 'LISTEN_PICTURE', choiceCount: 2, oneToOne: true, introduceWords: true })
      expect(result.status()).toBe(201)
      return (await result.json()).room.code
    }
    const old = await openRoom()
    const room = child.locator('.room-frame')
    await child.goto(baseURL + '/join/' + old)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).tap()
    await expect(child.locator('.lobby-profile')).toContainText('An')
    await expect(room).toHaveAttribute('data-website-palette', 'BLOSSOM')
    const childHeaderMotifs = room.locator('.child-topbar .theme-motifs')
    await expect(childHeaderMotifs.locator('use')).toHaveCount(3)
    await expect.poll(() => childHeaderMotifs.locator('use').first().evaluate(use => use.getBBox().width)).toBeGreaterThan(0)
    await expect(childHeaderMotifs).toHaveCSS('pointer-events', 'none')
    await expect(room.locator('.student-waiting .theme-room use')).toHaveCount(3)
    const sprite = await child.request.get(baseURL + '/art/theme-motifs.svg')
    expect(sprite.ok()).toBe(true)
    expect(await sprite.text()).toContain('id="lantern"')
    expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    expect((await child.request.post(baseURL + appearance, { headers, data: { theme: 'TET', palette: 'TET' } })).status()).toBe(403)
    await teacher.setViewportSize({ width: 800, height: 850 })
    await teacher.goto('/teacher/' + old)
    await expect(teacher.locator('.teacher-page')).toHaveAttribute('data-room-theme', 'MID_AUTUMN')
    await expect(teacher.locator('.room-decoration')).toHaveCount(0)
    const teacherMotifs = teacher.locator('.teacher-top .theme-motifs')
    await expect(teacherMotifs.locator('use')).toHaveCount(3)
    await expect(teacherMotifs).toHaveCSS('pointer-events', 'none')
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(child.getByRole('region', { name: 'Thẻ giới thiệu' })).toBeVisible()
    await expect(child.locator('.room-scene')).toHaveCount(0)
    await expect(childHeaderMotifs.locator('use').first()).toHaveAttribute('href', '/art/theme-motifs.svg#lantern')
    await teacher.getByRole('button', { name: 'Thẻ tiếp theo', exact: true }).click()
    await teacher.getByRole('button', { name: 'Vào chơi', exact: true }).click()
    const tile = child.locator('.option-grid button').first()
    await tile.tap()
    await expect(child.locator('.classroom-sidekick')).toHaveAttribute('data-reaction', 'waiting')

    await teacher.goto('/website-settings')
    const existingSockets = sockets
    await select('Giáng sinh')
    await teacher.getByLabel('Giảm hiệu ứng chuyển động').check()
    await apply.click()
    await expect(current).toHaveText('Đã lưu thay đổi')
    await expect(child.locator('.classroom-sidekick')).toHaveAttribute('data-reaction', 'waiting')
    expect(sockets).toBe(existingSockets)
    const next = await openRoom()
    await child.reload()
    await expect(room).toHaveAttribute('data-room-theme', 'MID_AUTUMN')
    await expect(room).not.toHaveAttribute('data-reduce-motion')
    await expect(child.locator('.room-scene')).toHaveCount(0)
    await expect(child.locator('.classroom-sidekick')).toHaveAttribute('data-reaction', 'waiting')
    await expect(child.locator('.answer-revealed')).toHaveCount(0)
    await teacher.goto('/teacher/' + old)
    await expect(teacher.locator('.teacher-page')).toHaveAttribute('data-website-palette', 'BLOSSOM')
    await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
    await expect(child.locator('.answer-revealed')).toHaveCount(1)
    await expect(child.locator('.room-scene')).toHaveCount(0)
    await teacher.goto('/website-settings')
    await child.goto(baseURL + '/')
    await expect(child.locator('.home-theme-art')).toHaveAttribute('src', '/art/christmas.svg')
    await child.goto(baseURL + '/join/' + next)
    await expect(room).toHaveAttribute('data-room-theme', 'CHRISTMAS')
    await expect(room).toHaveAttribute('data-reduce-motion', 'true')
    await expect(childHeaderMotifs.locator('use').first()).toHaveAttribute('href', '/art/theme-motifs.svg#tree')

    teacher.once('dialog', dialog => dialog.accept())
    await teacher.getByRole('button', { name: 'Khôi phục mặc định' }).click()
    await expect(current).toHaveText('Đã khôi phục mặc định')
    const restored = await (await teacher.request.get(manage)).json()
    expect(restored).toMatchObject({ theme: 'DEFAULT', reduceMotion: false, branding: { name: 'Phòng học của Mai', palette: 'GARDEN' } })
    await child.reload()
    await expect(room).toHaveAttribute('data-room-theme', 'CHRISTMAS')
  } finally {
    await post(manage + '/reset', { group: 'appearance' })
    await post(manage + '/reset', { group: 'identity' })
    await child.close()
  }
})

test('waiting room uses each saved theme and fits one pupil at the requested sizes', async ({ page: teacher, browser, baseURL }) => {
  const post = generationPost(teacher.request, baseURL)
  const appearance = '/api/website-settings/manage/appearance'
  const child = await browser.newPage({ reducedMotion: 'reduce' })
  try {
    expect((await post('/api/teacher-session', {})).ok()).toBe(true)
    for (const [theme, palette, art] of [
      ['DEFAULT', 'GARDEN', 'default'], ['TET', 'TET', 'tet'], ['MID_AUTUMN', 'MOON', 'mid-autumn'],
      ['HALLOWEEN', 'PUMPKIN', 'halloween'], ['CHRISTMAS', 'CHRISTMAS', 'christmas'],
    ]) {
      expect((await post(appearance, { theme, palette })).ok()).toBe(true)
      const response = await post('/api/rooms', { teacherName: 'Mai', oneToOne: true })
      expect(response.ok()).toBe(true)
      const { room } = await response.json()
      await child.goto(baseURL + '/join/' + room.code)
      await nameChild(child, 'Kan')
      await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
      const scene = child.locator('.student-waiting')
      await expect(scene.getByRole('heading', { name: 'Chào mừng Kan!' })).toBeVisible()
      await expect(scene.getByText('Phòng học của cô Mai')).toBeVisible()
      await expect(scene.locator('.lobby-classmates, .reward-game, .teaching-board')).toHaveCount(0)
      await expect(scene.locator('.reward-session strong')).toHaveText('0')
      await expect(child.locator('.room-decoration')).toHaveCount(0)
      await expect(child.locator('.room-frame')).toHaveAttribute('data-room-theme', theme)
      const decorations = scene.locator('.theme-room')
      await expect(decorations).toHaveCSS('pointer-events', 'none')
      const sprite = await (await child.request.get(baseURL + '/art/theme-rooms.svg')).text()
      for (const [index, part] of ['wall', 'left', 'right'].entries()) {
        await expect(decorations.locator('use').nth(index)).toHaveAttribute('href', '/art/theme-rooms.svg#' + art + '-' + part)
        expect(sprite).toContain('id="' + art + '-' + part + '"')
      }
      expect(sprite).toContain('id="' + art + '-corner"')
      await expect(decorations.locator('.theme-room-garland')).toHaveCSS('background-image', new RegExp('/art/rooms/' + art + '-garland\\.svg'))
      expect((await child.request.get(baseURL + '/art/rooms/' + art + '-garland.svg')).ok()).toBe(true)
      await expect(decorations.locator('.theme-room-right')).toHaveCSS('animation-name', 'none')
      for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 768], [390, 844]]) {
        await child.setViewportSize({ width, height })
        expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        const card = await scene.locator('.child-lobby').boundingBox()
        const mascot = await scene.locator('.classroom-sidekick').boundingBox()
        if (width >= 820) {
          expect(mascot.x).toBeGreaterThan(card.x + card.width)
          const widthShare = card.width / (card.width + mascot.width)
          expect(widthShare).toBeGreaterThanOrEqual(.60)
          expect(widthShare).toBeLessThanOrEqual(.65)
        } else {
          expect(card.y).toBeGreaterThan(mascot.y)
        }
      }
      const game = '/api/rooms/' + room.code + '/commands'
      const start = await post(game, { command: 'START', gameId: room.gameId })
      expect(start.ok()).toBe(true)
      const active = (await start.json()).room
      await expect(child.locator('.room-frame')).toHaveAttribute('data-room-theme', theme)
      await expect(child.locator('.reward-hud .gameplay-progress')).toHaveText('Câu 1/3')
      await expect(child.locator('.classroom-sidekick .classroom-dialogue')).toBeVisible()
      const corners = child.locator('.theme-board-corners')
      await expect(corners.locator('use')).toHaveCount(2)
      await expect(corners.locator('use').first()).toHaveAttribute('href', '/art/theme-rooms.svg#' + art + '-corner')
      await expect(corners).toHaveCSS('pointer-events', 'none')
      for (const [width, height] of [[1280, 720], [390, 844]]) {
        await child.setViewportSize({ width, height })
        await expect(child.locator('.teaching-board')).toBeInViewport({ ratio: 1 })
        expect(await child.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      }
      expect((await post(game, { command: 'STOP', gameId: active.gameId })).ok()).toBe(true)
      await expect(scene).toBeVisible()
    }
    await child.reload()
    await expect(child.locator('.student-waiting h1')).toHaveText('Chào mừng Kan!')
    await expect(child.locator('.room-frame')).toHaveAttribute('data-room-theme', 'CHRISTMAS')
    const api = new URL(child.url()).pathname.replace('/join/', '/api/rooms/')
    await teacher.goto(api.replace('/api/rooms/', '/teacher/'))
    await teacher.getByRole('button', { name: 'Thưởng sao cho Kan' }).click()
    const stars = child.locator('.reward-session strong')
    await expect(stars).toHaveText('1')
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    for (let i = 0; i < 3; i++) {
      const { room, round } = await (await teacher.request.get(api)).json()
      expect((await post(api + '/commands', { command: 'SKIP_ROUND', gameId: room.gameId,
        roundId: round.roundId, attemptId: round.attemptId })).ok()).toBe(true)
    }
    await child.getByRole('button', { name: 'Về phòng chờ' }).click()
    await expect(child.locator('.student-waiting')).toBeVisible()
    await expect(stars).toHaveText('1')
    await expect(child.locator('.reward-game, .room-decoration')).toHaveCount(0)
  } finally {
    await post('/api/website-settings/manage/reset', { group: 'appearance' })
    await child.close()
  }
})

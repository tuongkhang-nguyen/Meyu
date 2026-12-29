import { expect, test } from '@playwright/test'
import { createFarmRoom, inviteLink, nameChild } from './room-entry.js'
import { BRAND_FAVICON, BRAND_ICON, BRAND_NAME, BRAND_TOUCH_ICON } from '../src/brand.js'
import { apiHeaders } from './storage-generation.js'

const mascotAlt = 'Bạn đồng hành của ' + BRAND_NAME

async function expectMascot(page, filename) {
  const image = page.getByRole('img', { name: mascotAlt, exact: true })
  await expect(image).toHaveCount(1)
  await expect(image).toHaveAttribute('src', '/mascots/' + filename)
  await expect(image).toHaveCSS('object-fit', 'contain')
  expect(await image.evaluate(element => element.naturalWidth > 0)).toBe(true)
}

async function expectFitsWidth(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize().width)
}

test('home shows one mascot and preserves the custom logo, theme and lesson navigation', async ({ page }) => {
  const images = new Set()
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/mascots/')) images.add(path)
  })
  await page.goto('/')
  await expectMascot(page, 'waving.webp')
  await expect(page.locator('.brand .brand-mark img')).toHaveAttribute('src', BRAND_ICON)
  await expect(page.getByRole('link', { name: BRAND_NAME, exact: true })).toBeVisible()
  await expect(page).toHaveTitle(BRAND_NAME)
  await expect(page.locator('link[rel=apple-touch-icon]')).toHaveAttribute('href', BRAND_TOUCH_ICON)
  await expect(page.locator('.home-mascot')).toHaveAttribute('data-mascot-role', 'hero')
  for (const [width, height] of [[1280, 720], [1366, 768], [768, 1024]]) {
    await page.setViewportSize({ width, height })
    await expectFitsWidth(page)
    const frame = await page.locator('.quest-mascot-frame').boundingBox()
    expect(frame.height).toBeLessThanOrEqual(240)
    expect(frame.height).toBeGreaterThanOrEqual(120)
    const links = await page.getByRole('navigation', { name: 'Khu giáo viên' }).boundingBox()
    expect(links.y + links.height).toBeLessThanOrEqual(height)
  }
  await page.setViewportSize({ width: 360, height: 720 })
  await expectMascot(page, 'waving.webp')
  await expectFitsWidth(page)
  expect([...images]).toEqual(['/mascots/waving.webp'])

  await page.route('**/api/website-settings', route => route.fulfill({ json: {
    name: 'Lớp tiếng Anh của cô Mai', welcome: 'Học vui cùng cô!', logoUrl: '/art/classroom/sample-book.svg',
    theme: 'CHRISTMAS', palette: 'SKY', reduceMotion: true,
  } }))
  await page.reload()
  await expect(page.locator('.brand img')).toHaveAttribute('src', '/art/classroom/sample-book.svg')
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', BRAND_FAVICON)
  await expect(page.locator('html')).toHaveAttribute('data-website-palette', 'SKY')
  await expect(page.getByRole('heading', { name: 'Học vui cùng cô!' })).toBeVisible()
  await expectMascot(page, 'waving.webp')
  await page.getByRole('link', { name: 'Bắt đầu buổi học', exact: true }).click()
  await expect(page).toHaveURL(/view=study$/)
})

test('join and lobby show the waving mascot without blocking the pupil controls', async ({ page, browser }) => {
  await page.goto('/')
  await createFarmRoom(page)
  const mobile = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, reducedMotion: 'reduce' })
  try {
    await mobile.addInitScript(() => {
      const start = window.setTimeout.bind(window)
      const stop = window.clearTimeout.bind(window)
      const waiting = window.lobbyTimers = new Map()
      window.setTimeout = (callback, delay, ...args) => {
        if (delay !== 5500) return start(callback, delay, ...args)
        const id = start(() => waiting.delete(id), delay)
        waiting.set(id, () => { stop(id); waiting.delete(id); callback(...args) })
        return id
      }
      window.clearTimeout = id => { waiting.delete(id); stop(id) }
    })
    const child = await mobile.newPage()
    await child.goto(await inviteLink(page))
    await expectMascot(child, 'waving.webp')
    await expect(child.getByText("Hello! What's your name?")).toBeVisible()
    await expect(child.locator('.quest-mascot-frame')).toHaveCSS('animation-name', 'none')
    await expectFitsWidth(child)
    const joinImage = await child.locator('.quest-mascot-frame img').elementHandle()
    await nameChild(child, 'An')
    await expect(child.getByText('Nice to meet you, An!')).toBeVisible()
    expect(await joinImage.evaluate(img => img.isConnected)).toBe(true)
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await expect(child.locator('.classroom-sidekick img[data-loaded]')).toHaveAttribute('src', '/mascots/waving.webp')
    await expect(child.getByText('Hello, An!')).toBeVisible()
    await expect(child.locator('.lobby-profile')).toContainText('An')
    await expect(child.locator('.lobby-classmates')).toHaveCount(0)
    await expect(child.getByRole('button', { name: 'Đổi nhân vật' })).toBeEnabled()
    await expectFitsWidth(child)
    await expect.poll(() => child.evaluate(() => window.lobbyTimers.size)).toBe(1)
    await child.evaluate(() => window.lobbyTimers.values().next().value())
    await expect(child.locator('.classroom-sidekick img[data-loaded]')).toHaveAttribute('src', '/mascots/happy.webp')
    await expect(child.getByText('Con sẵn sàng chưa?')).toBeVisible()
    expect(await child.evaluate(() => window.lobbyTimers.size)).toBe(0)
    const friendPage = await browser.newPage()
    try {
      await friendPage.goto(await inviteLink(page))
      await nameChild(friendPage, 'Bình')
      await friendPage.getByRole('button', { name: 'Chọn Vịt', exact: true }).click()
      await expect(child.getByText('Có thêm bạn đến rồi!')).toBeVisible()
      await expect(child.getByRole('list', { name: 'Các bạn trong phòng' })).toContainText('Bình')
      await expectFitsWidth(child)
      await page.getByRole('button', { name: 'Tùy chọn của Bình' }).click()
      await page.getByRole('button', { name: 'Mời bạn ra · Bình', exact: true }).click()
      await page.getByRole('dialog', { name: 'Mời bạn ra khỏi phòng?' }).getByRole('button', { name: 'Mời bạn ra', exact: true }).click()
      await expect(child.locator('.lobby-classmates')).toHaveCount(0)
    } finally {
      await friendPage.close()
    }
    await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(child.locator('.student-waiting')).toHaveCount(0)
    expect(await child.evaluate(() => window.lobbyTimers.size)).toBe(0)
  } finally {
    await mobile.close()
  }
})

test('game preview displays the guide only alongside the rules', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto('/lessons?view=games&game=PICTURE_WORD')
  const guide = page.locator('.game-preview-guide')
  await expect(guide).toHaveCount(0)
  await page.getByRole('button', { name: 'Cách chơi' }).click()
  await expect(guide).toHaveAttribute('data-mascot-role', 'guide')
  await expectMascot(page, 'encouraging.webp')
  await expect(page.locator('.game-preview-body ol li').first()).toBeVisible()
  await expectFitsWidth(page)
  await page.getByRole('button', { name: 'Màn hình bé' }).click()
  await expect(guide).toHaveCount(0)
  await expect(page.locator('.game-demo')).toBeVisible()
})

test('an unavailable expression falls back to default and two failed assets leave the greeting usable', async ({ page, request, baseURL }) => {
  const room = await request.post('/api/rooms', { headers: apiHeaders(baseURL), data: { teacherName: 'Mai' } })
  expect(room.ok()).toBe(true)
  const join = '/join/' + (await room.json()).room.code
  await page.route('**/mascots/waving.webp', route => route.fulfill({ status: 404 }))
  await page.goto(join)
  await expectMascot(page, 'happy.webp')
  await page.route('**/mascots/happy.webp', route => route.fulfill({ status: 404 }))
  await page.reload()
  await expect(page.locator('.quest-mascot-frame')).toBeVisible()
  await expect(page.locator('.quest-mascot-frame img')).toHaveCount(0)
  await expect(page.getByText("Hello! What's your name?")).toBeVisible()
  await nameChild(page, 'An')
  await expect(page.getByRole('button', { name: 'Chọn Thỏ', exact: true })).toBeEnabled()
})

test('settings preview loads poses on demand without moving or replaying on rerender', async ({ page }) => {
  const assets = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/mascots/')) assets.push(path)
  })
  await page.goto('/website-settings?tab=brand')
  const preview = page.locator('.mascot-settings')
  await expect(preview).toBeVisible()
  expect(assets).toEqual([])
  await preview.locator('summary').click()
  await expectMascot(page, 'happy.webp')
  expect(assets).toEqual(['/mascots/happy.webp'])

  const frame = preview.locator('.quest-mascot-frame')
  const geometry = () => frame.evaluate(node => [node.offsetLeft, node.offsetTop, node.offsetWidth, node.offsetHeight])
  const dimensions = await geometry()
  const expression = preview.getByLabel('Biểu cảm mascot')
  let release
  const waiting = new Promise(resolve => { release = resolve })
  await page.route('**/mascots/playful_wink_.webp', async route => { await waiting; await route.continue() })
  try {
    await expression.selectOption('wink')
    await expect(page.locator('.quest-mascot-frame img')).toHaveCount(2)
    await expectMascot(page, 'happy.webp')
    expect(await geometry()).toEqual(dimensions)
  } finally {
    release()
  }
  await expectMascot(page, 'playful_wink_.webp')
  await expect(page.locator('.quest-mascot-frame img[data-loaded]')).toHaveAttribute('data-compact', 'true')
  expect(await geometry()).toEqual(dimensions)
  await expression.selectOption('trophy')
  await expectMascot(page, 'proud.webp')
  await expect(preview.getByText('You did it!')).toBeVisible()
  await expect(preview.getByText(/Dùng ảnh gần nhất/)).toContainText('Giơ ngón cái')
  expect(await geometry()).toEqual(dimensions)

  const animationState = () => frame.evaluate(node => node.getAnimations()[0]?.playState)
  await expect.poll(animationState).toBe('finished')
  await preview.getByLabel('Hiện lời thoại').uncheck()
  await expect(preview.getByText('You did it!')).toHaveCount(0)
  expect(await animationState()).toBe('finished')
  await preview.getByRole('button', { name: 'Thử lại hiệu ứng' }).click()
  await expect.poll(animationState).toBe('running')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(frame).toHaveCSS('animation-name', 'none')
  await page.setViewportSize({ width: 360, height: 780 })
  await expectMascot(page, 'proud.webp')
  await expectFitsWidth(page)
  await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled()
})

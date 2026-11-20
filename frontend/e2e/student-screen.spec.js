import { expect, test } from '@playwright/test'
import { nameChild, nameTeacher } from './room-entry.js'

test('the teacher observes and supports one pupil while running the game', async ({ browser, baseURL }, testInfo) => {
  const contexts = await Promise.all([
    browser.newContext({ viewport: { width: 1280, height: 800 } }),
    browser.newContext({ viewport: { width: 390, height: 720 } }),
    browser.newContext({ viewport: { width: 390, height: 720 } }),
  ])
  try {
    const [teacher, child, friend] = await Promise.all(contexts.map(context => context.newPage()))
    await child.addInitScript(() => {
      let visibility = 'visible'
      Object.defineProperty(document, 'visibilityState', { get: () => visibility })
      window.setGameVisibility = value => {
        visibility = value
        document.dispatchEvent(new Event('visibilitychange'))
      }
    })
    await teacher.goto(baseURL)
    await teacher.getByRole('button', { name: 'Bài chơi thử' }).click()
    await nameTeacher(teacher)
    const link = await teacher.getByRole('textbox', { name: 'Link mời' }).inputValue()
    await Promise.all([child.goto(link), friend.goto(link)])
    await nameChild(child, 'An')
    await nameChild(friend, 'Bảo')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await friend.getByRole('button', { name: 'Chọn Gà con', exact: true }).click()
    const audio = child.getByRole('button', { name: 'Âm thanh', exact: true })
    await expect(audio).toHaveText('Âm thanh')
    await audio.click()
    await expect(audio).toHaveText('Đã tắt')
    await expect(audio).toHaveAttribute('aria-pressed', 'false')

    await child.getByRole('button', { name: 'Đặt tên của con' }).click()
    const editor = child.locator('#lobby-name-options input')
    await editor.fill('Tên đang gõ')
    await child.evaluate(() => window.setGameVisibility('hidden'))
    const row = teacher.getByRole('listitem').filter({ has: teacher.getByRole('button', { name: 'Sửa tên An' }) })
    await expect(row.getByText('Tab ẩn', { exact: true })).toBeVisible()
    const screenings = link.replace('/join/', '/api/rooms/') + '/screens'
    await teacher.route(screenings, async route => {
      const response = await route.fetch()
      const screens = await response.json()
      await route.fulfill({ response, json: screens.map(screen => screen.status === 'BACKGROUND' ? { ...screen, status: 'STALE' } : screen) })
    })
    await expect(row.getByText('Chưa nhận tín hiệu', { exact: true })).toBeVisible()
    await expect(row.getByText('Tab ẩn', { exact: true })).toHaveCount(0)
    await teacher.unroute(screenings)
    await expect(row.getByText('Tab ẩn', { exact: true })).toBeVisible()
    await row.getByRole('button', { name: 'Xem màn hình An' }).click()
    const monitor = teacher.getByRole('region', { name: 'Quan sát bé' })
    const frame = monitor.frameLocator('iframe')
    const picker = monitor.getByRole('combobox', { name: 'Chọn bé để quan sát' })
    await expect(row.getByRole('button', { name: 'Xem màn hình An' })).toHaveAttribute('aria-pressed', 'true')
    await expect(monitor.getByText('Đang mở bảng đặt tên')).toBeVisible()
    await expect(frame.locator('#lobby-name-options')).toBeVisible()
    await expect(frame.locator('#lobby-name-options input')).toHaveValue('An')
    await expect(frame.locator('.screen-preview-page > div')).toHaveAttribute('inert', '')

    await monitor.getByRole('button', { name: 'Đưa bé về màn chơi' }).click()
    await expect(child.locator('#lobby-name-options')).toBeHidden()
    await expect(child.getByText('Cô đã đưa con về màn chơi')).toBeVisible()
    await expect(monitor.getByText('Đang chờ hiện trên màn bé', { exact: false })).toBeVisible()
    await expect(friend.locator('.child-guidance')).toHaveCount(0)
    await child.evaluate(() => window.setGameVisibility('visible'))
    await expect(monitor.getByText('Đã hiện trên màn bé')).toBeVisible()
    await expect(frame.locator('#lobby-name-options')).toBeHidden()
    await child.getByRole('button', { name: 'Con hiểu rồi' }).click()
    await expect(child.locator('.child-guidance')).toHaveCount(0)
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    const choice = child.getByRole('button', { name: 'Vịt', exact: true })
    await expect(choice).toBeEnabled()
    await expect(frame.locator('.round-question h1')).toHaveText('Nghe và chạm hình')
    const an = await picker.inputValue()
    await picker.selectOption({ label: 'Bảo' })
    await expect(monitor.locator('iframe')).toHaveAttribute('title', 'Bản xem màn chơi của Bảo')
    await expect(monitor.getByText('Chưa chọn')).toBeVisible()
    await expect(frame.locator('.round-question h1')).toHaveText('Nghe và chạm hình')
    await picker.selectOption(an)
    await monitor.getByRole('button', { name: 'Thu gọn bản xem' }).click()
    await expect(monitor.locator('iframe')).toHaveCount(0)
    const guide = monitor.getByRole('button', { name: 'Gửi hướng dẫn' })
    await expect(guide).toBeEnabled()
    await monitor.getByRole('button', { name: 'Mở rộng bản xem' }).click()
    await guide.click()
    await expect(child.getByText('Con chờ các thẻ hiện rồi chạm một đáp án nhé!')).toBeVisible()
    await expect(friend.locator('.child-guidance')).toHaveCount(0)
    await choice.click()
    await expect(frame.locator('button[aria-label="Vịt, con đã chọn"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(monitor.getByText('Đã chọn', { exact: true })).toBeVisible()
    await teacher.screenshot({ path: testInfo.outputPath('student-screen-monitor.png') })

    const previewPath = await monitor.locator('iframe').getAttribute('src')
    const target = previewPath.split('/').at(-1)
    const root = link.replace('/join/', '/api/rooms/')
    const blocked = await friend.request.get(root + '/players/' + target + '/screen')
    expect(blocked.status()).toBe(403)

    await teacher.setViewportSize({ width: 800, height: 760 })
    await teacher.evaluate(() => scrollTo(0, 0))
    const stageBox = await teacher.locator('.teacher-main').boundingBox()
    const monitorBox = await monitor.boundingBox()
    expect(monitorBox.x).toBe(stageBox.x)
    expect(monitorBox.y).toBeGreaterThan(stageBox.y)
    expect(await teacher.evaluate(() => document.documentElement.scrollWidth)).toBe(800)
    const reveal = teacher.getByRole('button', { name: 'Hiện đáp án', exact: true })
    await expect(reveal).toBeInViewport({ ratio: 1 })
    await teacher.screenshot({ path: testInfo.outputPath('student-screen-800.png') })
    await friend.getByRole('button', { name: 'Bò', exact: true }).click()
    await expect(teacher.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2')

    let releaseSupport
    const holdSupport = new Promise(resolve => { releaseSupport = resolve })
    await teacher.route('**/support', async route => {
      await holdSupport
      await route.continue()
    }, { times: 1 })
    try {
      await guide.click()
      await expect(monitor.getByText('Đang gửi…')).toBeVisible()
      await reveal.click()
      await expect(teacher.getByRole('heading', { name: 'Hiện đáp án ngay?' })).toBeHidden()
      await expect(frame.locator('.round-result')).toBeVisible()
      await teacher.getByRole('button', { name: 'Câu tiếp theo', exact: true }).click()
      await expect(teacher.getByRole('heading', { name: 'Touch the cow!' })).toBeVisible()
      await expect(picker).toHaveValue(an)
      await expect(frame.locator('.round-progress > span').first()).toHaveText('Vòng 2/3')
      await expect(frame.locator('.round-result')).toHaveCount(0)
      await picker.selectOption({ label: 'Bảo' })
      await expect(guide).toBeEnabled()
      await picker.selectOption(an)
      await expect(guide).toBeEnabled()
    } finally {
      releaseSupport()
    }
    await expect(guide).toBeEnabled()

    await teacher.setViewportSize({ width: 360, height: 720 })
    const quickObserve = teacher.getByRole('button', { name: 'Quan sát bé' })
    await monitor.getByRole('button', { name: 'Đóng xem màn hình' }).click()
    await expect(monitor).toHaveCount(0)
    await expect(quickObserve).toBeFocused()
    await quickObserve.click()
    await expect(monitor).toBeInViewport()
    await expect(reveal).toBeInViewport({ ratio: 1 })
    await expect(frame.locator('.round-progress > span').first()).toHaveText('Vòng 2/3')
    expect(await teacher.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    await teacher.screenshot({ path: testInfo.outputPath('student-screen-360.png') })
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
})

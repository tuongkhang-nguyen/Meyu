import { expect, test } from '@playwright/test'
import { inviteLink, nameChild, createFarmRoom } from './room-entry.js'

test('the teacher keeps the synced board and a compact pupil menu', async ({ browser, baseURL }) => {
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
    await createFarmRoom(teacher)
    const link = await inviteLink(teacher)
    await Promise.all([child.goto(link), friend.goto(link)])
    await nameChild(child, 'An')
    await nameChild(friend, 'Bảo')
    await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
    await friend.getByRole('button', { name: 'Chọn Gà con', exact: true }).click()
    await expect(teacher.getByRole('img', { name: 'Đang mở trò chơi' }).first()).toBeVisible()
    await expect(teacher.getByText('Đang mở trò chơi', { exact: true })).toHaveCount(0)
    await expect(teacher.getByText('Chưa nhận thông tin màn hình', { exact: true })).toHaveCount(0)
    await expect(child.getByRole('button', { name: 'Âm thanh', exact: true })).toHaveCount(0)

    await child.getByRole('button', { name: 'Đặt tên của con' }).click()
    const editor = child.locator('#lobby-name-options input')
    await editor.fill('Tên đang gõ')
    await child.evaluate(() => window.setGameVisibility('hidden'))
    const row = teacher.locator('.roster li').filter({ hasText: 'An' })
    await expect(row.getByText('Tab ẩn')).toBeVisible()
    const menuButton = row.getByRole('button', { name: 'Tùy chọn của An' })
    const controls = teacher.locator('.teacher-control-panel')
    const before = await controls.boundingBox()
    await menuButton.click()
    const menu = row.locator('[popover]:popover-open')
    await expect(menu.getByRole('button')).toHaveCount(3)
    await expect(menu.getByRole('button', { name: 'Tạo mã vào lại' })).toBeVisible()
    expect(await controls.boundingBox()).toEqual(before)
    await teacher.locator('.roster-heading h2').click()
    await expect(menu).toHaveCount(0)
    await child.evaluate(() => window.setGameVisibility('visible'))
    await child.reload()
    await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await expect(teacher.locator('.teacher-synced-board .teaching-board')).toBeVisible()
    await expect(teacher.locator('iframe')).toHaveCount(0)
    await expect(teacher.getByRole('button', { name: 'Quan sát bé' })).toHaveCount(0)
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
})

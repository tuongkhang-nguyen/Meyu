import { expect } from '@playwright/test'

export async function nameTeacher(page, name = 'Mai', { intro = false } = {}) {
  const dialog = page.getByRole('dialog', { name: 'Đặt tên giáo viên' })
  await dialog.getByRole('textbox', { name: 'Tên giáo viên' }).fill(name)
  await dialog.getByRole('checkbox', { name: 'Giới thiệu từ trước khi chơi' }).setChecked(intro)
  await dialog.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
}

export async function createFarmRoom(page) {
  const origin = new URL(page.url()).origin
  const response = await page.request.post(origin + '/api/rooms', {
    headers: { Origin: origin }, data: { teacherName: 'Mai' },
  })
  expect(response.ok()).toBe(true)
  await page.goto(origin + '/teacher/' + (await response.json()).room.code)
}

export async function nameChild(page, name) {
  await page.getByRole('textbox', { name: 'Tên của con' }).fill(name)
}

export async function inviteLink(teacher) {
  await teacher.waitForURL(/\/teacher\/[A-HJ-NP-Z2-9]+$/)
  return teacher.url().replace(/\/teacher\/([A-HJ-NP-Z2-9]+)$/, '/join/$1')
}

export async function openTeacherMenu(teacher, name = 'Phòng') {
  if (name === 'Thêm') {
    const trigger = teacher.getByRole('button', { name: 'Thêm thao tác', exact: true })
    if (await trigger.getAttribute('aria-expanded') !== 'true') await trigger.click()
    const menu = teacher.getByRole('group', { name: 'Thêm thao tác', exact: true })
    await expect(menu).toBeVisible()
    return menu
  }
  const menu = teacher.locator('.teacher-menu').filter({ has: teacher.getByText(name + ' ⋯', { exact: true }) })
  if (!(await menu.evaluate(element => element.open))) await menu.locator('summary').click()
  return menu
}

export async function retryRound(teacher) {
  const retry = teacher.getByRole('button', { name: 'Cho cả lớp thử lại', exact: true })
  if (!(await retry.isVisible())) await openTeacherMenu(teacher, 'Thêm')
  await retry.click()
}

export async function showAnswers(teacher, players) {
  await expect(teacher.locator('.round-control-status strong')).toHaveText(`${players}/${players} bé đã chọn`)
  await teacher.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
}

export async function expectGameplayInViewport(page) {
  const board = page.locator(".teaching-board")
  await expect(board).toBeVisible()
  await expect.poll(() => board.evaluate(element => {
    const root = document.documentElement
    return { board: Math.max(0, element.scrollHeight - element.clientHeight - 1),
      vertical: Math.max(0, root.scrollHeight - innerHeight - 1),
      horizontal: Math.max(0, root.scrollWidth - innerWidth - 1) }
  })).toEqual({ board: 0, vertical: 0, horizontal: 0 })
}

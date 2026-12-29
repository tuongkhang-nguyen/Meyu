import { expect } from '@playwright/test'

export async function nameTeacher(page, name = 'Mai', { intro = false, autoReveal = false } = {}) {
  const dialog = page.getByRole('dialog', { name: 'Đặt tên giáo viên' })
  await dialog.getByRole('textbox', { name: 'Tên giáo viên' }).fill(name)
  await roomOptions(dialog, { intro, autoReveal })
  await dialog.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
}

/** A 1–1 room needs a chosen child. Tests without one say so, the way a teacher does. */
export async function tryOut(scope) {
  const trial = scope.getByRole('checkbox', { name: 'Bé học thử' })
  if (await trial.isVisible() && await trial.isEnabled() && !(await scope.locator('.pupil-choices :checked').count())) await trial.check()
}

/** Changes what the teacher can still decide under "Tuỳ chọn nâng cao" and the class format. */
export async function roomOptions(scope, { intro, autoReveal, group } = {}) {
  if (group != null) {
    await scope.getByRole('radio', { name: group ? /^Lớp nhiều bé/ : /^Lớp 1–1/ }).check()
  }
  await tryOut(scope)
  if (intro == null && autoReveal == null) return
  const advanced = scope.locator('.study-advanced-options')
  if (!(await advanced.evaluate(element => element.open))) await advanced.locator('summary').click()
  const reveal = advanced.getByRole('radio', { name: autoReveal ? 'Tự động công bố đáp án' : 'Cô công bố đáp án' })
  if (autoReveal != null && await reveal.count()) await reveal.check()
  const introduce = advanced.getByRole('checkbox', { name: 'Giới thiệu từ trước khi chơi' })
  if (intro != null && await introduce.count()) await introduce.setChecked(intro)
}

export async function endGame(teacher) {
  await teacher.getByRole('button', { name: 'Kết thúc trò', exact: true }).click()
  await teacher.getByRole('dialog', { name: 'Kết thúc trò chơi?' }).getByRole('button', { name: 'Kết thúc và xem tổng kết' }).click()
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
  const retry = teacher.getByRole('button', { name: /^Cho (cả lớp|bé) thử lại$/ })
  if (!(await retry.isVisible())) await openTeacherMenu(teacher, 'Thêm')
  await retry.click()
}

export async function showAnswers(teacher, players) {
  await expect(teacher.locator('.round-control-status strong')).toHaveText(players === 1 ? /^(1\/1 bé|Bé) đã chọn$/ : `${players}/${players} bé đã chọn`)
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

/** Taps just outside an object that is narrower or lower than 64px, on a side no other object covers. */
export async function tapBeside(page, option) {
  await option.scrollIntoViewIfNeeded()
  const point = await option.evaluate(node => {
    const { left, right, top, bottom, width, height } = node.getBoundingClientRect()
    const x = (left + right) / 2, y = (top + bottom) / 2
    const across = (64 - width) / 2 - 2, down = (64 - height) / 2 - 2
    const sides = [across > 1 && [left - across, y], across > 1 && [right + across, y], down > 1 && [x, top - down], down > 1 && [x, bottom + down]]
    const free = sides.find(side => {
      const hit = side && document.elementFromPoint(...side)
      return hit && !hit.closest('button') && node.parentElement.contains(hit)
    })
    return { x: free?.[0] ?? x, y: free?.[1] ?? y, beside: Boolean(free) }
  })
  await page.mouse.click(point.x, point.y)
  return point.beside
}

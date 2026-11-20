import { expect } from '@playwright/test'

export async function nameTeacher(page, name = 'Mai', { intro = false, review = false } = {}) {
  const dialog = page.getByRole('dialog', { name: 'Đặt tên giáo viên' })
  await dialog.getByRole('textbox', { name: 'Tên giáo viên' }).fill(name)
  await dialog.getByRole('checkbox', { name: 'Giới thiệu từ trước khi chơi' }).setChecked(intro)
  await dialog.getByRole('checkbox', { name: 'Tự chèn vòng ôn' }).setChecked(review)
  await dialog.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
}

export async function nameChild(page, name) {
  await page.getByRole('textbox', { name: 'Tên của con' }).fill(name)
}

export async function inviteLink(teacher) {
  await teacher.waitForURL(/\/teacher\/[A-HJ-NP-Z2-9]+$/)
  return teacher.url().replace(/\/teacher\/([A-HJ-NP-Z2-9]+)$/, '/join/$1')
}

export async function openTeacherMenu(teacher, name = 'Phòng') {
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

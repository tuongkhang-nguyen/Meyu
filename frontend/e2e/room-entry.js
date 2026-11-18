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

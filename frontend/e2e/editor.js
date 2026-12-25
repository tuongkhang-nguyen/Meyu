// The lesson editor keeps picture, card and game choices behind small menus.
export async function pictureAction(card, name) {
  await card.locator('button.picture-thumbnail').click()
  await card.getByRole('button', { name, exact: true }).click()
}

export async function cardAction(page, number, name) {
  await page.getByRole('button', { name: 'Tùy chọn thẻ ' + number, exact: true }).click()
  await page.getByRole('button', { name, exact: true }).click()
}

export async function pickGame(page, name) {
  await page.getByRole('button', { name: 'Đổi trò', exact: true }).click()
  await page.getByRole('radio', { name, exact: true }).click()
}

export const backToLibrary = page => page.getByRole('link', { name: '← Bài học của tôi', exact: true }).click()

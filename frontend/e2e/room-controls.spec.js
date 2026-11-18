import { expect, test } from '@playwright/test'
import { nameChild, nameTeacher } from './room-entry.js'

test('teacher can reveal early, with a neutral result for a child who skipped', async ({ browser, baseURL }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()])
  try {
    const [teacher, child, friend] = await Promise.all(contexts.map(context => context.newPage()))
    await teacher.goto(baseURL)
    await teacher.getByRole('button', { name: 'Bài chơi thử' }).click()
    await nameTeacher(teacher)
    const invite = await teacher.getByRole('textbox', { name: 'Link mời' }).inputValue()
    await Promise.all([child.goto(invite), friend.goto(invite)])
    await nameChild(child, 'An')
    await nameChild(friend, 'Bảo')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).click()
    await friend.getByRole('button', { name: 'Chọn Gà con' }).click()
    await expect(teacher.locator('.roster-count')).toHaveText('2/6')
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    await child.getByRole('button', { name: 'Vịt', exact: true }).click()
    await expect(teacher.locator('.roster-count')).toHaveText('Đã chọn 1/2')
    await teacher.getByRole('button', { name: /Mở đáp án ngay.*còn 1 bé chưa chọn/ }).click()
    const dialog = teacher.getByRole('dialog', { name: 'Mở đáp án ngay?' })
    await expect(dialog.getByText(/Còn 1 bé chưa chọn/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Chờ thêm' }).click()
    await expect(friend.getByRole('button', { name: 'Vịt', exact: true })).toBeEnabled()
    await teacher.getByRole('button', { name: /Mở đáp án ngay.*còn 1 bé chưa chọn/ }).click()
    await dialog.getByRole('button', { name: 'Mở đáp án ngay', exact: true }).click()
    await expect(child.locator('.choice-status')).toHaveText('Đúng rồi!')
    await expect(friend.locator('.choice-status')).toHaveText('Mình xem đáp án nhé!')
    await expect(friend.getByRole('heading', { name: 'Đáp án là Vịt!' })).toBeVisible()
    await expect(friend.getByRole('img', { name: '1 trên 3 sao' })).toBeVisible()
    await expect(teacher.getByRole('button', { name: 'Câu tiếp theo' })).toBeEnabled()
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
})

import { expect, test } from '@playwright/test'
import { pickGame } from './editor.js'
import { inviteLink, nameChild, nameTeacher, showAnswers } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

test('the lesson editor validates one blank and the room fills it on reveal', async ({ page: teacher, browser, baseURL }) => {
  await teacher.goto(baseURL + '/lessons')
  await expect(teacher.getByRole('button', { name: 'Bài học mới' })).toBeVisible()
  const saved = await teacher.request.post(baseURL + '/api/lessons', {
    headers: apiHeaders(baseURL), data: { name: 'Complete the sentence', cards: [
      { word: 'red apple', readPrompt: 'I see a ___ and a ___.' },
      { word: 'banana', readPrompt: 'The ___ is yellow.' },
    ] },
  })
  expect(saved.status()).toBe(201)
  await teacher.goto(baseURL + '/lessons/' + (await saved.json()).id)
  await pickGame(teacher, 'Điền câu')
  await teacher.getByRole('button', { name: 'Xem trước' }).click()
  const validation = teacher.getByRole('alertdialog', { name: 'Cô kiểm tra lại' })
  await expect(validation).toContainText('Câu cần đúng một chỗ trống gồm ba dấu gạch dưới (___).')
  await validation.getByRole('button', { name: 'Đã hiểu' }).click()
  const prompt = teacher.getByRole('textbox', { name: 'Câu có chỗ trống ___' })
  await expect(prompt).toBeFocused()
  await prompt.fill('I see a ___.')
  await teacher.getByRole('button', { name: 'Lưu và tạo phòng' }).click()
  await nameTeacher(teacher)
  const invite = await inviteLink(teacher)
  const api = invite.replace('/join/', '/api/rooms/')
  const child = await browser.newPage({ viewport: { width: 360, height: 640 }, hasTouch: true })
  try {
    await child.goto(invite)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    await expect(teacher.getByRole('heading', { name: 'I see a red apple.' })).toBeVisible()
    await expect(child.locator('.round-clue')).toHaveText('I see a ___.')
    const snapshot = await (await child.request.get(api)).json()
    expect(snapshot.round.clue).toBe('I see a ___.')
    for (const field of ['prompt', 'answer', 'answerWord', 'answerPrompt']) expect(snapshot).not.toHaveProperty(field)
    expect(snapshot.round.options).toHaveLength(2)
    await child.getByRole('button', { name: 'red apple', exact: true }).tap()
    await expect(child.locator('.choice-status')).toHaveText('Con đã chọn!')
    await expect(child.getByRole('heading', { name: 'Đáp án là red apple!' })).toHaveCount(0)
    await showAnswers(teacher, 1)
    await expect(child.locator('.choice-status')).toHaveText('Đúng rồi!')
    await expect(child.getByRole('heading', { name: 'Đáp án là red apple!' })).toBeVisible()
    await expect(child.getByRole('region', { name: 'Thẻ đáp án' })).toContainText('I see a red apple.')
  } finally {
    await child.close()
  }
})

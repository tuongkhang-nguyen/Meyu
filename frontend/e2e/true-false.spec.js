import { expect, test } from '@playwright/test'
import { pickGame } from './editor.js'
import { inviteLink, nameChild, nameTeacher, showAnswers } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

test('a two-card lesson plays both matching and mismatched pictures', async ({ page: teacher, browser, baseURL }) => {
  await teacher.goto(baseURL + '/lessons')
  await expect(teacher.getByRole('button', { name: 'Bài học mới' })).toBeVisible()
  const cards = [
    { word: 'red apple', picture: { kind: 'EMOJI', value: '🍎' } },
    { word: 'banana', picture: { kind: 'EMOJI', value: '🍌' } },
  ]
  const response = await teacher.request.post(baseURL + '/api/lessons', {
    headers: apiHeaders(baseURL), data: { name: 'Fruit Match', cards },
  })
  expect(response.status()).toBe(201)
  await teacher.goto(baseURL + '/lessons/' + (await response.json()).id + '?choices=3')
  await expect(teacher.getByRole('radio', { name: '3 đáp án' })).toBeChecked()
  await expect(teacher.getByRole('radio', { name: '3 đáp án' })).toBeDisabled()
  await expect(teacher.getByRole('button', { name: 'Tạo phòng', exact: true })).toBeDisabled()
  await pickGame(teacher, 'Đúng/Sai nhanh')
  await expect(teacher.getByRole('radio', { name: '2 đáp án' })).toHaveCount(0)
  await teacher.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
  await nameTeacher(teacher)
  const invite = await inviteLink(teacher)
  const api = invite.replace('/join/', '/api/rooms/')
  const child = await browser.newPage({ viewport: { width: 360, height: 640 }, hasTouch: true })
  try {
    await child.goto(invite)
    await nameChild(child, 'An')
    await child.getByRole('button', { name: 'Chọn Thỏ' }).tap()
    await teacher.getByRole('button', { name: 'Bắt đầu' }).click()
    const answers = []
    for (const [index, card] of cards.entries()) {
      await expect(child.getByText(`Câu ${index + 1}/2`, { exact: true })).toBeVisible()
      const snapshot = await (await child.request.get(api)).json()
      expect(snapshot).not.toHaveProperty('answer')
      expect(snapshot).not.toHaveProperty('answerWord')
      expect(snapshot.round.options).toEqual(['true', 'false'])
      const { clue } = snapshot.round
      const expected = card.word === clue ? 'Đúng' : 'Sai'
      answers.push(expected)
      const cluePanel = child.locator('.round-clue')
      await expect(cluePanel.getByText(card.picture.value, { exact: true })).toBeVisible()
      await expect(cluePanel.getByText(clue, { exact: true })).toBeVisible()
      await expect(teacher.getByRole('heading', { name: `Does this picture match “${clue}”?` })).toBeVisible()
      await expect(child.getByRole('button', { name: 'Đúng', exact: true })).toBeEnabled()
      await expect(child.getByRole('button', { name: 'Sai', exact: true })).toBeEnabled()
      await child.getByRole('button', { name: expected, exact: true }).tap()
      await showAnswers(teacher, 1)
      await expect(child.getByRole('heading', { name: `Đáp án là ${expected}!` })).toBeVisible()
      await expect(child.getByRole('region', { name: 'Thẻ đáp án' })).toContainText(card.word)
      await expect(child.locator('.reward-strip').getByText((index * 2) + ' sao trò chơi', { exact: true })).toBeVisible()
      await teacher.getByRole('button', { name: index === 0 ? 'Câu tiếp theo' : 'Hoàn thành bài', exact: true }).click()
    }
    expect(answers.sort()).toEqual(['Sai', 'Đúng'])
    await expect(teacher.getByRole('region', { name: 'Tổng kết của lớp' })).toContainText('2/2 từ')
  } finally {
    await child.close()
  }
})

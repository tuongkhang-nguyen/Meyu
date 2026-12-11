import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const duration = locator => locator.evaluate(el => getComputedStyle(el).transitionDuration.split(',').map(v => parseFloat(v)))

test('teacher cards and controls keep interaction feedback, and respect reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const start = page.getByRole('link', { name: 'Bắt đầu buổi học', exact: true })
  await expect(start).toBeVisible()
  // Use the actual application tokens; an existing user preference may disable motion.
  await page.evaluate(() => document.documentElement.removeAttribute('data-reduce-motion'))
  expect((await duration(start)).some(value => value > 0)).toBeTruthy()
  const before = await start.boundingBox()
  await start.focus()
  await expect(start).toBeFocused()
  expect(await start.boundingBox()).toEqual(before)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect((await duration(start)).every(value => value <= .001)).toBeTruthy()
  await start.click()
  await expect(page.getByText('Chọn nguồn', { exact: true }).first()).toBeVisible()
})

test('draft feedback preserves the two icon controls and keeps native input focus', async ({ page }) => {
  await page.goto('/lessons')
  await page.getByRole('button', { name: 'Bài học mới' }).click()
  const history = page.getByRole('group', { name: 'Lịch sử thay đổi chưa lưu' })
  const undo = history.getByRole('button', { name: 'Hoàn tác', exact: true })
  const redo = history.getByRole('button', { name: 'Làm lại', exact: true })
  await expect(history.getByRole('button')).toHaveCount(2)
  const words = page.getByRole('textbox', { name: 'Từ hoặc cụm từ tiếng Anh' })
  const count = await words.count()
  await page.getByRole('button', { name: 'Thêm thẻ', exact: true }).click()
  await expect(words).toHaveCount(count + 1)
  await expect(words.last()).toBeFocused()
  await words.last().fill('micro feedback')
  await undo.click()
  await expect(words).toHaveCount(count)
  await redo.click()
  await expect(words.last()).toHaveValue('micro feedback')
  await expect(history.getByRole('button')).toHaveCount(2)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await undo.click()
  await expect(words).toHaveCount(count)
  expect(await page.locator('.lesson-cards').evaluate(el => el.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length)).toBe(0)
})

// CSS contract fixture: useful independently of the backend and game clock.
for (const width of [360, 1440]) {
  test(`micro CSS fixture at ${width}px preserves native dismissal and geometry`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setContent(`<main class="workspace-shell">
      <button class="button primary" id="open">Mở</button>
      <button class="button secondary" disabled>Disabled</button>
      <p id="status" role="status">Saved</p>
      <button class="button secondary" id="pop" popovertarget="menu">Menu</button>
      <div class="teacher-actions-popup" id="menu" popover><button class="button">Action</button></div>
      <dialog class="close-room-dialog" id="dialog"><button class="button" autofocus>Close</button></dialog>
      </main><div data-student-accessibility id="room"><div class="child-room-content"><div class="option-grid">
      <button class="animal-button answer-option-card" id="answer" data-text-answer><span class="choice-word">turn right</span><span class="tile-badge" hidden></span></button>
      </div></div></div>`)
    for (const name of ['design-tokens.css', 'ui-components.css', 'styles.css', 'teacher.css', 'workspace.css', 'student-accessibility.css', 'micro-interactions.css']) {
      await page.addStyleTag({ content: await readFile(new URL('../src/' + name, import.meta.url), 'utf8') })
    }
    await page.evaluate(() => { document.querySelector('#open').onclick = () => document.querySelector('#dialog').showModal() })
    const open = page.locator('#open'), dialog = page.locator('#dialog'), menu = page.locator('#menu')
    await expect(page.getByRole('button', { name: 'Disabled' })).toBeDisabled()
    await open.focus()
    await expect(open).toBeFocused()
    await expect(open).toHaveCSS('outline-style', 'solid')
    expect((await duration(open)).some(v => v > 0)).toBeTruthy()
    await open.click()
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveCSS('animation-name', 'meyu-micro-enter')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(open).toBeFocused()
    await page.locator('#pop').click()
    await expect(menu).toHaveCSS('animation-name', 'meyu-micro-enter')
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    const status = page.locator('#status')
    await status.evaluate(el => { el.dataset.microSuccess = 'true' })
    await expect(status).toHaveCSS('animation-name', 'meyu-micro-success')
    const answer = page.locator('#answer'), before = await answer.boundingBox()
    await answer.evaluate(el => {
      el.classList.add('tile-right')
      const badge = el.querySelector('.tile-badge')
      badge.hidden = false
      badge.dataset.mark = 'check'
    })
    expect(await answer.boundingBox()).toEqual(before)
    const badge = answer.locator('.tile-badge')
    await expect(badge).toHaveCSS('animation-name', 'meyu-micro-enter')
    await page.locator('#room').evaluate(el => { el.dataset.reduceMotion = 'true' })
    await expect(badge).toHaveCSS('animation-name', 'none')
    expect((await duration(answer)).every(v => v <= .001)).toBeTruthy()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect((await duration(open)).every(v => v <= .001)).toBeTruthy()
    await open.click()
    await expect(dialog).toHaveCSS('animation-name', 'none')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })
}

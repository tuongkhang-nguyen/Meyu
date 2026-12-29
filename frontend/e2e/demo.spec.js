import { expect, test } from '@playwright/test'

// Một request thiếu /demo sẽ chạm vào web thật, nên mọi trang ở đây đều được theo dõi.
function watchRealSite(page, leaks) {
  const check = url => { if (/^\/(api|ws)\//.test(new URL(url).pathname)) leaks.push(url) }
  page.on('request', request => check(request.url()))
  page.on('websocket', socket => check(socket.url()))
}

test('a visitor uses the trial site without a code and never reaches the real site', async ({ page, browser, baseURL }) => {
  const leaks = []
  watchRealSite(page, leaks)
  await page.goto('/demo')
  const bar = page.getByRole('complementary', { name: 'Bản dùng thử' })
  await expect(bar).toBeVisible({ timeout: 30_000 })

  for (const [link, content] of [['Giáo trình', 'Family and Friends 1'], ['Bài học của tôi', 'At the fruit shop'], ['Không gian của bé', 'Bống']]) {
    await page.goto('/demo/')
    await page.getByRole('navigation', { name: 'Khu giáo viên' }).getByRole('link', { name: link }).click()
    await expect(page.getByText(content, { exact: true }).first()).toBeVisible()
    expect(new URL(page.url()).pathname).toBe('/demo/lessons')
    const outside = await page.locator('a[href^="/"]').evaluateAll(links => links.map(item => item.getAttribute('href')).filter(href => !href.startsWith('/demo') && !href.endsWith('.xlsx')))
    expect(outside).toEqual([])
  }

  await page.goto('/demo/website-settings')
  await expect(page.getByRole('heading', { name: 'Cài đặt website' })).toBeVisible()
  const header = await page.locator('.workspace-header').boundingBox()
  const crumbs = await page.locator('.settings-workspace').boundingBox()
  expect(crumbs.y).toBeGreaterThanOrEqual(header.y + header.height - 1)

  const code = await page.evaluate(async () => {
    const headers = { 'Content-Type': 'application/json' }
    const pupil = (await (await fetch('/demo/api/pupils')).json()).find(item => item.name === 'Bống')
    const listed = await fetch('/demo/api/lessons')
    const lesson = (await listed.json()).find(item => item.name === 'At the fruit shop')
    const response = await fetch('/demo/api/lessons/' + lesson.id + '/rooms', { method: 'POST',
      headers: { ...headers, 'X-Storage-Generation': listed.headers.get('X-Storage-Generation') },
      body: JSON.stringify({ mode: 'PICTURE_WORD', choiceCount: 2, teacherName: 'Mai', introduceWords: false, oneToOne: true,
        autoReveal: false, revision: lesson.revision, pupilIds: [pupil.id] }) })
    return (await response.json()).room.code
  })
  await page.goto('/demo/teacher/' + code)
  const guide = page.getByRole('complementary', { name: 'Hướng dẫn trải nghiệm' })
  await expect(guide).toContainText('Bạn muốn đóng vai học sinh?')
  await expect(guide).toContainText('không giống thật 100%')
  await expect(bar).toHaveCount(0)

  const student = await browser.newContext({ baseURL })
  const child = await student.newPage()
  watchRealSite(child, leaks)
  await child.goto('/demo/join/' + code)
  await child.getByRole('button', { name: 'Vào lớp: Bống' }).click()
  await expect(child.getByRole('heading', { name: 'Chào mừng Bống!' })).toBeVisible()
  await expect(guide).toContainText('Học sinh đã vào phòng')
  await page.getByRole('button', { name: /^Bắt đầu/ }).first().click()
  await expect(guide).toContainText('Đến lượt học sinh')
  await page.setViewportSize({ width: 1366, height: 768 })
  await expect(page.getByRole('button', { name: 'Hiện đáp án', exact: true })).toBeInViewport({ ratio: 1 })
  await child.getByRole('button', { name: /apple|banana|orange|grapes|watermelon|strawberry|pineapple|lemon/ }).first().click()
  await expect(page.locator('.round-control-status strong')).toHaveText(/đã chọn$/)
  await expect(guide).toContainText('Học sinh đã trả lời')
  await expect(child.getByRole('complementary', { name: 'Hướng dẫn trải nghiệm' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Hiện đáp án', exact: true }).click()
  await expect(guide).toContainText('Đáp án đã hiện')
  await guide.getByRole('button', { name: 'Ẩn hướng dẫn' }).click()
  await expect(guide).not.toContainText('Đáp án đã hiện')
  await student.close()
  expect(leaks).toEqual([])
})

test('the sample data can be put back after a visitor changed it', async ({ page }) => {
  await page.goto('/demo/lessons')
  await expect(page.getByText('At the fruit shop', { exact: true })).toBeVisible({ timeout: 30_000 })
  const names = () => page.evaluate(async () => (await (await fetch('/demo/api/lessons')).json()).map(item => item.name).sort())
  const before = await names()
  await page.evaluate(async () => {
    const listed = await fetch('/demo/api/lessons')
    const generation = listed.headers.get('X-Storage-Generation')
    for (const { id, revision } of await listed.json()) await fetch('/demo/api/lessons/' + id + '/delete', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Storage-Generation': generation }, body: JSON.stringify({ revision }) })
  })
  expect(await names()).toEqual([])
  await page.goto('/demo/')
  await page.getByRole('button', { name: 'Làm mới dữ liệu' }).click()
  const dialog = page.getByRole('dialog', { name: 'Làm mới dữ liệu mẫu?' })
  await dialog.getByRole('button', { name: 'Làm mới', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect.poll(names).toEqual(before)
})

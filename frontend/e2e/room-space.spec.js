import { expect, test } from '@playwright/test'

// Trong phòng học thật: cô mở không gian thì bé mới vào đổi sao được, cô đóng thì đồ và sao vẫn còn nguyên.
const look = { skin: '#f8d3b4', hair: 'bob', hairColor: '#3a2a2a', eyes: 'round', top: 'tee', topColor: '#5b8ed6',
  bottom: 'shorts', shoes: 'sneaker', hat: 'none', glasses: 'none', back: 'none', hand: 'none' }

async function api(page, baseURL, path, data) {
  const response = await page.request.post('/api/' + path, { headers: { Origin: baseURL }, data })
  expect(response.ok(), path + ' ' + response.status()).toBe(true)
  return response.json()
}
const read = async (page, id) => (await page.request.get('/api/pupils/' + id)).json()
const spentOn = state => state.spent

async function pupil(page, baseURL, name, stars, extra = {}) {
  await api(page, baseURL, 'teacher-session', {})
  const child = await api(page, baseURL, 'pupils', { name, note: 'ghi chú riêng của cô', gender: 'girl',
    state: { look, owned: [], rooms: ['bedroom'], walls: {}, pal: '', petAcc: {}, wish: '', spent: 0, ...extra } })
  for (let i = 0; i < stars; i++) await api(page, baseURL, 'pupils/' + child.id + '/gift', {})
  return child
}

async function classroom(page, baseURL, pupils) {
  const cards = [['rabbit', 'Thỏ', 'a1'], ['cow', 'Bò', 'a3'], ['pig', 'Heo', 'a4']]
    .map(([word, meaning, value]) => ({ word, meaning, picture: { kind: 'ANIMAL', value }, readPrompt: '' }))
  const listed = await page.request.get('/api/lessons')
  const lesson = await page.request.post('/api/lessons', { headers: { Origin: baseURL, 'X-Storage-Generation': listed.headers()['x-storage-generation'] },
    data: { name: 'Farm', note: '', cards } })
  const room = await api(page, baseURL, 'lessons/' + (await lesson.json()).id + '/rooms', { mode: 'PICTURE_WORD', choiceCount: 2, teacherName: 'Mai',
    introduceWords: false, oneToOne: pupils.length === 1, pupilIds: pupils.map(child => child.id) })
  return room.room.code
}

async function enter(browser, baseURL, code, name, viewport) {
  const page = await browser.newPage({ baseURL, viewport })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/join/' + code)
  await page.getByRole('button', { name: 'Vào lớp: ' + name }).click()
  await expect(page.locator('.lobby-savings')).toBeVisible()
  return page
}
const open = page => page.getByRole('button', { name: 'Mở không gian của bé' })
const close = page => page.getByRole('button', { name: 'Đóng không gian của bé' })
const world = page => page.locator('.room-space .kw')
async function swap(page, name, price) {
  await page.getByRole('button', { name }).first().click()
  await page.getByRole('button', { name: 'Đổi ' + price, exact: true }).click()
}

test('each child shops on their own screen only while the teacher keeps the space open', async ({ page: teacher, browser, baseURL }) => {
  const errors = []
  const an = await pupil(teacher, baseURL, 'An', 45), bo = await pupil(teacher, baseURL, 'Bo', 25, { wish: 'teddy' })
  const code = await classroom(teacher, baseURL, [an, bo])
  const first = await enter(browser, baseURL, code, 'An', { width: 640, height: 720 })
  const second = await enter(browser, baseURL, code, 'Bo', { width: 390, height: 844 })
  for (const page of [teacher, first, second]) page.on('pageerror', error => errors.push(error.message))
  await expect(second.locator('.wish-goal')).toContainText('Con đủ sao rồi!')
  await expect(first.getByRole('button', { name: 'Vào phòng của con' })).toHaveCount(0)
  const denied = await first.request.get('/api/rooms/' + code + '/my-space')
  expect((await denied.json()).code).toBe('SPACE_CLOSED')

  await teacher.goto('/teacher/' + code)
  await open(teacher).click()
  await expect(teacher.locator('.room-space-open')).toBeVisible()
  for (const page of [first, second]) await expect(world(page)).toBeVisible({ timeout: 15000 })
  const own = await (await first.request.get('/api/rooms/' + code + '/my-space')).json()
  expect([own.name, own.note]).toEqual(['An', ''])
  for (const page of [first, second]) expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

  await swap(first, /^teddy bear,/, 20)
  await swap(second, /^rug,/, 20)
  await expect(first.locator('.kw-wallet')).toHaveText('25')
  await expect(second.locator('.kw-wallet')).toHaveText('5')
  await expect(teacher.locator('.roster-rewards').first()).toContainText('ví 25 sao')
  await expect(teacher.locator('.roster-rewards').nth(1)).toContainText('ví 5 sao')

  // Cô tặng sao trong lúc bé đang đổi đồ.
  await teacher.getByRole('button', { name: 'Thưởng sao cho An' }).click()
  await expect(first.locator('.kw-wallet')).toHaveText('26')

  // Bé tự ra phòng chờ rồi vào lại được khi cô còn mở.
  await first.getByRole('button', { name: 'Con xong rồi, về phòng chờ' }).click()
  await first.getByRole('button', { name: 'Vào phòng của con' }).click()
  await expect(first.locator('[data-actor="teddy"]')).toBeVisible()

  // Vừa đổi xong thì cô bắt đầu trò mới: món vừa đổi không mất.
  await swap(first, /^rug,/, 20)
  await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  for (const page of [first, second]) await expect(page.locator('.play-board').first()).toBeVisible()
  await expect(world(first)).toHaveCount(0)
  await expect.poll(async () => (await read(teacher, an.id)).state.owned).toEqual(expect.arrayContaining(['teddy', 'rug']))
  const saved = await read(teacher, an.id)
  expect([saved.earned, spentOn(saved.state)]).toEqual([46, 40])
  expect((await (await first.request.get('/api/rooms/' + code + '/my-space')).json()).code).toBe('SPACE_CLOSED')

  // Hết trò: bé thấy ví của mình, cô mở lại được từ màn tổng kết.
  await teacher.getByRole('button', { name: 'Kết thúc sớm' }).click()
  await teacher.getByRole('button', { name: 'Kết thúc và xem tổng kết' }).click()
  await expect(first.locator('.student-completion-totals')).toContainText('Ví của con')
  await open(teacher).click()
  await expect(world(first)).toBeVisible()
  await close(teacher).click()
  await expect(first.getByRole('button', { name: 'Xem lại kết quả' })).toBeVisible()
  expect(errors).toEqual([])
  await first.close(); await second.close()
})

test('a shaky connection and a teacher shopping at the same time lose neither stars nor items', async ({ page: teacher, browser, baseURL }) => {
  const an = await pupil(teacher, baseURL, 'An', 65)
  const code = await classroom(teacher, baseURL, [an])
  const child = await enter(browser, baseURL, code, 'An', { width: 1280, height: 720 })
  await api(teacher, baseURL, 'rooms/' + code + '/space', { open: true })
  await expect(world(child)).toBeVisible({ timeout: 15000 })

  // Máy chủ đã lưu nhưng câu trả lời bị mất trên đường về, rồi mạng đứt hẳn một lần.
  let turn = 0
  await child.route('**/my-space', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    if (++turn === 1) { await route.fetch(); return route.abort() }
    return turn === 2 ? route.abort() : route.continue()
  })
  await swap(child, /^teddy bear,/, 20)
  await expect(child.locator('.kw-wallet')).toHaveText('45')
  await expect.poll(() => turn, { timeout: 15000 }).toBeGreaterThanOrEqual(3)
  await expect(child.locator('.room-space > .ui-feedback')).toHaveCount(0)
  expect(spentOn((await read(teacher, an.id)).state)).toBe(20)

  // Cô đổi hộ một món từ trang của cô, ngay sau đó bé đổi món khác từ bản cũ hơn.
  const seen = await read(teacher, an.id)
  await api(teacher, baseURL, 'pupils/' + an.id + '/state', { revision: seen.revision, state: { ...seen.state, owned: [...seen.state.owned, 'plant'], spent: 36 } })
  await swap(child, /^rug,/, 20)
  await expect.poll(async () => (await read(teacher, an.id)).state.owned).toEqual(expect.arrayContaining(['teddy', 'plant', 'rug']))
  expect(spentOn((await read(teacher, an.id)).state)).toBe(56)
  await expect(child.locator('.kw-wallet')).toHaveText('9')
  for (const item of ['teddy', 'plant', 'rug']) await expect(child.locator('[data-actor="' + item + '"]')).toBeVisible()

  // Sao không tự sinh ra: máy chủ từ chối món chưa trả đủ sao.
  const now = await read(teacher, an.id)
  const cheat = await child.request.post('/api/rooms/' + code + '/my-space', { headers: { Origin: baseURL },
    data: { revision: now.revision, state: { ...now.state, owned: [...now.state.owned, 'lamp'] } } })
  expect((await cheat.json()).code).toBe('PUPIL_PRICE')
  await child.close()
})

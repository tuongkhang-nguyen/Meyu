import { expect, test } from '@playwright/test'

// Trọn luồng trên máy chủ thật: tạo bé, chọn bé cho phòng, bé vào lớp, sao giữ lại, đổi đồ mới trừ sao.
const look = { skin: '#f8d3b4', hair: 'bob', hairColor: '#3a2a2a', eyes: 'round', top: 'tee', topColor: '#5b8ed6',
  bottom: 'shorts', shoes: 'sneaker', hat: 'none', glasses: 'none', back: 'none', hand: 'none' }
const kidFace = page => page.locator('svg[viewBox="38 -8 164 164"]')

async function pupil(page, baseURL, name) {
  const headers = { Origin: baseURL }
  expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  const response = await page.request.post('/api/pupils', { headers, data: { name, note: '', gender: 'girl',
    state: { look, owned: [], rooms: ['bedroom'], walls: {}, pal: '', petAcc: {}, wish: '', spent: 0 } } })
  expect(response.status()).toBe(201)
  return response.json()
}
const read = async (page, id) => (await page.request.get('/api/pupils/' + id)).json()

async function lessonRoom(page, baseURL, data) {
  const headers = { Origin: baseURL }
  const cards = [['rabbit', 'Thỏ', 'a1'], ['cow', 'Bò', 'a3'], ['pig', 'Heo', 'a4'], ['duck', 'Vịt', 'a2']]
    .map(([word, meaning, value]) => ({ word, meaning, picture: { kind: 'ANIMAL', value }, readPrompt: '' }))
  const listed = await page.request.get('/api/lessons')
  const lesson = await page.request.post('/api/lessons', { headers: { ...headers, 'X-Storage-Generation': listed.headers()['x-storage-generation'] },
    data: { name: 'Farm', note: '', cards } })
  expect(lesson.ok()).toBe(true)
  const room = await page.request.post('/api/lessons/' + (await lesson.json()).id + '/rooms', { headers, data: { choiceCount: 2, teacherName: 'Mai', introduceWords: false, ...data } })
  expect(room.status()).toBe(201)
  return (await room.json()).room.code
}

test('the teacher creates a child, picks it for the room and the stars stay for the next lesson', async ({ page: teacher, browser, baseURL }) => {
  const errors = []
  const child = await browser.newPage({ baseURL, viewport: { width: 640, height: 720 } })
  for (const page of [teacher, child]) page.on('pageerror', error => errors.push(error.message))
  await teacher.emulateMedia({ reducedMotion: 'reduce' })
  await teacher.goto('/lessons?view=world')
  await teacher.getByRole('button', { name: /Tạo bé mới/ }).click()
  await teacher.getByLabel('Tên gọi của bé').fill('Mây')
  await teacher.getByRole('radio', { name: 'Bé gái' }).check()
  await teacher.getByRole('button', { name: 'Tạo bé', exact: true }).click()
  await expect(teacher.getByRole('status').filter({ hasText: 'Đã tạo bé Mây' })).toBeVisible()

  await lessonRoom(teacher, baseURL, { mode: 'PICTURE_WORD' })
  await teacher.goto('/lessons')
  await teacher.getByRole('button', { name: 'Tạo phòng' }).first().click()
  const form = teacher.getByRole('form', { name: 'Thông tin phòng học' })
  await form.getByLabel('Tên giáo viên').fill('Mai')
  await expect(form.getByText('Chưa chọn bé: bé tự nhập tên')).toBeVisible()
  await form.getByRole('checkbox', { name: 'Mây' }).check()
  await form.getByRole('checkbox', { name: 'Giới thiệu từ trước khi chơi' }).uncheck()
  await form.getByRole('button', { name: 'Mở phòng' }).click()
  await teacher.waitForURL(/\/teacher\//)
  await expect(teacher.locator('.room-seats')).toContainText('Đang chờ bé vào')
  const code = teacher.url().split('/').at(-1)

  await child.goto('/join/' + code)
  await expect(child.getByRole('textbox', { name: 'Nhập tên của con' })).toHaveCount(0)
  await expect(child.locator('.avatar-picker')).toHaveCount(0)
  await child.getByRole('button', { name: 'Vào lớp: Mây' }).click()
  await expect(child.getByRole('heading', { name: 'Chào mừng Mây!' })).toBeVisible()
  await expect(child.getByRole('button', { name: 'Đổi nhân vật' })).toHaveCount(0)
  await expect(child.getByRole('button', { name: 'Đặt tên của con' })).toHaveCount(0)
  await expect(child.locator('.lobby-savings')).toHaveText('Con có 0 sao để đổi đồ')
  await expect(teacher.locator('.room-seats')).toContainText('Đã vào phòng')

  await teacher.getByRole('button', { name: 'Thưởng sao cho Mây' }).click()
  await expect(child.locator('.lobby-savings')).toHaveText('Con có 1 sao để đổi đồ')
  for (let i = 0; i < 24; i++) {
    const { players } = await (await teacher.request.get('/api/rooms/' + code)).json()
    await teacher.request.post('/api/rooms/' + code + '/players/' + players[0].id + '/reward', { headers: { Origin: baseURL }, data: { requestId: crypto.randomUUID() } })
  }
  await expect(child.locator('.lobby-savings')).toHaveText('Con có 25 sao để đổi đồ')
  await teacher.request.post('/api/rooms/' + code + '/commands', { headers: { Origin: baseURL }, data: { command: 'CLOSE' } })
  await expect(child.getByRole('heading', { name: 'See you next time!' })).toBeVisible()

  await teacher.goto('/lessons?view=world')
  await teacher.getByRole('group', { name: 'Chọn bé' }).getByRole('button', { name: 'Mây' }).click()
  await expect(teacher.locator('.world-savings strong')).toHaveText('25')
  await teacher.getByRole('button', { name: /^teddy bear,/ }).click()
  await teacher.getByRole('button', { name: 'Đổi 20' }).click()
  await expect(teacher.locator('.world-savings strong')).toHaveText('5')
  await expect(teacher.getByText('Mọi thay đổi được lưu tự động.')).toBeVisible()
  await teacher.reload()
  await expect(teacher.locator('.world-savings strong')).toHaveText('5')
  await expect(teacher.locator('[data-actor="teddy"]')).toBeVisible()
  expect(errors).toEqual([])
  await child.close()
})

test('a group picks its own characters and strangers cannot take a seat', async ({ page: teacher, browser, baseURL }) => {
  const an = await pupil(teacher, baseURL, 'An'), bo = await pupil(teacher, baseURL, 'Bo'), cam = await pupil(teacher, baseURL, 'Cam')
  const code = await lessonRoom(teacher, baseURL, { mode: 'PICTURE_WORD', oneToOne: false, pupilIds: [an.id, bo.id] })
  const first = await browser.newPage({ baseURL }), second = await browser.newPage({ baseURL, viewport: { width: 390, height: 800 } })
  await first.goto('/join/' + code)
  await first.getByRole('button', { name: 'Vào lớp: An' }).click()
  await second.goto('/join/' + code)
  await expect(second.getByRole('button', { name: 'An đã vào lớp' })).toBeDisabled()
  await second.getByRole('button', { name: 'Vào lớp: Bo' }).click()
  await expect(second.locator('.lobby-classmates')).toContainText('An')
  const denied = await (await browser.newContext({ baseURL })).request.post('/api/rooms/' + code + '/join', { headers: { Origin: baseURL }, data: { avatar: 'rabbit', name: 'Khách' } })
  expect((await denied.json()).code).toBe('PUPIL_NOT_IN_ROOM')

  await teacher.goto('/teacher/' + code)
  await teacher.getByRole('button', { name: 'Đổi bé' }).click()
  const dialog = teacher.getByRole('dialog', { name: 'Chọn bé học hôm nay' })
  await expect(dialog.getByRole('checkbox', { name: 'An' }).first()).toBeDisabled()
  await dialog.locator('label', { hasText: 'Cam' }).first().click()
  await dialog.getByRole('button', { name: 'Lưu lựa chọn' }).click()
  await expect(teacher.locator('.room-seats')).toContainText('Cam')

  await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  for (const page of [first, second]) {
    await expect(page.locator('.avatar-tag')).toBeVisible()
    await expect(page.locator('.class-avatars').locator(kidFace(page))).toHaveCount(2)
  }
  expect((await read(teacher, cam.id)).earned).toBe(0)
  await first.close(); await second.close()
})

for (const gameplay of ['CLASSIC', 'ADVENTURE']) test('the child drives the Word Race kart: ' + gameplay, async ({ page: teacher, browser, baseURL }) => {
  const an = await pupil(teacher, baseURL, 'An')
  const code = await lessonRoom(teacher, baseURL, { mode: 'WORD_RACE', raceQuestions: 0, pupilIds: [an.id],
    raceSettings: { mode: 'CUSTOM', types: ['PICTURE_WORD'], gameplay } })
  const errors = []
  const child = await browser.newPage({ baseURL })
  for (const page of [teacher, child]) page.on('pageerror', error => errors.push(error.message))
  await child.goto('/join/' + code)
  await child.getByRole('button', { name: 'Vào lớp: An' }).click()
  await teacher.goto('/teacher/' + code)
  await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await expect(child.locator('svg svg').locator(kidFace(child)).first()).toBeVisible({ timeout: 15000 })
  expect(errors).toEqual([])
  await child.close()
})

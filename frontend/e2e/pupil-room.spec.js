import { expect, test } from '@playwright/test'
import { endGame, nameChild, roomOptions } from './room-entry.js'
import { apiHeaders } from './storage-generation.js'

// Trọn luồng trên máy chủ thật: tạo bé, chọn bé cho phòng, bé vào lớp, sao giữ lại, đổi đồ mới trừ sao.
const look = { skin: '#f8d3b4', hair: 'bob', hairColor: '#3a2a2a', eyes: 'round', top: 'tee', topColor: '#5b8ed6',
  bottom: 'shorts', shoes: 'sneaker', hat: 'none', glasses: 'none', back: 'none', hand: 'none' }
const kidFace = page => page.locator('svg[viewBox="38 -8 164 164"]')

async function pupil(page, baseURL, name) {
  const headers = apiHeaders(baseURL)
  expect((await page.request.post('/api/teacher-session', { headers, data: {} })).ok()).toBe(true)
  const response = await page.request.post('/api/pupils', { headers, data: { name, note: '', gender: 'girl',
    state: { look, owned: [], rooms: ['bedroom'], walls: {}, pal: '', petAcc: {}, wish: '', spent: 0 } } })
  expect(response.status()).toBe(201)
  return response.json()
}
const read = async (page, id) => (await page.request.get('/api/pupils/' + id)).json()

async function lessonRoom(page, baseURL, data) {
  const headers = apiHeaders(baseURL)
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
  await form.getByRole('button', { name: 'Mở phòng' }).click()
  await expect(form.getByRole('alert')).toContainText('Cô chọn bé học hôm nay nhé')
  expect(new URL(teacher.url()).pathname).toBe('/lessons')
  await form.getByRole('checkbox', { name: 'Mây' }).check()
  await roomOptions(form, { intro: false, autoReveal: false })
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
    await teacher.request.post('/api/rooms/' + code + '/players/' + players[0].id + '/reward', { headers: apiHeaders(baseURL), data: { requestId: crypto.randomUUID() } })
  }
  await expect(child.locator('.lobby-savings')).toHaveText('Con có 25 sao để đổi đồ')
  await teacher.request.post('/api/rooms/' + code + '/commands', { headers: apiHeaders(baseURL), data: { command: 'CLOSE' } })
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

test('a 1–1 room needs a child, who can be created in the form, and a trial lesson keeps no stars', async ({ page: teacher, browser, baseURL }, testInfo) => {
  await pupil(teacher, baseURL, 'Tí')
  await lessonRoom(teacher, baseURL, { mode: 'PICTURE_WORD' })
  await teacher.goto('/lessons')
  await teacher.getByRole('button', { name: 'Tạo phòng' }).first().click()
  const form = teacher.getByRole('form', { name: 'Thông tin phòng học' })
  await form.getByLabel('Tên giáo viên').fill('Mai')
  const open = form.getByRole('button', { name: 'Mở phòng' }), trial = form.getByRole('checkbox', { name: 'Bé học thử' })
  await open.click()
  await expect(form.getByRole('alert')).toBeVisible()
  await form.screenshot({ path: testInfo.outputPath('ask.png') })

  // Tạo bé ngay tại chỗ. Trùng tên thì có thêm ô ghi chú, phím Enter không được mở phòng.
  await form.getByRole('button', { name: 'Tạo bé mới' }).click()
  const create = form.getByRole('group', { name: 'Tạo bé mới' })
  await expect(create.getByLabel('Tên gọi của bé')).toBeFocused()
  await create.getByLabel('Tên gọi của bé').fill('tí')
  await create.getByLabel(/Đã có một bé tên Tí/).fill('Lớp thứ 7')
  await expect(create.getByRole('button', { name: 'Tạo bé' })).toBeDisabled()
  await create.getByRole('radio', { name: 'Bé trai' }).check()
  for (const width of [1280, 360]) {
    await teacher.setViewportSize({ width, height: 760 })
    expect(await teacher.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await form.screenshot({ path: testInfo.outputPath('create-' + width + '.png') })
  }
  await teacher.setViewportSize({ width: 1280, height: 720 })
  await create.getByLabel('Tên gọi của bé').press('Enter')
  await expect(create).toHaveCount(0)
  await expect(form.getByRole('status').filter({ hasText: 'Đã tạo bé tí' })).toBeVisible()
  const made = form.getByRole('checkbox', { name: /tí\s*Lớp thứ 7/ })
  await expect(made).toBeChecked()
  await expect(form.getByRole('alert')).toHaveCount(0)
  const [saved] = (await (await teacher.request.get('/api/pupils')).json()).filter(item => item.note === 'Lớp thứ 7')
  expect([saved.name, saved.gender, saved.state.look.hair, saved.state.spent]).toEqual(['tí', 'boy', 'short', 0])

  // Học thử và chọn bé loại trừ nhau. Lớp nhiều bé thì khóa phần chọn bé.
  await trial.check()
  await expect(made).not.toBeChecked()
  await made.check()
  await expect(trial).not.toBeChecked()
  await form.getByRole('radio', { name: /^Lớp nhiều bé/ }).check()
  for (const choice of [made, trial]) {
    await expect(choice).toBeDisabled()
    await expect(choice).not.toBeChecked()
  }
  await expect(form.getByRole('button', { name: 'Tạo bé mới' })).toBeDisabled()
  await form.screenshot({ path: testInfo.outputPath('group.png') })
  await form.getByRole('radio', { name: /^Lớp 1–1/ }).check()
  await expect(made).toBeChecked()
  await form.getByRole('combobox', { name: 'Kiểu chơi' }).selectOption('WORD_RACE')
  await expect(form.getByRole('radio', { name: /^Lớp nhiều bé/ })).toBeDisabled()
  await form.getByRole('combobox', { name: 'Kiểu chơi' }).selectOption('PICTURE_WORD')
  await trial.check()
  await open.click()
  await teacher.waitForURL(/\/teacher\//)
  await expect(teacher.locator('.room-seats')).toContainText('Cô chưa chọn bé')
  const child = await browser.newPage({ baseURL })
  await child.goto('/join/' + teacher.url().split('/').at(-1))
  await nameChild(child, 'Khách')
  await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
  await expect(teacher.getByRole('button', { name: 'Thưởng sao cho Khách' })).toBeVisible()

  // Bé tạo ngay trong hộp chọn bé ở phòng chờ được gắn với bé đang học.
  await teacher.locator('.room-seats').getByRole('button', { name: 'Chọn bé' }).click()
  const dialog = teacher.getByRole('dialog', { name: 'Chọn bé học hôm nay' })
  await expect(dialog.getByRole('checkbox', { name: 'Bé học thử' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Tạo bé mới' }).click()
  await dialog.getByLabel('Tên gọi của bé').fill('Khách')
  await dialog.getByRole('radio', { name: 'Bé gái' }).check()
  await dialog.getByRole('button', { name: 'Tạo bé', exact: true }).click()
  await expect(dialog.getByRole('checkbox', { name: 'Khách' })).toBeChecked()
  await dialog.getByRole('button', { name: 'Lưu lựa chọn' }).click()
  await expect(teacher.locator('.room-seats')).toContainText('Đã vào phòng')
  await expect(child.locator('.lobby-savings')).toHaveText('Con có 0 sao để đổi đồ')
  await child.close()
})

test('a class of many children opens without choosing any child and has no kid space', async ({ page: teacher, browser, baseURL }) => {
  await pupil(teacher, baseURL, 'Mít')
  await lessonRoom(teacher, baseURL, { mode: 'PICTURE_WORD' })
  await teacher.goto('/lessons')
  await teacher.getByRole('button', { name: 'Tạo phòng' }).first().click()
  const form = teacher.getByRole('form', { name: 'Thông tin phòng học' })
  await form.getByLabel('Tên giáo viên').fill('Mai')
  await form.getByRole('radio', { name: /^Lớp nhiều bé/ }).check()
  await roomOptions(form, { intro: false, autoReveal: false })
  await form.getByRole('button', { name: 'Mở phòng' }).click()
  await teacher.waitForURL(/\/teacher\//)
  const code = teacher.url().split('/').at(-1), child = await browser.newPage({ baseURL })
  await child.goto('/join/' + code)
  await nameChild(child, 'Mít')
  await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
  await expect(child.locator('.lobby-savings')).toHaveCount(0)
  const nothing = async () => {
    await expect(teacher.locator('.room-seats')).toHaveCount(0)
    for (const name of ['Chọn bé', 'Chọn bé để đổi sao', 'Chọn bé học', 'Mở không gian của bé']) await expect(teacher.getByRole('button', { name, exact: true, includeHidden: true })).toHaveCount(0)
    await expect(teacher.getByText('Không gian của bé')).toHaveCount(0)
  }
  await expect(teacher.getByRole('button', { name: 'Thưởng sao cho Mít' })).toBeVisible()
  await nothing()
  await teacher.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await expect(child.locator('.avatar-tag')).toBeVisible()
  await nothing()
  await endGame(teacher)
  await expect(teacher.getByRole('button', { name: 'Chơi lại' })).toBeVisible()
  await nothing()

  // Mở trò khác: chọn sẵn đúng kiểu lớp của phòng đang mở. Đổi kiểu lớp thì phải mở phòng mới.
  const [lesson] = await (await teacher.request.get('/api/lessons')).json()
  await teacher.goto('/lessons?view=study&game=PICTURE_WORD&source=lessons&saved=' + lesson.id + '&configure=1')
  const next = teacher.getByRole('form', { name: 'Thông tin phòng học' }), current = next.getByRole('button', { name: /Dùng phòng hiện tại/ })
  await expect(next.getByRole('radio', { name: /^Lớp nhiều bé/ })).toBeChecked()
  await expect(current).toBeEnabled()
  await next.getByRole('radio', { name: /^Lớp 1–1/ }).check()
  await expect(current).toBeDisabled()
  await expect(next.getByText('là lớp nhiều bé')).toBeVisible()
  await next.getByRole('radio', { name: /^Lớp nhiều bé/ }).check()
  await current.click()
  await teacher.waitForURL('**/teacher/' + code)
  await child.close()
})

test('a child chosen for the room that is already open is recognised and can spend stars', async ({ page: teacher, browser, baseURL }) => {
  await pupil(teacher, baseURL, 'Na')
  const code = await lessonRoom(teacher, baseURL, { mode: 'PICTURE_WORD', oneToOne: true })
  await teacher.goto('/teacher/' + code)
  const child = await browser.newPage({ baseURL, viewport: { width: 640, height: 720 } })
  await child.goto('/join/' + code)
  await nameChild(child, 'Bé')
  await child.getByRole('button', { name: 'Chọn Thỏ', exact: true }).click()
  await expect(teacher.getByRole('button', { name: 'Thưởng sao cho Bé' })).toBeVisible()
  await teacher.getByRole('button', { name: 'Thưởng sao cho Bé' }).click()

  const [lesson] = await (await teacher.request.get('/api/lessons')).json()
  await teacher.goto('/lessons?view=study&game=PICTURE_WORD&source=lessons&saved=' + lesson.id + '&configure=1')
  const form = teacher.getByRole('form', { name: 'Thông tin phòng học' })
  await form.getByRole('button', { name: /Dùng phòng hiện tại/ }).click()
  await expect(form.getByRole('alert')).toContainText('Cô chọn bé học hôm nay nhé')
  await form.getByRole('checkbox', { name: 'Na' }).check()
  await form.getByRole('button', { name: /Dùng phòng hiện tại/ }).click()
  await teacher.waitForURL('**/teacher/' + code)
  await expect(teacher.locator('.room-seats')).toContainText('Đã vào phòng')
  await expect(child.getByRole('heading', { name: 'Chào mừng Na!' })).toBeVisible()
  await expect(child.locator('.lobby-savings')).toHaveText('Con có 1 sao để đổi đồ')
  await teacher.getByRole('button', { name: 'Mở không gian của bé' }).click()
  await expect(child.locator('.room-space')).toBeVisible()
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
  const denied = await (await browser.newContext({ baseURL })).request.post('/api/rooms/' + code + '/join', { headers: apiHeaders(baseURL), data: { avatar: 'rabbit', name: 'Khách' } })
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

test('a long pupil list stays easy to search and choose from', async ({ page: teacher, baseURL }, testInfo) => {
  for (const name of ['Tôm', 'Bống', 'Đức Anh', 'Gia Hân', 'Khánh Vy', 'Minh Khôi', 'Thảo Nguyên', 'Phương Linh', 'Hải Đăng', 'Ngọc Diệp', 'Quang Huy', 'Bảo Châu',
    'Hoàng Long', 'Mộc Trà', 'Nhật Minh', 'Tuệ An', 'Hà My', 'An Nhiên', 'Thiên Ân', 'Khôi Nguyên', 'Zuzu']) await pupil(teacher, baseURL, name)
  await lessonRoom(teacher, baseURL, { mode: 'PICTURE_WORD' })
  await teacher.goto('/lessons')
  await teacher.getByRole('button', { name: 'Tạo phòng' }).first().click()
  const form = teacher.getByRole('form', { name: 'Thông tin phòng học' })
  await form.getByLabel('Tên giáo viên').fill('Mai')
  const search = form.getByLabel('Tìm bé'), list = form.locator('.pupil-choices'), hint = form.locator('.pupil-hint')
  const trial = form.getByRole('checkbox', { name: 'Bé học thử' }), create = form.getByRole('button', { name: 'Tạo bé mới' })

  for (const width of [1366, 768, 360]) {
    await teacher.setViewportSize({ width, height: 768 })
    await search.scrollIntoViewIfNeeded()
    expect(await teacher.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    const widths = await list.locator('label').evaluateAll(items => items.map(item => Math.round(item.getBoundingClientRect().width)))
    expect(Math.max(...widths) - Math.min(...widths), 'equal columns at ' + width).toBeLessThanOrEqual(1)
    const box = await list.boundingBox()
    expect(box.height).toBeLessThanOrEqual(400)
    for (const control of [trial, create]) {
      const place = await control.boundingBox()
      expect(place.y + place.height, 'outside the scrolling list at ' + width).toBeLessThanOrEqual(box.y)
    }
    await form.screenshot({ path: testInfo.outputPath('many-' + width + '.png') })
  }
  const names = await list.locator('strong').allTextContents()
  expect(names).toEqual([...names].sort(new Intl.Collator('vi').compare))

  // Tìm không cần gõ dấu. Enter chọn bé duy nhất khớp và không mở phòng.
  await search.fill('duc an')
  await expect(list.locator('strong')).toHaveText(['Đức Anh'])
  await search.press('Enter')
  await expect(form.getByRole('checkbox', { name: 'Đức Anh' })).toBeChecked()
  await search.press('Enter')
  await expect(form.getByRole('checkbox', { name: 'Đức Anh' })).toBeChecked()
  expect(new URL(teacher.url()).pathname).toBe('/lessons')
  await search.fill('zuzu')
  await expect(hint).toContainText('Đã chọn: Đức Anh.')

  // Không có bé cần tìm thì tạo luôn với tên vừa gõ.
  await search.fill('Bé Mới Tinh')
  await expect(form.locator('.pupil-none')).toContainText('Bé Mới Tinh')
  await create.click()
  const quick = form.getByRole('group', { name: 'Tạo bé mới' })
  await expect(quick.getByLabel('Tên gọi của bé')).toHaveValue('Bé Mới Tinh')
  await quick.getByRole('radio', { name: 'Bé gái' }).check()
  await quick.getByRole('button', { name: 'Tạo bé', exact: true }).click()
  await expect(search).toHaveValue('')
  await expect(form.getByRole('checkbox', { name: 'Bé Mới Tinh' })).toBeChecked()
  await trial.check()
  await expect(list.locator(':checked')).toHaveCount(0)
  await expect(hint).not.toContainText('Đã chọn')

  await form.getByRole('radio', { name: /^Lớp nhiều bé/ }).check()
  await expect(list).toHaveCount(0)
  await expect(search).toHaveCount(0)
  await form.getByRole('radio', { name: /^Lớp 1–1/ }).check()
  await search.fill('zu')
  await form.getByRole('checkbox', { name: 'Zuzu' }).check()
  await form.getByRole('button', { name: 'Mở phòng' }).click()
  await teacher.waitForURL(/\/teacher\//)

  // Mở lại hộp chọn bé thì thấy ngay bé đang được chọn, dù bé nằm cuối danh sách.
  await teacher.setViewportSize({ width: 360, height: 740 })
  await teacher.locator('.room-seats').getByRole('button', { name: 'Đổi bé' }).click()
  const dialog = teacher.getByRole('dialog', { name: 'Chọn bé học hôm nay' })
  await expect(dialog.getByRole('checkbox', { name: 'Zuzu' })).toBeChecked()
  const [frame, seat] = [await dialog.locator('.pupil-choices').boundingBox(), await dialog.locator('label', { hasText: 'Zuzu' }).boundingBox()]
  expect(seat.y).toBeGreaterThanOrEqual(frame.y)
  expect(seat.y + seat.height).toBeLessThanOrEqual(frame.y + frame.height)
  await dialog.screenshot({ path: testInfo.outputPath('many-dialog.png') })
})

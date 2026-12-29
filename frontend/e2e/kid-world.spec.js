import { expect, test } from '@playwright/test'
import { allItems } from '../src/kid-world/catalog.js'
import { createKid, sampleKids } from '../src/kid-world/kid-state.js'

const url = '/lessons?view=world&mode=demo'
const kids = page => page.getByRole('group', { name: 'Chọn bé' })
const groups = page => page.getByRole('group', { name: 'Nhóm đồ' })
const wallet = (page, stars) => expect(page.locator('.kw-wallet')).toHaveAccessibleName(stars + ' sao trong ví')
const actor = (page, id) => page.locator('[data-actor="' + id + '"]')
const openTab = (page, name) => page.getByRole('navigation', { name: 'Không gian của con' }).getByRole('button', { name, exact: true }).click()

const realStars = page => page.getByRole('checkbox', { name: 'Sao không giới hạn' }).uncheck()

async function start(page, name, unlimited = false) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url)
  if (!unlimited) await realStars(page)
  await kids(page).getByRole('button', { name }).click()
  return errors
}

test('home opens the preview and the star rule pays the chosen child', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Khu giáo viên' }).getByRole('link', { name: 'Không gian của bé' }).click()
  await expect(page.getByRole('heading', { name: /Không gian của bé/ })).toBeVisible()
  await page.getByRole('button', { name: 'Bé mẫu để thử' }).click()
  await realStars(page)
  await kids(page).getByRole('button', { name: /^Bo/ }).click()
  await wallet(page, 40)
  for (const [game, total] of [['Đúng hết 10 câu', 66], ['Đúng ngay 8 câu, sửa đúng 2', 89], ['Sai hết 10 câu', 92], ['Chơi lại trò vừa chơi', 95]]) {
    await page.getByLabel('Kết quả một trò 10 câu').selectOption({ label: game })
    await page.getByRole('button', { name: 'Chơi xong một trò' }).click()
    await wallet(page, total)
  }
  await page.getByRole('button', { name: 'Tặng 1 sao' }).click()
  await wallet(page, 96)
  await kids(page).getByRole('button', { name: /^An/ }).click()
  await wallet(page, 124)
})

test('a new child buys the first item, sees it at its fixed spot and can undo', async ({ page }) => {
  const errors = await start(page, /^Bo/)
  await expect(page.getByRole('heading', { name: 'Vừa với con' })).toBeVisible()
  await page.getByRole('button', { name: /^teddy bear,/ }).click()
  await expect(actor(page, 'teddy')).toHaveCount(0)
  await page.getByRole('button', { name: 'Đổi 20' }).click()
  await expect(actor(page, 'teddy')).toBeVisible()
  await expect(page.getByText('Món đồ đầu tiên của con đấy!')).toBeVisible()
  await wallet(page, 20)
  await page.reload()
  await realStars(page)
  await wallet(page, 20)
  await expect(actor(page, 'teddy')).toBeVisible()
  await page.getByRole('button', { name: /^picture,/ }).click()
  await page.getByRole('button', { name: 'Đổi 10' }).click()
  await wallet(page, 10)
  await page.getByRole('button', { name: 'Quay lại bước trước' }).click()
  await wallet(page, 20)
  await expect(actor(page, 'painting')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('the demo starts with unlimited stars and choosing things stays silent', async ({ page }) => {
  await page.addInitScript(() => {
    window.spoken = []
    speechSynthesis.speak = utterance => window.spoken.push(utterance.text)
  })
  const errors = await start(page, /^Bo/, true)
  await expect(page.locator('.kw-wallet')).toHaveAccessibleName('Sao không giới hạn')
  await expect(page.getByRole('button', { name: 'Chơi xong một trò' })).toHaveCount(0)
  await page.getByRole('button', { name: /^lamp,/ }).click()
  await page.getByRole('button', { name: 'Đổi 40' }).click()
  await actor(page, 'lamp').click()
  await groups(page).getByRole('button', { name: /^Bãi biển/ }).click()
  await page.getByRole('button', { name: 'Mở 150' }).click()
  await page.getByRole('button', { name: /^crab,/ }).click()
  await page.getByRole('button', { name: 'Đổi 20' }).click()
  await expect(actor(page, 'crab')).toBeVisible()
  await openTab(page, 'Thú cưng')
  await groups(page).getByRole('button', { name: /^Rừng trúc của gấu trúc/ }).click()
  await page.getByRole('button', { name: 'Đổi 120' }).click()
  await actor(page, 'home:panda:bamboo').click()
  await expect(page.getByText('The panda eats bamboo.')).toBeVisible()
  await openTab(page, 'Nhân vật')
  await groups(page).getByRole('button', { name: 'Phụ kiện' }).click()
  await expect(page.locator('.kw-wallet')).toHaveText('∞')
  await openTab(page, 'Vườn')
  await page.getByRole('button', { name: 'Bông hoa 1', exact: true }).click()
  await expect(page.getByText('Hoa của con nở đẹp quá!')).toBeVisible()
  expect(await page.evaluate(() => window.spoken)).toEqual([])
  expect(errors).toEqual([])
})

test('stars open a space, a wish tracks what is missing and closed spaces sell nothing', async ({ page }) => {
  const errors = await start(page, /^An/)
  await groups(page).getByRole('button', { name: 'Bãi biển, mở bằng 150 sao' }).click()
  await expect(page.getByText('Bãi biển: còn 26 sao nữa.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Mở/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Ghim', exact: true }).click()
  await expect(page.getByRole('button', { name: /Món con mong muốn: beach/ })).toContainText('Còn 26 sao nữa')
  await openTab(page, 'Vườn')
  await groups(page).getByRole('button', { name: 'Sân vườn, mở bằng 100 sao' }).click()
  await page.getByRole('button', { name: /^birdhouse,/ }).click()
  await expect(page.getByText('Con mở sân vườn trước, rồi đổi món này nhé.')).toBeVisible()
  await page.getByRole('button', { name: 'Mở 100' }).click()
  await wallet(page, 24)
  await expect(groups(page).getByRole('button', { name: 'Sân vườn', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: /^birdhouse,/ }).click()
  await page.getByRole('button', { name: 'Đổi 20' }).click()
  await expect(actor(page, 'birdhouse')).toBeVisible()
  const undo = page.getByRole('button', { name: 'Quay lại bước trước' })
  await undo.click()
  await undo.click()
  await wallet(page, 124)
  await expect(groups(page).getByRole('button', { name: 'Vườn hoa' })).toHaveAttribute('aria-pressed', 'true')
  expect(errors).toEqual([])
})

test('clothes, pets and the garden respond', async ({ page }) => {
  const errors = await start(page, /^An/)
  await openTab(page, 'Nhân vật')
  await groups(page).getByRole('button', { name: 'Mũ' }).click()
  await page.getByRole('button', { name: /^cap,/ }).click()
  await page.getByRole('button', { name: 'Đổi 20' }).click()
  await expect(page.getByRole('button', { name: /^cap,/ })).toHaveAttribute('aria-pressed', 'true')
  await openTab(page, 'Thú cưng')
  await groups(page).getByRole('button', { name: /^Sân của cún/ }).click()
  // Chưa nhận nuôi thì đồ của thú không được ghi là miễn phí hay đã có.
  await expect(page.locator('.kw-card')).toHaveText(Array(5).fill(/Chưa có$/))
  await page.getByRole('button', { name: 'Đổi 80' }).click()
  await wallet(page, 24)
  await expect(page.locator('.kw-card')).toHaveText(Array(5).fill(/Đã có$/))
  await page.getByRole('button', { name: /^dog food,/ }).last().click()
  await expect(page.getByText('The dog is eating.')).toBeVisible()
  await groups(page).getByRole('button', { name: /^Bờ băng của cánh cụt/ }).click()
  await expect(page.getByRole('button', { name: 'Đổi 100' })).toHaveCount(0)
  await openTab(page, 'Không gian')
  await expect(actor(page, 'pet-dog')).toHaveAccessibleName(/đang đi cùng con/)
  await openTab(page, 'Vườn')
  await groups(page).getByRole('button', { name: 'Chăm vườn' }).click()
  await page.locator('.kw-card').first().click()
  await expect(actor(page, 'me')).toHaveAccessibleName('An: I water the flowers.')
  await wallet(page, 24)
  expect(errors).toEqual([])
})

test('the teacher creates a child who starts empty, and can shop by keyboard', async ({ page }) => {
  await start(page, /^An/)
  await page.getByRole('button', { name: 'Tạo bé mới' }).click()
  const form = page.getByRole('form', { name: 'Tạo bé mới' })
  await form.getByLabel('Tên gọi của bé').fill('Bống')
  await form.getByLabel('Ghi chú của cô').fill('lớp thứ 7')
  await expect(form.getByRole('button', { name: 'Tạo bé' })).toBeDisabled()
  await expect(form.getByRole('group', { name: 'Kiểu tóc' })).toHaveCount(0)
  const hairs = form.getByRole('group', { name: 'Kiểu tóc' }).getByRole('radio')
  const names = () => hairs.evaluateAll(items => items.map(item => item.getAttribute('aria-label')))
  await form.getByRole('radio', { name: 'Bé gái' }).check()
  expect(await names()).toEqual(['Tóc đuôi ngựa', 'Tóc bob', 'Tóc dài', 'Hai búi', 'Tóc tết', 'Tóc xoăn',
    'Tóc hai đuôi', 'Tóc búi cao', 'Hai búi thấp', 'Tóc tết một bên', 'Tóc dài gợn sóng', 'Tóc hai mái', 'Tóc xù bông'])
  await form.getByRole('radio', { name: 'Hai búi', exact: true }).check()
  await form.getByRole('radio', { name: 'Bé trai' }).check()
  expect(await names()).toEqual(['Tóc ngắn', 'Tóc xoăn', 'Tóc dựng', 'Tóc húi cua', 'Tóc úp nồi', 'Tóc vuốt cao',
    'Tóc rẽ ngôi', 'Tóc rối', 'Tóc cạo hai bên', 'Tóc mào gà', 'Tóc hai mái', 'Tóc xù bông'])
  await expect(form.getByRole('radio', { name: 'Tóc ngắn' })).toBeChecked()
  await form.getByRole('radio', { name: 'Bé gái' }).check()
  await expect(form.getByRole('radio', { name: 'Hai búi', exact: true })).toBeChecked()
  await form.getByRole('button', { name: 'Tạo bé' }).click()
  await expect(kids(page).getByRole('button', { name: /^Bống/ })).toHaveAttribute('aria-pressed', 'true')
  await wallet(page, 0)
  await expect(page.locator('[data-actor]')).toHaveCount(1)
  await page.getByLabel('Kết quả một trò 10 câu').selectOption({ label: 'Đúng hết 10 câu' })
  await page.getByRole('button', { name: 'Chơi xong một trò' }).click()
  const rug = page.getByRole('button', { name: /^rug,/ })
  await rug.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Đổi 20' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Đổi 20' })).toHaveCount(0)
  await rug.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(actor(page, 'rug')).toBeVisible()
  await expect(page.locator('.kw-card').first()).toBeFocused()
})

test('children saved before gender existed only show the styles for them', async ({ page }) => {
  const old = [...sampleKids(), createKid({ id: 'kid-1', name: 'Na', look: { hair: 'spiky' } })].map(({ gender, ...kid }) => kid)
  await page.addInitScript(kids => localStorage.setItem('little-english-quest.kidWorldPreview', JSON.stringify({ version: 1, current: 'an', kids })), old)
  await start(page, /^An/, true)
  await openTab(page, 'Nhân vật')
  const card = name => page.getByRole('button', { name })
  await expect(card(/^bob,/)).toBeVisible()
  await expect(card(/^(short hair|spiky hair),/)).toHaveCount(0)
  await kids(page).getByRole('button', { name: /^Na/ }).click()
  await openTab(page, 'Nhân vật')
  await page.getByRole('region', { name: 'Giới tính của Na' }).getByRole('button', { name: 'Bé gái' }).click()
  await expect(page.getByRole('region', { name: 'Giới tính của Na' })).toHaveCount(0)
  await expect(card(/^ponytail,/)).toBeVisible()
  await expect(card(/^(short hair|spiky hair),/)).toHaveCount(0)
})

test('the dressing room opens each group and shows the clothes the child owns', async ({ page }) => {
  const errors = await start(page, /^An/, true)
  await openTab(page, 'Nhân vật')
  await expect(page.locator('[data-stored="hat:bear"]')).toBeVisible()
  await expect(page.locator('[data-stored="hat:flower"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Kệ mũ, mở nhóm Mũ' }).click()
  await expect(groups(page).getByRole('button', { name: 'Mũ', exact: true })).toHaveAttribute('aria-pressed', 'true')
  const bear = page.getByRole('button', { name: /^bear ears,/ })
  for (let turns = 0; turns < 4 && !await bear.count(); turns++) await page.getByRole('button', { name: 'Trang sau' }).click()
  await bear.click()
  await expect(page.locator('[data-stored="hat:bear"]')).toHaveCount(0)
  await expect(page.locator('[data-stored="hat:flower"]')).toBeVisible()
  await page.getByRole('button', { name: 'Dây treo áo, mở nhóm Áo' }).click()
  await page.getByRole('group', { name: 'Phần của Áo' }).getByRole('button', { name: 'Màu', exact: true }).click()
  await page.getByRole('button', { name: /^red,/ }).click()
  await page.getByRole('button', { name: 'Đổi 10' }).click()
  await expect(page.getByRole('button', { name: /^red, đỏ, đang dùng/ })).toBeVisible()
  expect(errors).toEqual([])
})

test('the child walks, uses furniture and plays with a pet', async ({ page }) => {
  const errors = await start(page, /^An/, true)
  const me = actor(page, 'me'), left = id => actor(page, id).evaluate(element => parseFloat(element.style.left))
  await page.getByRole('button', { name: /^bed,/ }).click()
  await page.getByRole('button', { name: 'Đổi 120' }).click()
  await actor(page, 'bed').click()
  await expect(me).toHaveAccessibleName('An: Good night!')
  const stage = page.locator('.kw-stage'), box = await stage.boundingBox()
  await stage.click({ position: { x: box.width * .85, y: box.height * .9 } })
  await expect.poll(() => left('me')).toBeCloseTo(85, 0)
  await expect(me).toHaveAccessibleName(/phím mũi tên/)
  await me.focus()
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => left('me')).toBeCloseTo(73, 0)
  await actor(page, 'lamp').click()
  await expect(page.locator('.kw-night')).toHaveAttribute('data-on')
  await actor(page, 'lamp').click()
  await expect(page.locator('.kw-night')).not.toHaveAttribute('data-on')
  await actor(page, 'teddy').click()
  await expect(actor(page, 'teddy')).toHaveCount(0)
  await page.getByRole('button', { name: 'Cất lại' }).click()
  await expect(actor(page, 'teddy')).toBeVisible()
  const home = await left('pet-cat')
  await page.getByRole('button', { name: 'Ném bóng' }).click()
  await expect(page.locator('[data-prop="ball"]')).toBeVisible()
  await expect(page.getByText(/mang bóng về rồi!/)).toBeVisible()
  expect(await left('pet-cat')).toBe(home)
  await page.getByRole('button', { name: 'Cho ngủ' }).click()
  await expect(page.locator('.kw-zzz')).toBeVisible()
  await page.getByRole('button', { name: 'Gọi dậy' }).click()
  await expect(page.locator('.kw-zzz')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('toys and pets keep moving inside the scene while they are used', async ({ page }) => {
  const child = createKid({ id: 'k', name: 'Na', gender: 'girl', look: { hair: 'bob' }, stars: 100 })
  const owned = [...child.owned, ...allItems.filter(item => item.space || item.slot === 'pet').map(item => item.id)]
  const rooms = allItems.filter(item => item.opens).map(item => item.opens)
  await page.addInitScript(kid => localStorage.setItem('little-english-quest.kidWorldPreview', JSON.stringify({ version: 1, current: 'k', kids: [kid] })), { ...child, owned, rooms })
  await page.goto(url)
  // Phần nhìn thấy của hình phải nằm trong khung cảnh suốt lúc chuyển động. travel: hình có đi xa thật không.
  const follow = selector => page.evaluate(async selector => {
    const stage = document.querySelector('.kw-stage').getBoundingClientRect(), seen = [], end = performance.now() + 2200
    let out = 0
    while (performance.now() < end) {
      const box = document.querySelector(selector)?.querySelector('svg').getBoundingClientRect()
      if (box) {
        out = Math.max(out, stage.left - box.left, box.right - stage.right, stage.top - box.top, box.bottom - stage.bottom)
        seen.push([box.left + box.width / 2, box.top + box.height / 2])
      }
      await new Promise(requestAnimationFrame)
    }
    const spread = axis => Math.max(...seen.map(point => point[axis])) - Math.min(...seen.map(point => point[axis]))
    return { out: Math.round(out / stage.width * 100), travel: Math.max(spread(0), spread(1)) / stage.width * 100 }
  }, selector)
  const plays = [
    ['Không gian', 'Phòng chơi', 'ball', /I kick the ball/, '[data-actor="ball"]'],
    ['Không gian', 'Phòng chơi', 'train', /Choo, choo!/, '[data-prop="extra-1"]'],
    ['Không gian', 'Bãi biển', 'beachball', /Catch the ball!/, '[data-prop="extra-0"]'],
    ['Thú cưng', /mèo/i, 'home:cat:yarn', /The cat is playing/, '[data-actor="home:cat:yarn"]'],
    ['Thú cưng', /cánh cụt/i, 'home:penguin:slide', /Slide down/, '[data-actor="pet-penguin"]'],
    ['Thú cưng', /gấu trúc/i, 'home:panda:roll', /Roll, panda/, '[data-actor="pet-panda"]'],
  ]
  for (const [tab, group, id, said, moving] of plays) {
    await openTab(page, tab)
    await groups(page).getByRole('button', { name: group }).click()
    await actor(page, id).evaluate(element => element.click())
    await expect(page.locator('.kw-guide')).toHaveText(said)
    const { out, travel } = await follow(moving)
    expect(out, id).toBeLessThanOrEqual(1)
    expect(travel, id).toBeGreaterThan(8)
  }
  // Dây diều luôn ở tay bé, kể cả khi bé đi sang bên kia phòng.
  await openTab(page, 'Không gian')
  await groups(page).getByRole('button', { name: 'Phòng chơi' }).click()
  await actor(page, 'kite').click()
  const stage = page.locator('.kw-stage'), box = await stage.boundingBox()
  for (const x of [.12, .9]) {
    await stage.click({ position: { x: box.width * x, y: box.height * .985 } })
    await expect.poll(() => actor(page, 'me').evaluate(element => parseFloat(element.style.left))).toBeCloseTo(x * 100, 0)
    expect((await follow('[data-prop="extra-0"]')).out).toBeLessThanOrEqual(1)
  }
})

test('the child view fits large, half and small windows with big enough buttons', async ({ page }) => {
  await start(page, /^An/)
  await page.getByRole('button', { name: 'Phóng to cho bé xem' }).click()
  await expect(page.getByRole('navigation', { name: 'Điều hướng giáo viên' })).toHaveCount(0)
  for (const [width, height] of [[1280, 720], [960, 560], [640, 720], [390, 844], [320, 640]]) {
    await page.setViewportSize({ width, height })
    for (const name of ['Nhân vật', 'Không gian', 'Thú cưng', 'Vườn']) {
      await openTab(page, name)
      const check = () => page.evaluate(() => {
        const found = []
        if (document.documentElement.scrollWidth > innerWidth) found.push('trang tràn ngang ' + document.documentElement.scrollWidth)
        for (const button of document.querySelectorAll('.kw button:not(.kw-actor)')) {
          if (!button.checkVisibility()) continue
          const { width, height } = button.getBoundingClientRect()
          if (width < 47.5 || height < 47.5) found.push('nút nhỏ ' + button.getAttribute('aria-label') + ' ' + width + 'x' + height)
        }
        for (const text of document.querySelectorAll('.kw :is(.kw-card-name, .kw-card-state, .kw-guide, .kw-wish-text, .kw-wallet)')) {
          if (text.scrollWidth > text.clientWidth + 1) found.push('chữ bị cắt ' + text.textContent)
          if (parseFloat(getComputedStyle(text).fontSize) < 18) found.push('chữ nhỏ ' + text.textContent)
        }
        return found
      })
      expect(await check(), width + 'x' + height + ' ' + name).toEqual([])
      if (name !== 'Nhân vật') continue
      // Mọi nhóm và mọi phần của tủ đồ, tên món dài mấy cũng không bị cắt.
      for (const group of await groups(page).locator('button:not(.kw-more)').all()) {
        await group.click()
        const parts = await page.locator('.kw-parts button').all()
        for (const part of parts.length ? parts : [group]) {
          await part.click()
          expect(await check(), width + 'x' + height + ' ' + await part.getAttribute('aria-label')).toEqual([])
        }
      }
    }
    if (width === 1280 || width === 640) await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(2)
  }
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation', { name: 'Điều hướng giáo viên' })).toBeVisible()
})

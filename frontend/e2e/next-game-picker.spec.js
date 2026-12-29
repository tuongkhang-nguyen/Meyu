import { expect, test } from '@playwright/test'
import { apiHeaders } from './storage-generation.js'

test('change content keeps the classroom across Units and curricula', async ({ page: teacher, browser, baseURL }) => {
  const child = await browser.newPage()
  const headers = apiHeaders(baseURL)
  async function post(page, path, data) {
    const response = await page.request.post(baseURL + path, { headers, data })
    expect(response.ok(), await response.text()).toBeTruthy()
    return response.json()
  }
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  try {
    await post(teacher, '/api/teacher-session', {})
    headers['X-Storage-Generation'] = (await teacher.request.get('/api/lessons')).headers()['x-storage-generation']
    const units = ['one', 'two']
    const row = (fields, lessons = []) => ({ fields, lessons })
    await post(teacher, '/api/curricula', {
      revision: 0, info: row({ curriculum_code: 'picker', title: 'Bài hiện tại' }),
      tables: {
        Units: units.map((code, i) => row({ unit_code: code, title: 'Chủ đề ' + (i + 1), unit_number: String(i + 1), unit_type: 'STANDARD', sort_order: String(i + 1) })),
        Lessons: units.map(code => row({ lesson_code: 'words-' + code, title: 'Từ vựng', unit_code: code, lesson_type: 'WORDS', sort_order: '1' })),
        Vocabulary: [['cat', 'dog'], ['sun', 'moon']].flatMap((words, i) => words.map((word, j) =>
          row({ vocabulary_code: word, word, meaning: 'Nghĩa ' + word, sort_order: String(j + 1) }, ['words-' + units[i]]))),
      },
    })
    await post(teacher, '/api/curricula', {
      revision: 0, info: row({ curriculum_code: 'picker-next', title: 'Giáo trình mới' }),
      tables: {
        Units: ['one', 'short'].map((code, i) => row({ unit_code: code, title: i ? 'Unit ít từ' : 'Chủ đề mới', unit_number: String(i + 3), unit_type: 'STANDARD', sort_order: String(i + 1) })),
        Lessons: ['one', 'short'].map(code => row({ lesson_code: 'words-' + code, title: 'Từ vựng', unit_code: code, lesson_type: 'WORDS', sort_order: '1' })),
        Vocabulary: ['green', 'orange', 'red'].map((word, i) => row({ vocabulary_code: word, word, meaning: 'Nghĩa ' + word,
          sort_order: String(i + 1) }, [i === 2 ? 'words-short' : 'words-one'])),
      },
    })
    const { room } = await post(teacher, '/api/curricula/rooms', {
      selection: { curriculum: 'picker', unit: 'one', lessons: ['words-one'],
        items: ['cat', 'dog'].map(code => ({ table: 'Vocabulary', code })) },
      teacherName: 'Mai', mode: 'MEANING_WORD', choiceCount: 2, introduceWords: false, oneToOne: false,
    })
    const api = '/api/rooms/' + room.code
    await post(child, api + '/join', { name: 'An', avatar: 'rabbit' })
    await child.goto(baseURL + '/join/' + room.code)
    await teacher.goto('/teacher/' + room.code)
    await button(teacher, 'Thưởng sao cho An').click()
    await button(teacher, 'Bắt đầu').click()
    await button(teacher, 'Kết thúc trò').click()
    await button(teacher, 'Kết thúc và xem tổng kết').click()
    const snapshot = async () => (await teacher.request.get(api)).json()
    const configuration = async () => (await teacher.request.get(api + '/game')).json()
    const before = await snapshot()
    await button(teacher, 'Chọn trò tiếp theo').click()
    const picker = teacher.getByRole('dialog', { name: 'Chọn trò chơi' })
    await expect(picker.getByLabel('Nội dung chơi')).toHaveCount(0)
    await expect(picker.getByText('Đổi bài học', { exact: true })).toHaveCount(0)
    await expect(picker.getByText('Các bé vẫn ở trong phòng. Cô chọn trò chơi tiếp theo rồi áp dụng thay đổi nhé.')).toBeVisible()
    const mode = picker.getByRole('combobox', { name: 'Kiểu chơi', exact: true })
    await expect(picker.getByRole('combobox').first()).toHaveAccessibleName('Kiểu chơi')
    await mode.selectOption('MISSING_LETTERS')
    await button(picker, 'Áp dụng thay đổi').click()
    await expect(picker).toBeHidden()
    const after = await snapshot()
    expect(after.lessonName).toBe(before.lessonName)
    expect((await configuration()).curriculum).toMatchObject({ curriculum: 'picker', unit: 'one', lessons: ['words-one'] })
    expect(after.room).toMatchObject({ code: room.code, state: 'LOBBY', mode: 'MISSING_LETTERS' })
    expect(after.players.map(player => [player.id, player.rewards.sessionStars]))
      .toEqual(before.players.map(player => [player.id, player.rewards.sessionStars]))
    expect(after.pastGames.some(game => game.gameId === before.room.gameId)).toBe(true)
    await expect(child).toHaveURL(baseURL + '/join/' + room.code)
    await button(teacher, 'Đổi bài hoặc đổi kiểu chơi').click()
    await expect(picker.getByText('Đổi bài học', { exact: true })).toHaveCount(0)
    await mode.selectOption('MEANING_WORD')
    await button(picker, 'Áp dụng thay đổi').click()
    await expect(picker).toBeHidden()
    const lobby = await snapshot()
    expect(lobby.lessonName).toBe(before.lessonName)
    expect(lobby.room).toMatchObject({ code: room.code, mode: 'MEANING_WORD' })
    expect(lobby.players.map(player => player.id)).toEqual(after.players.map(player => player.id))
    await teacher.setViewportSize({ width: 360, height: 720 })
    const openContent = () => button(teacher, 'Đổi nội dung').click()
    await openContent()
    const unitsDialog = teacher.getByRole('dialog', { name: 'Đổi nội dung' })
    const select = unitsDialog.getByRole('combobox', { name: 'Giáo trình', exact: true })
    const search = unitsDialog.getByRole('searchbox', { name: 'Tìm Unit' })
    const apply = button(unitsDialog, 'Áp dụng thay đổi')
    await expect(unitsDialog.getByText('Bài hiện tại · Chủ đề 1').first()).toBeVisible()
    await expect(select).toHaveValue('picker')
    await expect(apply).toBeDisabled()
    await search.fill('2')
    await expect(unitsDialog.getByRole('button', { name: /Chủ đề 1/ })).toHaveCount(0)
    await search.fill('Chủ đề 2')
    await unitsDialog.getByRole('button', { name: /Chủ đề 2/ }).click()
    expect((await configuration()).curriculum.unit).toBe('one')
    await button(unitsDialog, 'Hủy').click()
    expect((await configuration()).curriculum.unit).toBe('one')
    await openContent()
    await unitsDialog.getByRole('button', { name: /Chủ đề 2/ }).click()
    await apply.click()
    await expect(unitsDialog).toBeHidden()
    expect((await configuration()).curriculum.unit).toBe('two')
    await openContent()
    await search.fill('Chủ đề 2')
    await teacher.route('**/api/curricula/picker-next', route => route.fulfill({ status: 503, body: '<html>Unavailable</html>' }), { times: 1 })
    await select.selectOption('picker-next')
    await expect(search).toHaveValue('')
    await expect(unitsDialog.getByRole('button', { name: /Chủ đề 2/ })).toHaveCount(0)
    await expect(apply).toBeDisabled()
    await button(unitsDialog, 'Thử tải lại').click()
    await unitsDialog.getByRole('button', { name: /Unit ít từ/ }).click()
    await apply.click()
    await expect(unitsDialog.getByText(/chưa phù hợp với cấu hình hiện tại/)).toBeVisible()
    await expect(unitsDialog.getByRole('combobox', { name: 'Kiểu chơi' })).toHaveValue('MEANING_WORD')
    expect((await configuration()).curriculum.unit).toBe('two')
    await button(unitsDialog, 'Chọn lại nội dung').click()
    await unitsDialog.getByRole('button', { name: /Chủ đề mới/ }).click()
    let saves = 0
    await teacher.route('**' + api + '/game', async route => {
      if (route.request().method() !== 'POST') return route.fallback()
      saves++
      const response = await route.fetch()
      expect(response.ok(), await response.text()).toBeTruthy()
      await route.abort()
    })
    await expect(apply).toBeInViewport()
    await apply.evaluate(element => { element.click(); element.click() })
    await expect(unitsDialog).toBeHidden()
    expect(saves).toBe(1)
    const final = await snapshot()
    expect(final.room).toMatchObject({ code: room.code, state: 'LOBBY', mode: 'MEANING_WORD' })
    expect(final.players.map(player => [player.id, player.rewards.sessionStars]))
      .toEqual(after.players.map(player => [player.id, player.rewards.sessionStars]))
    expect(final.pastGames.some(game => game.gameId === before.room.gameId)).toBe(true)
    expect((await configuration()).curriculum).toMatchObject({ curriculum: 'picker-next', unit: 'one' })
    expect((await configuration()).cards.map(card => card.word)).toEqual(['green', 'orange'])
    await expect(child).toHaveURL(baseURL + '/join/' + room.code)
    await expect(child.getByText(/Chủ đề mới/)).toBeVisible()
  } finally { await child.close() }
})

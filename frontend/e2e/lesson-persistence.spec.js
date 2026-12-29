import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { generationPost } from './storage-generation.js'

const jar = process.env.QUEST_TEST_BACKEND_JAR ||
  fileURLToPath(new URL('../../backend/target/little-english-quest-1.0.0.jar', import.meta.url))
const accessCode = 'test-library-code'

async function stop(process) {
  if (process.exitCode !== null || process.signalCode !== null) return
  const exited = once(process, 'exit')
  process.kill()
  await exited
}

async function start(storage) {
  const java = spawn('java', ['-jar', jar], {
    env: {
      ...process.env, SERVER_PORT: '0', SERVER_BIND_ADDRESS: '127.0.0.1', QUEST_DATA_DIR: storage,
      TEACHER_ACCESS_CODE: accessCode, SESSION_COOKIE_SECURE: 'false',
    },
    windowsHide: true,
  })
  try {
    const port = await new Promise((resolve, reject) => {
      let output = ''
      const timeout = setTimeout(() => reject(new Error('Backend did not start. ' + output)), 45_000)
      function append(chunk) {
        output = (output + chunk).slice(-6000)
        const match = /Tomcat started on port (\d+)/.exec(output)
        if (match) {
          clearTimeout(timeout)
          java.stdout.off('data', append)
          java.stdout.resume()
          resolve(match[1])
        }
      }
      java.stdout.on('data', append)
      java.stderr.on('data', append)
      java.once('exit', code => { clearTimeout(timeout); reject(new Error('Backend exited with ' + code + '. ' + output)) })
      java.once('error', error => { clearTimeout(timeout); reject(error) })
    })
    return { process: java, url: 'http://127.0.0.1:' + port }
  } catch (error) {
    if (java.pid) await stop(java)
    throw error
  }
}

test('Weather and its uploaded PNG survive a Spring Boot restart', async ({ page, playwright }, testInfo) => {
  test.setTimeout(100_000)
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 16
    const drawing = canvas.getContext('2d')
    drawing.fillStyle = '#fad463'
    drawing.fillRect(0, 0, 16, 16)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  const storage = testInfo.outputPath('lesson-data')
  let backend = await start(storage)
  let client
  try {
    client = await playwright.request.newContext({ baseURL: backend.url, extraHTTPHeaders: { Origin: backend.url } })
    expect((await client.get('/api/lessons')).status()).toBe(403)
    const file = { name: 'sunny.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }
    expect((await client.post('/api/lessons/images', { multipart: { image: file } })).status()).toBe(403)
    expect((await client.post('/api/teacher-session', { data: { accessCode: 'wrong' } })).status()).toBe(403)
    expect((await client.post('/api/teacher-session', { data: { accessCode } })).ok()).toBe(true)
    const upload = await client.post('/api/lessons/images', { multipart: { image: file } })
    expect(upload.status()).toBe(201)
    const picture = await upload.json()
    const image = await (await client.get('/api/lessons/images/' + picture.value)).body()
    const draft = {
      name: 'Weather', note: 'Thời tiết',
      cards: [{ word: 'sunny', picture }, { word: 'rainy' }, { word: 'cloudy' }],
    }
    const saved = await generationPost(client, backend.url)('/api/lessons', draft)
    expect(saved.status()).toBe(201)
    const lesson = await saved.json()
    await client.dispose()
    client = undefined
    await stop(backend.process)

    backend = await start(storage)
    client = await playwright.request.newContext({ baseURL: backend.url, extraHTTPHeaders: { Origin: backend.url } })
    expect((await client.get('/api/lessons/' + lesson.id)).status()).toBe(403)
    expect((await client.post('/api/teacher-session', { data: { accessCode } })).ok()).toBe(true)
    const restored = await client.get('/api/lessons/' + lesson.id)
    expect(restored.ok()).toBe(true)
    expect(await restored.json()).toEqual(lesson)
    const restoredImage = await client.get('/api/lessons/images/' + picture.value)
    expect(restoredImage.ok()).toBe(true)
    expect(await restoredImage.body()).toEqual(image)
  } finally {
    await client?.dispose()
    await stop(backend.process)
  }
})

test('a curriculum and its shared image survive a Spring Boot restart', async ({ page, playwright }, testInfo) => {
  test.setTimeout(100_000)
  const storage = testInfo.outputPath('curriculum-data')
  const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
  let backend = await start(storage)
  let client
  try {
    client = await playwright.request.newContext({ baseURL: backend.url, extraHTTPHeaders: { Origin: backend.url } })
    expect((await client.post('/api/teacher-session', { data: { accessCode } })).ok()).toBe(true)
    const oversized = await client.post('/api/curricula/import/preview', { multipart: {
      workbook: { name: 'large.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) },
    } })
    expect(oversized.status()).toBe(413)
    expect(await oversized.json()).toMatchObject({ code: 'CURRICULUM_INVALID', issues: [{ column: 'file', row: 1 }] })
    const upload = await client.post('/api/curricula/images', { multipart: {
      name: 'Ô đỏ', key: 'red-umbrella', tags: 'mưa', image: { name: 'umbrella.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
    } })
    expect(upload.status()).toBe(201)
    const asset = await upload.json()
    const row = (fields, lessons = []) => ({ fields, lessons })
    const saved = await generationPost(client, backend.url)('/api/curricula', {
      revision: 0,
      info: row({ curriculum_code: 'weather', title: 'Thời tiết', image_key: asset.key }),
      tables: {
        Units: [row({ unit_code: 'rain', title: 'Mưa', unit_type: 'STANDARD', sort_order: '1', image_key: asset.key })],
        Lessons: [row({ lesson_code: 'words', unit_code: 'rain', title: 'Từ vựng', lesson_type: 'WORDS', sort_order: '1' })],
        Vocabulary: [row({ vocabulary_code: 'umbrella', word: 'umbrella', image_key: asset.key }, ['words'])],
      },
    })
    expect(saved.ok()).toBe(true)
    const book = await saved.json()
    const imagePath = '/api/lessons/images/' + asset.id
    const image = await (await client.get(imagePath)).body()
    await client.dispose()
    client = undefined
    await stop(backend.process)

    backend = await start(storage)
    client = await playwright.request.newContext({ baseURL: backend.url, extraHTTPHeaders: { Origin: backend.url } })
    expect((await client.get('/api/curricula/weather')).status()).toBe(403)
    expect((await client.post('/api/teacher-session', { data: { accessCode } })).ok()).toBe(true)
    expect(await (await client.get('/api/curricula/weather')).json()).toEqual(book)
    expect(await (await client.get('/api/curricula/images')).json()).toEqual([asset])
    expect(await (await client.get(imagePath)).body()).toEqual(image)
  } finally {
    await client?.dispose()
    await stop(backend.process)
  }
})

test('website branding, logo, theme and reduced motion survive a Spring Boot restart', async ({ page, playwright }, testInfo) => {
  test.setTimeout(120_000)
  const storage = testInfo.outputPath('website-data')
  const manage = '/api/website-settings/manage'
  const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
  let backend = await start(storage)
  let client
  try {
    client = await playwright.request.newContext({ baseURL: backend.url, extraHTTPHeaders: { Origin: backend.url } })
    expect((await client.get(manage)).status()).toBe(403)
    expect((await client.post('/api/teacher-session', { data: { accessCode } })).ok()).toBe(true)
    const upload = await client.post(manage + '/logos', { multipart: {
      image: { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
    } })
    expect(upload.status()).toBe(201)
    const { id } = await upload.json()
    const post = generationPost(client, backend.url)
    const saved = await post(manage + '/details', { name: 'English with Mai', welcome: 'Hello, class!', logoId: id })
    expect(saved.ok()).toBe(true)
    const look = { theme: 'MID_AUTUMN', palette: 'BLOSSOM', reduceMotion: true }
    const applied = await post(manage + '/appearance', look)
    expect(await applied.json()).toMatchObject({ theme: look.theme, reduceMotion: true, branding: { palette: look.palette } })
    const sound = { effects: false, music: true, rewardMotion: 'OFF' }
    expect(await (await post(manage + '/sound', sound)).json()).toMatchObject({ sound })
    const savedConfig = await (await client.get(manage)).json()
    const publicConfig = await (await client.get('/api/website-settings')).json()
    const logo = await (await client.get(publicConfig.logoUrl)).body()

    await client.dispose()
    client = undefined
    await stop(backend.process)
    backend = await start(storage)

    client = await playwright.request.newContext({ baseURL: backend.url, extraHTTPHeaders: { Origin: backend.url } })
    expect(await (await client.get('/api/website-settings')).json()).toEqual(publicConfig)
    expect(await (await client.get(publicConfig.logoUrl)).body()).toEqual(logo)
    expect((await client.get(manage)).status()).toBe(403)
    expect((await client.post('/api/teacher-session', { data: { accessCode } })).ok()).toBe(true)
    expect(await (await client.get(manage)).json()).toEqual(savedConfig)
  } finally {
    await client?.dispose()
    await stop(backend.process)
  }
})

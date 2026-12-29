import { defineConfig } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const backend = fileURLToPath(new URL('../backend/', import.meta.url))
function testPort(value, fallback) {
  const port = Number(value ?? fallback)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid Playwright port')
  return String(port)
}
const apiPort = testPort(process.env.QUEST_TEST_API_PORT, 18080)
const webPort = testPort(process.env.QUEST_TEST_WEB_PORT, 15173)
const api = 'http://127.0.0.1:' + apiPort
const baseURL = 'http://127.0.0.1:' + webPort
const lessonData = new URL('./test-results/.lesson-data-' + randomUUID() + '/', import.meta.url)
const backendJar = process.env.QUEST_TEST_BACKEND_JAR ||
  fileURLToPath(new URL('../backend/target/little-english-quest-1.0.0.jar', import.meta.url))

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.js',
  workers: 1,
  timeout: 60_000,
  expect: { timeout: Number(process.env.QUEST_TEST_EXPECT_TIMEOUT ?? 5_000) },
  webServer: [
    {
      command: process.platform === 'win32'
        ? 'java -jar "%QUEST_TEST_BACKEND_JAR%"'
        : 'java -jar "$QUEST_TEST_BACKEND_JAR"',
      cwd: backend,
      url: api + '/api/teacher-settings',
      env: {
        SERVER_PORT: apiPort,
        QUEST_TEST_BACKEND_JAR: backendJar,
        TEACHER_ACCESS_CODE: '',
        QUEST_LOCAL_DEVELOPMENT: 'true',
        SERVER_BIND_ADDRESS: '127.0.0.1',
        FORWARD_HEADERS_STRATEGY: 'none',
        QUEST_DATA_DIR: fileURLToPath(lessonData),
        SESSION_COOKIE_SECURE: 'false',
        ROOM_LIFETIME: '2h',
        QUEST_DEMO_ENABLED: 'true',
      },
      timeout: 45_000,
    },
    {
      command: 'npm run dev -- --port ' + webPort,
      url: baseURL,
      env: { QUEST_API_TARGET: api },
      timeout: 45_000,
    },
  ],
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.QUEST_BROWSER_PATH },
    trace: 'retain-on-failure',
  },
})

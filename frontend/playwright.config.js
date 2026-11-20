import { defineConfig } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const backend = fileURLToPath(new URL('../backend/', import.meta.url))
const api = 'http://127.0.0.1:18080'
const baseURL = 'http://127.0.0.1:15173'
const lessonData = new URL('./test-results/.lesson-data-' + randomUUID() + '/', import.meta.url)
const backendJar = process.env.QUEST_TEST_BACKEND_JAR ||
  fileURLToPath(new URL('../backend/target/little-english-quest-1.0.0.jar', import.meta.url))

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 60_000,
  webServer: [
    {
      command: process.platform === 'win32'
        ? 'java -jar "%QUEST_TEST_BACKEND_JAR%"'
        : 'java -jar "$QUEST_TEST_BACKEND_JAR"',
      cwd: backend,
      url: api + '/api/teacher-settings',
      env: {
        SERVER_PORT: '18080',
        QUEST_TEST_BACKEND_JAR: backendJar,
        TEACHER_ACCESS_CODE: '',
        QUEST_DATA_DIR: fileURLToPath(lessonData),
        SESSION_COOKIE_SECURE: 'false',
        ROOM_LIFETIME: '2h',
      },
      timeout: 45_000,
    },
    {
      command: 'npm run dev -- --port 15173',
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

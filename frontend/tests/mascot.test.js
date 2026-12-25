import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import test from 'node:test'
import { mascotArtworkFor, mascotExpressions, mascotExpressionByState, mascotMessages } from '../src/mascot.js'
import { createFeedbackLines, hasFeedbackLine } from '../src/mascot-dialogue.js'

test('the registry covers the original asset directory with the matching expressions and fallbacks', async () => {
  const poses = {
    welcome: 'waving.webp', reading: 'happy.webp', 'point-right': 'encouraging.webp', 'point-left': 'encouraging.webp',
    listening: 'happy.webp', teaching: 'encouraging.webp', clapping: 'celebrating.webp', 'thumbs-up': 'proud.webp',
    trophy: 'proud.webp', magic: 'excited.webp', cheering: 'celebrating.webp', goodbye: 'waving.webp',
    default: 'happy.webp', excited: 'excited.webp', celebrating: 'celebrating.webp', encouraging: 'encouraging.webp',
    wink: 'playful_wink_.webp', concerned: 'sad.webp', happy: 'happy.webp', heart: 'loving.webp',
  }
  for (const [expression, file] of Object.entries(poses)) {
    assert.equal(mascotArtworkFor(expression).src, '/mascots/' + file)
  }
  const mappedFiles = [...new Set(Object.keys(mascotExpressions).map(key => mascotArtworkFor(key).src.split('/').at(-1)))].sort()
  const files = await readdir(new URL('../public/mascots', import.meta.url))
  assert.deepEqual(mappedFiles, files.filter(name => name.endsWith('.webp')).sort())
  for (const expression of ['thinking', 'unknown', 'constructor', undefined]) {
    assert.equal(mascotArtworkFor(expression).src, '/mascots/happy.webp')
  }
  assert.deepEqual(mascotArtworkFor('winking'), mascotArtworkFor('wink'))
  assert.equal(mascotArtworkFor('wink').compact, true)
})

test('feedback uses valid expressions with short messages and encourages incorrect answers', () => {
  assert.equal(mascotExpressionByState.IDLE, 'default')
  assert.equal(mascotExpressionByState.WAITING, 'happy')
  assert.equal(mascotExpressionByState.INCORRECT, 'encouraging')
  assert.equal(mascotExpressionByState.COMPLETED, 'trophy')
  assert.ok(Object.values(mascotExpressionByState).every(expression => Object.hasOwn(mascotExpressions, expression)))
  assert.ok(Object.values(mascotExpressions).every(({ messageGroup }) => !messageGroup || mascotMessages[messageGroup]?.length))
  assert.equal(mascotMessages.INCORRECT[0], 'Nice try!')
})

test('feedback lines rotate per question, stay put on rerender and sometimes use the name', () => {
  const line = createFeedbackLines(() => 0)
  const shown = Array.from({ length: 10 }, (_, i) => line('correct', i, { name: 'An', word: 'apple' }))
  shown.slice(1).forEach((next, i) => assert.notEqual(next.text, shown[i].text))
  assert.deepEqual(line('correct', 9, { name: 'An', word: 'apple' }), shown[9])
  assert.deepEqual(line('correct', undefined, { name: 'An', word: 'apple' }), shown[9])
  assert.equal(shown.filter(({ cheer }) => cheer.endsWith(', An!')).length, 3)
  assert.ok(shown.some(({ text }) => text === 'Con nhớ từ “apple” rồi!'))
})

test('feedback lines omit missing or long words and names', () => {
  const line = createFeedbackLines(() => 0)
  for (let i = 0; i < 12; i++) {
    const { cheer, text } = line('correct', i, { name: 'Nguyễn Hoàng Minh An', word: i % 2 ? undefined : 'a very long multi-word phrase' })
    assert.doesNotMatch(cheer + text, /[{}]|undefined|Nguyễn|phrase/)
  }
  assert.equal(line('combo', 1, { combo: 5 }).text, 'Combo ×5!')
  assert.equal(line('listening', 1), null)
  assert.equal(hasFeedbackLine('constructor'), false)
})

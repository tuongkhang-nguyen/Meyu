import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import test from 'node:test'
import { mascotArtworkFor, mascotExpressions, mascotExpressionByState, mascotMessages } from '../src/mascot.js'

test('the registry covers the original asset directory with the matching expressions and fallbacks', async () => {
  const poses = {
    welcome: 'waving.png', reading: 'happy.png', 'point-right': 'encouraging.png', 'point-left': 'encouraging.png',
    listening: 'happy.png', teaching: 'encouraging.png', clapping: 'celebrating.png', 'thumbs-up': 'proud.png',
    trophy: 'proud.png', magic: 'excited.png', cheering: 'celebrating.png', goodbye: 'waving.png',
    default: 'happy.png', excited: 'excited.png', celebrating: 'celebrating.png', encouraging: 'encouraging.png',
    wink: 'playful_wink_.png', concerned: 'sad.png', happy: 'happy.png', heart: 'loving.png',
  }
  for (const [expression, file] of Object.entries(poses)) {
    assert.equal(mascotArtworkFor(expression).src, '/mascots/' + file)
  }
  const mappedFiles = [...new Set(Object.keys(mascotExpressions).map(key => mascotArtworkFor(key).src.split('/').at(-1)))].sort()
  const files = await readdir(new URL('../public/mascots', import.meta.url))
  assert.deepEqual(mappedFiles, files.filter(name => name.endsWith('.png')).sort())
  for (const expression of ['thinking', 'unknown', 'constructor', undefined]) {
    assert.equal(mascotArtworkFor(expression).src, '/mascots/happy.png')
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

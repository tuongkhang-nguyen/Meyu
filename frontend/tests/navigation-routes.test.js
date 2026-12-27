import test from 'node:test'
import assert from 'node:assert/strict'
import { isLessonList, isLocalRoute, libraryReturnUrl, queryPath, workspaceRoute, workspaceLinks } from '../src/navigation-routes.js'

const id = 'ab123456-0000-4000-8000-000000000017'

test('active navigation follows deep links, aliases, legacy redirects and trailing slashes', () => {
  const routes = [
    ['/', 'home'], ['/lessons?q=hello', 'lessons'], ['/vocabulary/', 'lessons'],
    ['/lessons/' + id + '?mode=MISSING_LETTERS', 'lessons'],
    ['/lessons?view=curricula&book=english&unit=u1&lesson=l1', 'curricula'],
    ['/lessons?view=games&game=WORD_RACE', 'games'], ['/vocabulary?view=study&source=lessons', 'study'],
    ['/lessons?view=curricula&start=1', 'study'], ['/lessons?view=curricula&games=1', 'games'],
    ['/lessons?view=curricula&games=1&book=english', 'study'], ['/website-settings/', 'settings'],
    ['/lessons?view=world', 'world'],
  ]
  for (const [url, section] of routes) assert.equal(workspaceRoute(url)?.section, section, url)
  assert.equal(workspaceRoute('/join/ABCDEFGH'), null)
  assert.equal(workspaceRoute('/api/lessons'), null)
  assert.equal(new Set(workspaceLinks.map(item => item.section)).size, 6)
})

test('only supported local workspace and teacher room links are intercepted', () => {
  for (const path of ['/', '/lessons', '/lessons/' + id, '/vocabulary/', '/website-settings/', '/teacher/ABCDEFGH']) assert.ok(isLocalRoute(path), path)
  for (const path of ['/join/ABCDEFGH', '/api/lessons', '/lessons/images', '/teacher', '/teacher/not-a-room']) assert.ok(!isLocalRoute(path), path)
})

test('library return uses the originating catalog URL and rejects unrelated history state', () => {
  const parent = '/lessons?q=Ti%E1%BA%BFng+Anh'
  assert.equal(libraryReturnUrl({ questLibrary: parent }), parent)
  assert.ok(isLessonList('/vocabulary?q=hello'))
  for (const url of ['/lessons/' + id, '/lessons?view=curricula', '/website-settings', 'https://example.org/lessons', '//example.org/lessons']) {
    assert.equal(libraryReturnUrl({ questLibrary: url }), '/lessons')
  }
  assert.equal(libraryReturnUrl(null), '/lessons')
})

test('query updates preserve unrelated parameters and remove empty filters', () => {
  const url = '/lessons?view=curricula&book=book1&unitSort=name-desc'
  const changed = queryPath(url, { unitQuery: 'Tiếng Anh & mưa', unitSort: null })
  const params = new URLSearchParams(changed.split('?')[1])
  assert.equal(params.get('unitQuery'), 'Tiếng Anh & mưa')
  assert.equal(params.get('book'), 'book1')
  assert.equal(params.get('view'), 'curricula')
  assert.equal(params.has('unitSort'), false)
  assert.equal(queryPath('/lessons?q=abc', { q: '' }), '/lessons')
})

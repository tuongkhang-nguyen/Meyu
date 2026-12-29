import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { inSite, siteBase, withoutBase } from '../src/base.js'

test('only addresses under /demo belong to the trial site', () => {
  for (const path of ['/demo', '/demo/', '/demo/lessons', '/demo/join/ABCDEFGH']) assert.equal(siteBase(path), '/demo', path)
  for (const path of ['/', '/lessons', '/demonstration', '/lessons/demo']) assert.equal(siteBase(path), '', path)
})

test('pages are recognised the same way on both sites', () => {
  assert.equal(withoutBase('/demo', '/demo'), '/')
  assert.equal(withoutBase('/demo/', '/demo'), '/')
  assert.equal(withoutBase('/demo?x=1', '/demo'), '/?x=1')
  assert.equal(withoutBase('/demo/lessons?view=games', '/demo'), '/lessons?view=games')
  assert.equal(withoutBase('/lessons', '/demo'), '/lessons')
  assert.equal(withoutBase('/demo/lessons', ''), '/demo/lessons')
  assert.ok(!inSite('/lessons', '/demo') && inSite('/demo/lessons?q=a', '/demo') && inSite('/lessons', ''))
})

test('no source file addresses the real site directly', () => {
  const root = fileURLToPath(new URL('../src/', import.meta.url))
  for (const file of readdirSync(root, { recursive: true }).filter(name => /\.jsx?$/.test(name))) {
    readFileSync(root + file, 'utf8').split('\n').forEach((line, index) => {
      const direct = /href="\/(?!art\/)|(?<!base \+ )(['"`])\/(?:api|ws|join|teacher)\//.test(line)
        || /(?:href|go|assign)\W{1,3}(['"`])\/(?:lessons|website-settings)/.test(line)
      assert.ok(!direct, file + ':' + (index + 1) + ' needs base from base.js')
    })
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { buildScene, eligibleObjects, hasValidPlacement, nearestObject, objectCounts } from '../src/playground-scene.js'

const terms = Array.from({ length: 16 }, (_, index) => ({
  vocabularyId: 'word-' + index, word: 'word ' + index,
  imageId: 'ab123456-ab12-1234-5678-' + String(index).padStart(12, '0'),
}))
const quality = Object.fromEntries(terms.map((item, index) => [item.imageId, { lowResolution: index === 0 }]))

test('only unique vocabulary with available uploaded images is eligible', () => {
  const [first, second, third, fourth, fifth] = terms
  const items = [
    { ...second, imageId: 'emoji' }, first,
    { ...second, word: ' WORD   0 ' }, { ...second, imageId: first.imageId },
    { ...second, vocabularyId: first.vocabularyId }, { ...third, word: '  ' },
    { ...fourth, vocabularyId: '' }, second, third,
    { ...fourth, imageId: '00000000-0000-0000-0000-000000000000' }, fifth,
  ]
  const eligible = eligibleObjects(items, quality, new Set([fifth.imageId]))
  assert.deepEqual(eligible.map(item => item.vocabularyId), [first.vocabularyId, second.vocabularyId, third.vocabularyId])
  assert.equal(eligible[0].lowResolution, true)
})

test('scene snapshots are deterministic, serializable and collision-free at each supported density', () => {
  const eligible = eligibleObjects(terms, quality)
  for (const requestedCount of objectCounts) {
    const first = buildScene(eligible, requestedCount, 25)
    assert.deepEqual(JSON.parse(JSON.stringify(first)), first)
    assert.deepEqual(buildScene(eligible, requestedCount, 25), first)
    assert.notDeepEqual(buildScene(eligible, requestedCount, 26).objects, first.objects)
    for (let size = 0; size <= eligible.length; size++) {
      for (let seed = 0; seed < 75; seed++) {
        const { objects } = buildScene(eligible.slice(0, size), requestedCount, seed)
        assert.equal(objects.length, Math.min(size, requestedCount))
        assert.equal(new Set(objects.map(item => item.id)).size, objects.length)
        assert.ok(hasValidPlacement(objects))
      }
    }
  }
  assert.equal(buildScene(eligible).objects.length, 6)
  assert.equal(hasValidPlacement([{ bounds: { x: .9, y: 0, width: .25, height: .2 } }]), false)
  const overlap = { bounds: { x: .2, y: .2, width: .25, height: .25 } }
  assert.equal(hasValidPlacement([overlap, overlap]), false)
})

test('seed 25 keeps the legacy preview grid and object order', () => {
  const result = buildScene(eligibleObjects(terms.slice(0, 6), quality), 4, 25)
  assert.deepEqual(result.objects.map(({ id, bounds }) => [id, bounds.x, bounds.y, bounds.width, bounds.height]), [
    ['word-1', 0.049558021677657965, 0.0333121247938834, 0.36, 0.37],
    ['word-3', 0.5528843281720766, 0.053947368806693693, 0.36, 0.37],
    ['word-5', 0.05765453969594092, 0.5066208896483295, 0.36, 0.37],
    ['word-4', 0.5537940015806817, 0.582208285809029, 0.36, 0.37],
  ])
})

test('a tap beside a small object picks the nearest one, and empty floor picks nothing', () => {
  const boxes = [{ id: 'duck', left: 100, right: 144, top: 100, bottom: 144 }, { id: 'cow', left: 150, right: 194, top: 100, bottom: 144 }]
  assert.equal(nearestObject(95, 120, boxes), 'duck')
  assert.equal(nearestObject(146, 120, boxes), 'duck')
  assert.equal(nearestObject(149, 120, boxes), 'cow')
  assert.equal(nearestObject(85, 120, boxes), null)
  assert.equal(nearestObject(60, 40, [{ id: 'big', left: 70, right: 150, top: 10, bottom: 90 }]), null)
})

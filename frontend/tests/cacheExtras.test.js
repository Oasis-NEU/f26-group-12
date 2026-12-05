import assert from 'node:assert/strict'
import test from 'node:test'
import { hiddenByParts, nearbyCaches } from '../src/lib/cacheExtras.js'

const here = { id: 'a', latitude: 42.3398, longitude: -71.0892 }

test('nearby caches are the closest others, nearest first, with distances', () => {
  const caches = [
    here,
    { id: 'far', latitude: 42.3498, longitude: -71.0892 },
    { id: 'near', latitude: 42.3401, longitude: -71.0892 },
    { id: 'nowhere', latitude: null, longitude: null },
    { id: 'mid', latitude: 42.3420, longitude: -71.0892 },
  ]
  const nearby = nearbyCaches(caches, here, 2)
  assert.deepEqual(nearby.map((cache) => cache.id), ['near', 'mid'])
  assert.match(nearby[0].distanceText, /^30 m · 1 min walk$/)
  assert.deepEqual(nearbyCaches(caches, { id: 'x', latitude: null, longitude: null }), [])
})

test('the hidden-by line names the hider and the day', () => {
  const now = new Date('2026-12-04T12:00:00')
  assert.deepEqual(hiddenByParts('husky', '2026-11-30T12:00:00', now), {
    before: 'Hidden by ',
    name: 'husky',
    after: ' on Nov 30.',
  })
  assert.deepEqual(hiddenByParts(null, '2025-11-30T12:00:00', now), { before: 'Hidden on Nov 30, 2025.', name: '', after: '' })
  assert.deepEqual(hiddenByParts('husky', null, now), { before: 'Hidden by ', name: 'husky', after: '.' })
  assert.equal(hiddenByParts(null, null, now), null)
})

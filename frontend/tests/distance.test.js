import assert from 'node:assert/strict'
import test from 'node:test'
import { distanceMeters, nearestFirst } from '../src/lib/distance.js'

const SNELL = { lat: 42.3383, lng: -71.0879 }

test('distances are in metres along the ground', () => {
  assert.equal(distanceMeters(SNELL, SNELL), 0)
  // Snell Library to Fenway Park is about 1.2 km.
  const fenway = { lat: 42.3467, lng: -71.0972 }
  const metres = distanceMeters(SNELL, fenway)
  assert.ok(metres > 1100 && metres < 1300, `got ${metres}`)
})

test('the nearest come first, and ones with no spot go last in their order', () => {
  const caches = [
    { id: 'far', spot: { lat: 42.36, lng: -71.06 } },
    { id: 'none-1', spot: null },
    { id: 'near', spot: { lat: 42.3385, lng: -71.088 } },
    { id: 'middle', spot: { lat: 42.342, lng: -71.09 } },
    { id: 'none-2', spot: null },
  ]
  const sorted = nearestFirst(caches, SNELL, (cache) => cache.spot)
  assert.deepEqual(
    sorted.map((cache) => cache.id),
    ['near', 'middle', 'far', 'none-1', 'none-2'],
  )
  // The original list isn't changed.
  assert.equal(caches[0].id, 'far')
})

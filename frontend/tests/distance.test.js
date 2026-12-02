import assert from 'node:assert/strict'
import test from 'node:test'
import { distanceMeters, formatDistance as formatDistanceText, nearestFirst, referencePoint } from '../src/lib/distance.js'
import { orderCaches } from '../src/pages/mapData.js'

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

test('distances read as metres under 1 km and km with one decimal after, with a walking time', () => {
  // The spaces inside "350 m" and "4 min walk" don't break; written as
  // plain spaces here to read easily.
  const formatDistance = (meters) => formatDistanceText(meters).replaceAll('\u00a0', ' ')
  assert.equal(formatDistance(350), '350 m · 4 min walk')
  // Rounded to 10 m, and at least a minute's walk.
  assert.equal(formatDistance(42), '40 m · 1 min walk')
  assert.equal(formatDistance(0), '0 m · 1 min walk')
  assert.equal(formatDistance(987), '990 m · 12 min walk')
  // Just under 1 km rounds up into km rather than saying "1000 m".
  assert.equal(formatDistance(998), '1.0 km · 12 min walk')
  assert.equal(formatDistance(1234), '1.2 km · 15 min walk')
  assert.equal(formatDistance(5000), '5.0 km · 63 min walk')
  assert.equal(formatDistance(NaN), '')
  assert.equal(formatDistanceText(350), '350\u00a0m · 4\u00a0min\u00a0walk')
})

test('distances are measured from the searched address, or else your position', () => {
  const near = { lat: 42.3383, lng: -71.0879, label: 'Snell Library' }
  const position = { lat: 42.34, lng: -71.09 }
  assert.deepEqual(referencePoint(near, position), { point: { lat: 42.3383, lng: -71.0879 }, from: 'near' })
  assert.deepEqual(referencePoint(null, position), { point: position, from: 'you' })
  assert.equal(referencePoint(null, null), null)
})

test('the list is nearest to the address, else nearest to you, else as loaded', () => {
  const where = (cache) => cache.spot
  const caches = [
    { id: 'newest-far', spot: { lat: 42.36, lng: -71.06 } },
    { id: 'by-snell', spot: { lat: 42.3385, lng: -71.088 } },
    { id: 'by-you', spot: { lat: 42.3501, lng: -71.1001 } },
  ]
  const you = { lat: 42.35, lng: -71.1 }
  const ids = (result) => result.caches.map((cache) => cache.id)

  const nearSnell = orderCaches(caches, { near: SNELL, position: you }, where)
  assert.equal(nearSnell.sortedBy, 'near')
  assert.deepEqual(ids(nearSnell), ['by-snell', 'by-you', 'newest-far'])

  const nearYou = orderCaches(caches, { position: you }, where)
  assert.equal(nearYou.sortedBy, 'you')
  assert.deepEqual(ids(nearYou), ['by-you', 'by-snell', 'newest-far'])

  // "Default order": back to newest first, even with a position.
  const plain = orderCaches(caches, { position: you, nearestToYou: false }, where)
  assert.equal(plain.sortedBy, null)
  assert.deepEqual(ids(plain), ['newest-far', 'by-snell', 'by-you'])
  assert.equal(orderCaches(caches, {}, where).caches, caches)
})

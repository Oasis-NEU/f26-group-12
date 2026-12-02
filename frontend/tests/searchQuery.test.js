import assert from 'node:assert/strict'
import test from 'node:test'
import { mapNearPath, mapSearchPath, readNear, readSearch, withNear, withSearch } from '../src/lib/searchQuery.js'

test('the search is read from ?q=', () => {
  assert.equal(readSearch(new URLSearchParams('q=snell')), 'snell')
  assert.equal(readSearch(new URLSearchParams('')), '')
})

test('setting the search keeps the rest of the address', () => {
  const params = new URLSearchParams('view=list')
  assert.equal(withSearch(params, 'quad').toString(), 'view=list&q=quad')
  assert.equal(withSearch(new URLSearchParams('view=list&q=quad'), '').toString(), 'view=list')
  // The original isn't changed.
  assert.equal(params.toString(), 'view=list')
})

test('Enter from another page goes to the map with the search', () => {
  assert.equal(mapSearchPath('  Snell Library '), '/map?q=Snell%20Library')
  assert.equal(mapSearchPath('   '), '/map')
})

test('a searched address is read from ?near=lat,lng&label=', () => {
  assert.deepEqual(readNear(new URLSearchParams('near=42.33895,-71.08806&label=Snell%20Library')), {
    lat: 42.33895,
    lng: -71.08806,
    label: 'Snell Library',
  })
  assert.equal(readNear(new URLSearchParams('near=42.3')), null)
  assert.equal(readNear(new URLSearchParams('near=abc,def&label=x')), null)
  assert.equal(readNear(new URLSearchParams('near=95,-71')), null)
  assert.equal(readNear(new URLSearchParams('near=,')), null)
  assert.equal(readNear(new URLSearchParams('')), null)
  // Without a label, it still says something.
  assert.equal(readNear(new URLSearchParams('near=42.3,-71.1')).label, 'the place you searched for')
})

test('picking an address replaces the typed search and keeps the rest of the address', () => {
  const place = { lat: 42.338953, lng: -71.0880556, label: '360 Huntington Avenue' }
  const next = withNear(new URLSearchParams('show=to-find&q=360%20hunt'), place)
  assert.equal(next.get('near'), '42.33895,-71.08806')
  assert.equal(next.get('label'), '360 Huntington Avenue')
  assert.equal(next.get('q'), null)
  assert.equal(next.get('show'), 'to-find')
  assert.equal(withNear(next, null).toString(), 'show=to-find')
  assert.equal(mapNearPath(place), '/map?near=42.33895%2C-71.08806&label=360+Huntington+Avenue')
})

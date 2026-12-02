import assert from 'node:assert/strict'
import test from 'node:test'
import { parsePhotonResults, photonUrl, searchAddresses, toAddress, wantsAddressSearch } from '../src/lib/addressSearch.js'

function feature(properties, lng = -71.088, lat = 42.339) {
  return { type: 'Feature', properties, geometry: { type: 'Point', coordinates: [lng, lat] } }
}

const SNELL = feature(
  {
    osm_type: 'W',
    osm_id: 29566437,
    name: 'Snell Library',
    housenumber: '360',
    street: 'Huntington Avenue',
    district: 'Fenway-Kenmore',
    city: 'Boston',
  },
  -71.0879416,
  42.3383338,
)

test('only 3 or more characters are sent to Photon', () => {
  assert.equal(wantsAddressSearch(' 36 '), false)
  assert.equal(wantsAddressSearch('360'), true)
})

test('the Photon request is near campus, inside the Boston area, and sends nothing else', () => {
  const url = new URL(photonUrl('  360 Huntington '))
  assert.equal(url.origin + url.pathname, 'https://photon.komoot.io/api/')
  assert.equal(url.searchParams.get('q'), '360 Huntington')
  assert.equal(url.searchParams.get('limit'), '5')
  // Campus, never the person's own location.
  assert.equal(url.searchParams.get('lat'), '42.3398')
  assert.equal(url.searchParams.get('lon'), '-71.0892')
  assert.ok(url.searchParams.get('bbox'))
  assert.deepEqual([...url.searchParams.keys()].sort(), ['bbox', 'lang', 'lat', 'limit', 'lon', 'q'])
})

test('a named place shows its name, with its street address under it', () => {
  assert.deepEqual(toAddress(SNELL), {
    id: 'W29566437',
    label: 'Snell Library',
    detail: '360 Huntington Avenue, Boston',
    lat: 42.3383338,
    lng: -71.0879416,
  })
})

test('a plain address shows the street, with the neighbourhood and city under it', () => {
  const address = toAddress(
    feature({ osm_type: 'N', osm_id: 1, housenumber: '10', street: 'Forsyth Street', district: 'Fenway', city: 'Boston' }),
  )
  assert.equal(address.label, '10 Forsyth Street')
  assert.equal(address.detail, 'Fenway, Boston')
})

test('results with no name or no spot are skipped, repeats dropped, and the rest capped', () => {
  const json = {
    features: [
      SNELL,
      // The same place again (its grounds, say).
      feature({ osm_type: 'R', osm_id: 2, name: 'Snell Library', housenumber: '360', street: 'Huntington Avenue', city: 'Boston' }),
      feature({ osm_type: 'N', osm_id: 3, city: 'Boston' }),
      { type: 'Feature', properties: { name: 'Nowhere' }, geometry: { type: 'Point', coordinates: [] } },
      feature({ osm_type: 'N', osm_id: 4, name: 'Snell Engineering Center', city: 'Boston' }),
      feature({ osm_type: 'N', osm_id: 5, name: 'Snell Quad', city: 'Boston' }),
      feature({ osm_type: 'N', osm_id: 6, name: 'Snell Hall', city: 'Boston' }),
    ],
  }
  assert.deepEqual(
    parsePhotonResults(json).map((address) => address.label),
    ['Snell Library', 'Snell Engineering Center', 'Snell Quad'],
  )
  assert.deepEqual(parsePhotonResults(null), [])
  assert.deepEqual(parsePhotonResults({ features: [] }), [])
})

test('searching passes the cancel signal along and reports failures', async () => {
  const controller = new AbortController()
  let seen
  const addresses = await searchAddresses('snell', {
    signal: controller.signal,
    fetchJson: async (url, options) => {
      seen = options.signal
      return { ok: true, json: async () => ({ features: [SNELL] }) }
    },
  })
  assert.equal(seen, controller.signal)
  assert.equal(addresses.length, 1)
  await assert.rejects(searchAddresses('snell', { fetchJson: async () => ({ ok: false, status: 429 }) }))
})

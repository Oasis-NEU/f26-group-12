import assert from 'node:assert/strict'
import test from 'node:test'
import { BRIGHT_STYLE_URL, huskyStyle, loadMapStyle, MAP_COLORS, REMOVED_LAYERS } from '../src/lib/mapStyle.js'

// A few layers shaped like OpenFreeMap's bright style.
const BRIGHT = {
  version: 8,
  sources: {},
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#f8f4f0' } },
    { id: 'landuse-school', type: 'fill', paint: { 'fill-color': '#f0e8f8' } },
    { id: 'park', type: 'fill', paint: { 'fill-color': '#d8e8c8', 'fill-opacity': 0.7 } },
    { id: 'landcover-wood', type: 'fill', paint: { 'fill-color': '#6a4', 'fill-opacity': 0.1 } },
    { id: 'water', type: 'fill', paint: { 'fill-color': '#AECFE2' } },
    { id: 'waterway-river', type: 'line', 'source-layer': 'waterway', paint: { 'line-color': '#a0c8f0', 'line-width': 2 } },
    { id: 'building', type: 'fill', paint: { 'fill-color': '#f2eae2' } },
    { id: 'highway-primary-casing', type: 'line', paint: { 'line-color': '#e9ac77' } },
    { id: 'highway-primary', type: 'line', paint: { 'line-color': '#fea', 'line-width': 4 } },
    { id: 'bridge-path', type: 'line', paint: { 'line-color': '#cba' } },
    { id: 'tunnel-railway', type: 'line', paint: { 'line-color': '#bbb' } },
    { id: 'highway-name-major', type: 'symbol', paint: { 'text-color': '#333' } },
    { id: 'poi_transit', type: 'symbol' },
    { id: 'road_oneway', type: 'symbol' },
    { id: 'poi_r1', type: 'symbol' },
  ],
}

function layer(style, id) {
  return style.layers.find((item) => item.id === id)
}

test('the map style mutes bright into HuskyCache colours', () => {
  const style = huskyStyle(BRIGHT)
  assert.equal(layer(style, 'background').paint['background-color'], MAP_COLORS.background)
  assert.deepEqual(layer(style, 'landuse-school').paint, { 'fill-color': '#eceee9', 'fill-opacity': 1 })
  assert.deepEqual(layer(style, 'park').paint, { 'fill-color': '#d9e6d0', 'fill-opacity': 1 })
  assert.equal(layer(style, 'landcover-wood').paint['fill-color'], '#d3e2c9')
  assert.equal(layer(style, 'water').paint['fill-color'], '#c9d9e3')
  // Only the colour changes; the width stays.
  assert.deepEqual(layer(style, 'waterway-river').paint, { 'line-color': '#c9d9e3', 'line-width': 2 })
  assert.equal(layer(style, 'building').paint['fill-outline-color'], '#cdd1c9')
  assert.equal(layer(style, 'highway-primary-casing').paint['line-color'], '#d2d6cf')
  assert.deepEqual(layer(style, 'highway-primary').paint, { 'line-color': '#ffffff', 'line-width': 4 })
  assert.equal(layer(style, 'bridge-path').paint['line-color'], '#c3c8bf')
})

test('railways and road names keep bright’s look, and busy layers are removed', () => {
  const style = huskyStyle(BRIGHT)
  assert.equal(layer(style, 'tunnel-railway').paint['line-color'], '#bbb')
  assert.equal(layer(style, 'highway-name-major').paint['text-color'], '#333')
  for (const id of REMOVED_LAYERS) assert.equal(layer(style, id), undefined)
  assert.ok(layer(style, 'poi_r1'))
})

test('the style given isn’t changed', () => {
  const before = JSON.stringify(BRIGHT)
  huskyStyle(BRIGHT)
  assert.equal(JSON.stringify(BRIGHT), before)
})

test('the style is fetched once and shared; a failed fetch is tried again', async () => {
  let calls = 0
  const failing = async () => {
    calls += 1
    return { ok: false, status: 503 }
  }
  await assert.rejects(loadMapStyle(failing))
  const working = async (url) => {
    calls += 1
    assert.equal(url, BRIGHT_STYLE_URL)
    return { ok: true, json: async () => BRIGHT }
  }
  const first = await loadMapStyle(working)
  const second = await loadMapStyle(working)
  assert.equal(calls, 2)
  assert.equal(first, second)
  assert.equal(layer(first, 'poi_transit'), undefined)
})

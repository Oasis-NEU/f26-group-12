import { featureFilter, validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  BRIGHT_STYLE_URL,
  HIDDEN_POI_CLASSES,
  huskyStyle,
  loadMapStyle,
  MAP_COLORS,
  CAMPUS_LAYER_ID,
  REMOVED_LAYERS,
  STATION_LAYER_ID,
} from '../src/lib/mapStyle.js'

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
  assert.deepEqual(layer(style, 'park').paint, { 'fill-color': '#c6e1b1', 'fill-opacity': 1 })
  assert.equal(layer(style, 'landcover-wood').paint['fill-color'], '#b4d69c')
  assert.equal(layer(style, 'water').paint['fill-color'], '#a6cfe9')
  // Only the colour changes; the width stays.
  assert.deepEqual(layer(style, 'waterway-river').paint, { 'line-color': '#a6cfe9', 'line-width': 2 })
  assert.equal(layer(style, 'building').paint['fill-outline-color'], '#d2c5b6')
  assert.equal(layer(style, 'highway-primary-casing').paint['line-color'], '#d6d1c9')
  assert.deepEqual(layer(style, 'highway-primary').paint, { 'line-color': '#ffffff', 'line-width': 4 })
  assert.equal(layer(style, 'bridge-path').paint['line-color'], '#bfc5bb')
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

// The real thing: OpenFreeMap's bright style as it was on 2026-12-02
// (tests/fixtures/openfreemap-bright.json), checked with MapLibre's own
// filter code (@maplibre/maplibre-gl-style-spec, which comes with
// maplibre-gl), so the test sees what the map would draw.
const REAL_BRIGHT = JSON.parse(readFileSync(new URL('./fixtures/openfreemap-bright.json', import.meta.url), 'utf8'))

// Which layers would draw this place (a point in the map data's "poi"
// layer) at zoom 16, the map page's close-up.
function layersDrawing(style, properties) {
  const feature = { type: 1, properties, geometry: [] }
  return style.layers
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item['source-layer'] === 'poi' && (item.minzoom ?? 0) <= 16)
    .filter(({ item, index }) => featureFilter(item.filter, `layers[${index}].filter`).filter({ zoom: 16 }, feature))
    .map(({ item }) => item.id)
}

// Real places near campus, as the map data has them.
const BUS_STOP = { class: 'bus', subclass: 'bus_stop', name: 'Ruggles - Berth A1', rank: 3 }
const HOSPITAL = { class: 'hospital', subclass: 'hospital', name: 'Brigham and Women’s Hospital', rank: 1 }
const CLINIC = { class: 'hospital', subclass: 'clinic', name: 'Mass General Brigham Express Care', rank: 1 }
const DOCTORS = { class: 'doctors', subclass: 'doctors', name: 'Holtzman Medical Group', rank: 1 }
const PHARMACY = { class: 'pharmacy', subclass: 'pharmacy', name: 'Walgreens', rank: 2 }
const SUBWAY_ENTRANCE = { class: 'entrance', subclass: 'subway_entrance', name: 'Brookline Hills', rank: 3 }
const RUGGLES = { class: 'railway', subclass: 'station', name: 'Ruggles', rank: 1 }
const NORTHEASTERN = { class: 'railway', subclass: 'halt', name: 'Northeastern', rank: 1 }
const LIBRARY = { class: 'library', subclass: 'library', name: 'Coolidge Corner Branch Library', rank: 5 }

test('the real bright style draws bus stops and medical icons (so the check below means something)', () => {
  assert.ok(layersDrawing(REAL_BRIGHT, BUS_STOP).includes('poi_r1'))
  assert.ok(layersDrawing(REAL_BRIGHT, HOSPITAL).includes('poi_r1'))
  assert.ok(layersDrawing(REAL_BRIGHT, RUGGLES).includes('poi_r1'))
})

test('on the real bright style, transit and medical places get no icon, and landmarks keep theirs', () => {
  const style = huskyStyle(REAL_BRIGHT)
  for (const place of [BUS_STOP, HOSPITAL, CLINIC, DOCTORS, PHARMACY, SUBWAY_ENTRANCE]) {
    assert.deepEqual(layersDrawing(style, place), [], `${place.name} is still drawn`)
  }
  assert.deepEqual(layersDrawing(style, LIBRARY), ['poi_r1'])
  // Every icon layer that's left hides them, not just poi_r1.
  for (const item of style.layers.filter((each) => each['source-layer'] === 'poi' && each.layout?.['icon-image'])) {
    assert.ok(JSON.stringify(item.filter).includes('"hospital"'), `${item.id} doesn’t hide medical places`)
  }
})

test('on the real bright style, T and train stations are plain ink names with no icon', () => {
  const style = huskyStyle(REAL_BRIGHT)
  assert.deepEqual(layersDrawing(style, RUGGLES), [STATION_LAYER_ID])
  assert.deepEqual(layersDrawing(style, NORTHEASTERN), [STATION_LAYER_ID])
  const stations = layer(style, STATION_LAYER_ID)
  assert.equal(stations.layout['icon-image'], undefined)
  assert.equal(stations.paint['text-color'], '#171b18')
  // It takes the transit layer's place in the drawing order.
  const position = style.layers.findIndex((item) => item.id === STATION_LAYER_ID)
  assert.equal(style.layers[position - 1].id, 'poi_r1')
  assert.equal(style.layers[position + 1].id, 'highway-name-path')
})

test('on the real bright style, university grounds get the campus tint, right after school grounds', () => {
  const style = huskyStyle(REAL_BRIGHT)
  const position = style.layers.findIndex((item) => item.id === CAMPUS_LAYER_ID)
  assert.equal(style.layers[position - 1].id, 'landuse-school')
  const campus = style.layers[position]
  assert.equal(campus.paint['fill-color'], MAP_COLORS.campus)
  assert.equal(campus.source, layer(style, 'landuse-school').source)
  const tints = (properties) => featureFilter(campus.filter, 'campus').filter({ zoom: 15 }, { type: 3, properties })
  assert.ok(tints({ class: 'university' }))
  assert.ok(tints({ class: 'college' }))
  assert.ok(!tints({ class: 'residential' }))
})

test('the real bright style, toned down, is still a valid MapLibre style', () => {
  const style = huskyStyle(REAL_BRIGHT)
  const { note, ...withoutNote } = style
  assert.ok(note)
  assert.deepEqual(validateStyleMin(withoutNote), [])
  for (const id of REMOVED_LAYERS) assert.equal(layer(style, id), undefined)
  assert.ok(HIDDEN_POI_CLASSES.includes('bus'))
})

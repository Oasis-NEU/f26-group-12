import assert from 'node:assert/strict'
import test from 'node:test'
import { easeOut, isInView, LONG_MOVE_MS, moveDuration, SHORT_MOVE_MS, zoomStep, ZOOM_MS } from '../src/lib/mapMotion.js'

// Just enough of a map for these: a 1000 × 800 map where each 0.001° of
// longitude east of -71.1 is 50px across, so -71.09 is at x = 500 (the
// middle) and -71.06 is off the right edge. padding is the part covered by
// something floating over the map (the desktop list panel).
function stubMap({ zoom = 15, padding = { top: 0, right: 0, bottom: 0, left: 0 } } = {}) {
  const calls = []
  const map = {
    calls,
    zooming: false,
    getZoom: () => zoom,
    isZooming: () => map.zooming,
    project: ([lng]) => ({ x: (lng + 71.1) * 50000, y: 400 }),
    getContainer: () => ({ clientWidth: 1000, clientHeight: 800 }),
    getPadding: () => padding,
    zoomTo: (target, options) => calls.push({ target, ...options }),
  }
  return map
}

test('the camera curve starts fast and ends exactly on target', () => {
  assert.equal(easeOut(0), 0)
  assert.equal(easeOut(1), 1)
  // Most of the way there in the first third, like the theme's ease-out.
  assert.ok(easeOut(1 / 3) > 0.8)
})

test('short moves are quicker than long ones, and reduced motion jumps', () => {
  const map = stubMap()
  assert.equal(moveDuration(map, { lat: 42.34, lng: -71.09 }, false), SHORT_MOVE_MS)
  assert.equal(moveDuration(map, { lat: 42.36, lng: -71.06 }, false), LONG_MOVE_MS)
  assert.equal(moveDuration(map, { lat: 42.36, lng: -71.06 }, true), 0)
  // A spot behind the desktop list panel isn't on screen, so it's a long move.
  const withPanel = stubMap({ padding: { top: 0, right: 0, bottom: 0, left: 416 } })
  assert.equal(moveDuration(withPanel, { lat: 42.34, lng: -71.095 }, false), LONG_MOVE_MS)
  assert.equal(moveDuration(withPanel, { lat: 42.34, lng: -71.09 }, false), SHORT_MOVE_MS)
  assert.equal(isInView(withPanel, { lat: 42.34, lng: -71.095 }), false)
  // Every camera move stays at or under 500ms.
  assert.ok(LONG_MOVE_MS <= 500 && SHORT_MOVE_MS <= LONG_MOVE_MS)
})

test('zoom steps are whole levels, kept in range, and quick presses add up', () => {
  const map = stubMap({ zoom: 15.4 })
  zoomStep(map, 1, 10, 19)
  assert.equal(map.calls[0].target, 16)
  assert.equal(map.calls[0].duration, ZOOM_MS)
  // A press while that zoom is still easing goes on from its target.
  map.zooming = true
  zoomStep(map, 1, 10, 19)
  assert.equal(map.calls[1].target, 17)
  const top = stubMap({ zoom: 19 })
  zoomStep(top, 1, 10, 19)
  assert.equal(top.calls[0].target, 19)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { popupPlacement } from '../src/lib/popupPlacement.js'

// The desktop map at 1024 x 700: the list panel covers the left 416px, and
// the filter bar reaches 64px down. The popup is about 290 x 260 with its
// gap from the pin.
const MAP = {
  mapWidth: 1024,
  mapHeight: 700,
  padding: { top: 0, right: 0, bottom: 0, left: 416 },
  topInset: 64,
  popupWidth: 290,
  popupHeight: 260,
}

test('with room, the popup opens up and to the right, as in Figma', () => {
  assert.equal(popupPlacement({ ...MAP, x: 600, y: 500 }), 'above-right')
})

test('near the right edge it opens to the left', () => {
  // The pin that was cut off by 200px at 1024 wide.
  assert.equal(popupPlacement({ ...MAP, x: 914, y: 500 }), 'above-left')
})

test('near the top, or under the filter bar, it opens below', () => {
  assert.equal(popupPlacement({ ...MAP, x: 600, y: 120 }), 'below-right')
  assert.equal(popupPlacement({ ...MAP, x: 900, y: 90 }), 'below-left')
  // Signed out there's no bar, so a pin at 290 still fits above.
  assert.equal(popupPlacement({ ...MAP, topInset: 0, x: 600, y: 290 }), 'above-right')
  assert.equal(popupPlacement({ ...MAP, x: 600, y: 290 }), 'below-right')
})

test('on a map too small for either side, it picks the roomier one', () => {
  const small = { ...MAP, mapWidth: 700, mapHeight: 300 }
  // 284px right of the pin, 0 left of it (the panel): stays right.
  assert.equal(popupPlacement({ ...small, x: 416, y: 280 }), 'above-right')
  assert.equal(popupPlacement({ ...small, x: 680, y: 150, topInset: 0 }), 'above-left')
})

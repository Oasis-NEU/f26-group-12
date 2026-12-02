// How the maps move when someone presses something (a card in the list,
// "Back to campus", "Show my location", zoom, picking an address). MapLibre
// animates the camera itself; these pick how long it takes and its curve,
// so every map moves the same way (DESIGN.md → Map Page → Motion).
//
// - Short moves (the spot is already on screen) take 300ms; longer ones
//   450ms, so the map has time to show where it's going. These are the
//   only animations allowed past 300ms: they move the whole view.
// - Zoom buttons ease over 200ms.
// - With reduced motion on, the map jumps straight there.
// - A pin click never moves the map (that code doesn't call these).

export const SHORT_MOVE_MS = 300
export const LONG_MOVE_MS = 450
export const ZOOM_MS = 200

// The theme's ease-out, cubic-bezier(0.23, 1, 0.32, 1) (index.css), as the
// function MapLibre wants. That curve is the CSS version of this one
// ("ease-out quint"): it starts fast, so the map answers the press at once,
// then settles gently.
export function easeOut(t) {
  return 1 - (1 - t) ** 5
}

// Whether the person asked their device for less motion.
export function prefersReducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

// Whether center ({ lat, lng }) is in the part of the map people can see.
// The map's padding is the part covered by something floating over it (on
// desktop, the list panel on the left; see MapPage), so a spot behind the
// panel doesn't count as on screen.
export function isInView(map, center) {
  const { x, y } = map.project([center.lng, center.lat])
  const { clientWidth, clientHeight } = map.getContainer()
  const { top, right, bottom, left } = map.getPadding()
  return x >= left && x <= clientWidth - right && y >= top && y <= clientHeight - bottom
}

// How long to take moving to center ({ lat, lng }): short if it's already on
// screen, longer if not, and no time at all with reduced motion.
export function moveDuration(map, center, reduced = prefersReducedMotion()) {
  if (reduced) return 0
  return isInView(map, center) ? SHORT_MOVE_MS : LONG_MOVE_MS
}

// Eases map to center, at zoom (or the current zoom). The spot lands in the
// middle of the visible part of the map (MapLibre leaves out the padding).
export function moveTo(map, center, zoom = map.getZoom()) {
  map.easeTo({ center: [center.lng, center.lat], zoom, duration: moveDuration(map, center), easing: easeOut })
}

// Where each map's zoom buttons were last heading, so quick presses add up:
// a press while the last zoom is still easing starts from its target.
const zoomTargets = new WeakMap()

// One zoom step in (+1) or out (-1), kept between min and max.
export function zoomStep(map, step, min, max) {
  const key = map.getMap?.() ?? map
  const heading = map.isZooming() ? zoomTargets.get(key) : undefined
  const target = Math.min(max, Math.max(min, (heading ?? Math.round(map.getZoom())) + step))
  zoomTargets.set(key, target)
  map.zoomTo(target, { duration: prefersReducedMotion() ? 0 : ZOOM_MS, easing: easeOut })
}

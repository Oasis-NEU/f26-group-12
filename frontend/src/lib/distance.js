// Distances between spots on the map, for listing the caches nearest a
// searched address (or the person) first and saying how far each one is.
// Everything runs in the browser: the person's position is never saved or
// sent anywhere, and neither is anything worked out from it.

const EARTH_RADIUS_M = 6_371_000

function toRadians(degrees) {
  return (degrees * Math.PI) / 180
}

// The distance in metres between two { lat, lng } spots, along the ground
// (the "haversine" formula, which allows for the Earth being round).
export function distanceMeters(from, to) {
  const dLat = toRadians(to.lat - from.lat)
  const dLng = toRadians(to.lng - from.lng)
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)))
}

// A copy of items sorted nearest to point first. where(item) gives an
// item's { lat, lng }, or null when it has none; those go last, in their
// original order.
export function nearestFirst(items, point, where) {
  return items
    .map((item, index) => {
      const spot = where(item)
      return { item, index, distance: spot ? distanceMeters(point, spot) : Infinity }
    })
    .sort((a, b) => a.distance - b.distance || a.index - b.index)
    .map(({ item }) => item)
}

// About how fast people walk, in metres a minute (about 5 km an hour).
export const WALK_METERS_PER_MINUTE = 80

// How far a cache is, the way the map shows it: "350 m · 4 min walk", or
// "1.2 km · 15 min walk" from 1 km. It's a rough guide (straight line, not
// along the paths), so metres are rounded to the nearest 10 and the walk to
// whole minutes (at least 1).
export function formatDistance(meters) {
  if (!Number.isFinite(meters) || meters < 0) return ''
  const minutes = Math.max(1, Math.round(meters / WALK_METERS_PER_MINUTE))
  const rounded = Math.round(meters / 10) * 10
  // No-break spaces (\u00a0) keep "350 m" and "4 min walk" from splitting
  // across lines in a narrow card.
  const far = rounded >= 1000 ? `${(meters / 1000).toFixed(1)}\u00a0km` : `${rounded}\u00a0m`
  return `${far} · ${minutes}\u00a0min\u00a0walk`
}

// Where distances are measured from on the map: the searched address (from
// ?near=) when there is one, or else the person's own position after they
// pressed "Show my location". Each is { lat, lng } or null; the result is
// { point, from: 'near' | 'you' } or null when there's neither.
export function referencePoint(near, position) {
  if (near) return { point: { lat: near.lat, lng: near.lng }, from: 'near' }
  if (position) return { point: { lat: position.lat, lng: position.lng }, from: 'you' }
  return null
}

// Distances between spots on the map, for listing the caches nearest a
// searched address first. Everything runs in the browser; nothing is sent.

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

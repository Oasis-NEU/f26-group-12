// The cache search lives in the address bar as ?q= (e.g. /map?q=snell), so
// the header's search box and the map read the same thing, a search survives
// a reload, and a search started on another page carries over to the map.

export const SEARCH_PARAM = 'q'

// The search in these URLSearchParams ('' when there's none).
export function readSearch(params) {
  return params.get(SEARCH_PARAM) ?? ''
}

// A copy of params with the search set to text (removed when it's empty), so
// other parts of the address are kept.
export function withSearch(params, text) {
  const next = new URLSearchParams(params)
  if (text) next.set(SEARCH_PARAM, text)
  else next.delete(SEARCH_PARAM)
  return next
}

// Where pressing Enter in the header search goes from another page: the map,
// showing what matches.
export function mapSearchPath(text) {
  const trimmed = text.trim()
  return trimmed ? `/map?${SEARCH_PARAM}=${encodeURIComponent(trimmed)}` : '/map'
}

// A street address or place picked in the header search is kept in the
// address bar too, as ?near=lat,lng&label=…, e.g.
// /map?near=42.33895,-71.08806&label=360%20Huntington%20Avenue
// The map centres there and lists the nearest caches first, and a reload or
// Back keeps it. It's the spot that was searched for, never the person's
// own location.
export const NEAR_PARAM = 'near'
export const NEAR_LABEL_PARAM = 'label'

// Rounded to about 1 m, so the address stays short.
function roundCoordinate(value) {
  return Math.round(value * 1e5) / 1e5
}

// The searched place in these URLSearchParams, as { lat, lng, label }, or
// null when there's none (or it isn't a real spot).
export function readNear(params) {
  const [lat, lng] = (params.get(NEAR_PARAM) ?? '').split(',').map((part) => (part.trim() ? Number(part) : NaN))
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  const label = (params.get(NEAR_LABEL_PARAM) ?? '').trim()
  return { lat, lng, label: label || 'the place you searched for' }
}

// A copy of params showing the caches near place ({ lat, lng, label }), or
// without a place when it's null. Picking a place clears the typed search,
// since the address itself isn't in any cache's name.
export function withNear(params, place) {
  const next = new URLSearchParams(params)
  if (place) {
    next.set(NEAR_PARAM, `${roundCoordinate(place.lat)},${roundCoordinate(place.lng)}`)
    next.set(NEAR_LABEL_PARAM, place.label)
    next.delete(SEARCH_PARAM)
  } else {
    next.delete(NEAR_PARAM)
    next.delete(NEAR_LABEL_PARAM)
  }
  return next
}

// The map showing the caches near place, from another page.
export function mapNearPath(place) {
  return `/map?${withNear(new URLSearchParams(), place)}`
}

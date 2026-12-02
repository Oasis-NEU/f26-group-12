// Street addresses and named places ("360 Huntington Ave", "Snell Library")
// for the header search, from Photon: Komoot's free geocoder built on
// OpenStreetMap. A geocoder turns typed text into a spot on the map. Photon
// needs no API key and allows search-as-you-type within fair use, so the
// header asks it at most once per pause in typing (useAddressSuggestions.js).
//
// Privacy: whatever someone types in the search box (3+ characters) is sent
// to Komoot's servers (photon.komoot.io) to look it up. Nothing else is: we
// bias the results toward campus with a fixed point and box below, never the
// person's own location, and nothing is saved.

export const PHOTON_URL = 'https://photon.komoot.io/api/'
// Results near campus come first (the middle of campus, not the person).
const CAMPUS = { lat: 42.3398, lng: -71.0892 }
// Only the Boston area: Cambridge to Dorchester, Brookline to the harbour.
// minLon, minLat, maxLon, maxLat.
const BOSTON_AREA = [-71.2, 42.22, -70.95, 42.43]
// Photon is asked for a few, then repeats are dropped and the rest capped.
const ASK_FOR = 5
export const MAX_ADDRESSES = 3
// Fewer letters than this match half of Boston, so they aren't sent.
export const MIN_ADDRESS_LENGTH = 3

// Whether this text is worth sending to Photon.
export function wantsAddressSearch(text) {
  return text.trim().length >= MIN_ADDRESS_LENGTH
}

// The address to ask Photon for, e.g.
// https://photon.komoot.io/api/?q=snell&limit=5&lat=42.3398&lon=-71.0892&bbox=…
export function photonUrl(text) {
  const params = new URLSearchParams({
    q: text.trim(),
    limit: String(ASK_FOR),
    lat: String(CAMPUS.lat),
    lon: String(CAMPUS.lng),
    bbox: BOSTON_AREA.join(','),
    lang: 'en',
  })
  return `${PHOTON_URL}?${params}`
}

// "360 Huntington Avenue", or just the street, from Photon's parts.
function streetLine(props) {
  if (!props.street) return ''
  return props.housenumber ? `${props.housenumber} ${props.street}` : props.street
}

// One result as a suggestion: { id, label, detail, lat, lng }.
//   label: what it's called ("Snell Library", or "360 Huntington Avenue"
//     for a plain address);
//   detail: where it is ("360 Huntington Avenue, Boston"; for a plain
//     address, the neighbourhood and city).
// Returns null for a result without a usable name or spot.
export function toAddress(feature) {
  const props = feature?.properties ?? {}
  const [lng, lat] = feature?.geometry?.coordinates ?? []
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  const street = streetLine(props)
  const town = props.city ?? props.town ?? props.village ?? ''
  const label = props.name || street
  if (!label) return null

  const detailParts = props.name ? [street, town] : [props.district ?? props.locality, town]
  const detail = detailParts.filter((part) => part && part !== label).join(', ')
  return {
    id: `${props.osm_type ?? ''}${props.osm_id ?? `${lat},${lng}`}`,
    label,
    detail,
    lat,
    lng,
  }
}

// Photon's answer as at most MAX_ADDRESSES suggestions, in Photon's order,
// without repeats (OpenStreetMap often has a building and its grounds under
// the same name and address).
export function parsePhotonResults(json, max = MAX_ADDRESSES) {
  const seen = new Set()
  const addresses = []
  for (const feature of json?.features ?? []) {
    const address = toAddress(feature)
    if (!address) continue
    const key = `${address.label}|${address.detail}`.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    addresses.push(address)
    if (addresses.length === max) break
  }
  return addresses
}

// Asks Photon for the addresses matching text. signal lets a newer search
// cancel this one (AbortController).
export async function searchAddresses(text, { signal, fetchJson = fetch } = {}) {
  const response = await fetchJson(photonUrl(text), { signal })
  if (!response.ok) throw new Error(`Address search failed (${response.status}).`)
  return parsePhotonResults(await response.json())
}

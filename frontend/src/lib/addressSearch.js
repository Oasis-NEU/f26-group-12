// Street addresses and named places ("360 Huntington Ave", "Snell Library")
// for the header search and the phone map's search box, from Photon: Komoot's free geocoder built on
// OpenStreetMap. A geocoder turns typed text into a spot on the map. Photon
// needs no API key and allows search-as-you-type within fair use, so the
// search boxes ask it at most once per pause in typing
// (useAddressSuggestions.js), and never twice for the same text in a visit.
//
// Privacy: whatever someone types in the search box (3+ characters) is sent
// to Komoot's servers (photon.komoot.io) to look it up. Nothing else is: we
// bias the results toward campus with a fixed point and box below, never the
// person's own location, and nothing is saved. Wherever addresses are
// suggested, a line says so: "Addresses are looked up with Photon by
// Komoot · © OpenStreetMap" (components/SuggestionList.jsx).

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

// Answers already fetched in this visit, so typing the same thing again (or
// deleting a letter and putting it back) doesn't ask Photon again. Kept in
// memory only, so it's gone on reload, and capped at MAX_REMEMBERED: when
// it's full, the oldest answer is forgotten.
const MAX_REMEMBERED = 50
const remembered = new Map()

// The key for an answer: the text as Photon sees it, ignoring capitals and
// extra spaces ("Snell  library" and "snell library" are the same search).
function cacheKey(text) {
  return text.trim().replace(/\s+/g, ' ').toLowerCase()
}

// The addresses already found for text in this visit, or undefined.
export function rememberedAddresses(text) {
  return remembered.get(cacheKey(text))
}

function remember(text, addresses) {
  const key = cacheKey(text)
  remembered.delete(key)
  remembered.set(key, addresses)
  // A Map keeps the order things were added, so the first key is the oldest.
  if (remembered.size > MAX_REMEMBERED) remembered.delete(remembered.keys().next().value)
}

// Forgets every remembered answer (for tests).
export function forgetAddresses() {
  remembered.clear()
}

// Asks Photon for the addresses matching text (or answers from memory if it
// already has). signal lets a newer search cancel this one
// (AbortController). The request doesn't say which page it came from
// (no-referrer), so Komoot only sees the text.
export async function searchAddresses(text, { signal, fetchJson = fetch } = {}) {
  const known = rememberedAddresses(text)
  if (known) return known
  const response = await fetchJson(photonUrl(text), { signal, referrerPolicy: 'no-referrer' })
  if (!response.ok) throw new Error(`Address search failed (${response.status}).`)
  const addresses = parsePhotonResults(await response.json())
  remember(text, addresses)
  return addresses
}

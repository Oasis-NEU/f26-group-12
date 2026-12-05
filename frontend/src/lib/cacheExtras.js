// The extra facts on a cache's page, under its description: who hid it
// and when, and the caches nearest to it. Each function takes the Supabase
// client, so tests can pass in a fake one.
//
// Nothing here reads secret codes, finds or anyone's location: the hider's
// username comes from profiles (public, like the leaderboard), and
// "nearby" is measured from the cache's own spot.

import { distanceMeters, formatDistance } from './distance.js'
import { isPlaceholderUsername } from './profile.js'

export const NEARBY_LIMIT = 3

// The hider's username, or null (no hider on record, or it couldn't load).
// Also null for the database's stand-in name ("user_" and the start of
// their id), which isn't a name anyone chose: the page then says just
// "Hidden on Nov 30."
export async function loadHiderName(supabase, userId) {
  if (!userId) return null
  const { data, error } = await supabase.from('profiles').select('username').eq('id', userId).maybeSingle()
  if (error) throw error
  const name = data?.username ?? null
  return isPlaceholderUsername(name, userId) ? null : name
}

// The other caches on the map, nearest to this one first, at most limit,
// each with distance (metres) and distanceText ("350 m · 4 min walk").
// caches: the map's caches ({ id, latitude, longitude, ... }).
export function nearbyCaches(caches, cache, limit = NEARBY_LIMIT) {
  const from = spotOf(cache)
  if (!from) return []
  return caches
    .filter((other) => other.id !== cache.id && spotOf(other))
    .map((other) => ({ ...other, distance: distanceMeters(from, spotOf(other)) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
    .map((other) => ({ ...other, distanceText: formatDistance(other.distance) }))
}

function spotOf(cache) {
  const lat = Number(cache?.latitude)
  const lng = Number(cache?.longitude)
  if (cache?.latitude == null || cache?.longitude == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null
  return { lat, lng }
}

// "Hidden by husky_hunter on Nov 30." (or "Hidden on Nov 30." with no
// name, "Hidden by husky_hunter." with no date), split so the page can
// bold the name: { before, name, after }. null when there's neither.
// placedAt: when it went on the map. now is for tests.
export function hiddenByParts(name, placedAt, now = new Date()) {
  const date = shortDate(placedAt, now)
  if (!name && !date) return null
  const on = date ? ` on ${date}` : ''
  if (!name) return { before: `Hidden${on}.`, name: '', after: '' }
  return { before: 'Hidden by ', name, after: `${on}.` }
}

// "Nov 30" this year, "Nov 30, 2025" before, or ''.
function shortDate(timestamp, now) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const options =
    date.getFullYear() === now.getFullYear()
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' }
  return date.toLocaleDateString('en-US', options)
}

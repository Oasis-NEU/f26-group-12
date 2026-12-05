import { loadCacheRatings } from './cacheRatings.js'
import { placeName } from './cacheSearch.js'
import { loadLeaderboard } from './leaderboard.js'
import { isMissingIconColumn, profileIconId } from './profileIcon.js'

// Someone's public profile (/people/:username): what anyone can already
// see about them elsewhere on the site, in one place.
//   who they are   username, profile icon and when they joined (profiles is
//                  public, like the leaderboard)
//   caches         the caches they've hidden that are on the map (active
//                  and placed), with their ratings, as on the map's cards
//   standing       their points, finds and rank, from the leaderboard
//                  database function (totals only, as on the Leaderboard),
//                  loaded on its own (loadStanding) so a slow board never
//                  holds up the rest
// Never which caches they've found or when (that's where someone was, and
// stays private, like the Journal), never secret codes, never their email.

// How many people to look through for their standing: the most the
// leaderboard function returns.
export const STANDING_LIMIT = 100

const PROFILE_COLUMNS = 'id, username, created_at, avatar_icon'
const CACHE_COLUMNS = 'id, title, location_name, difficulty, image, placed_at'

// Loads the profile. Returns null when nobody has that username (maybe
// they changed it), else { person, caches }:
//   person    { id, username, icon, joinedAt }
//   caches    newest placed first, each with rating ({ average, count },
//             or undefined if ratings couldn't load)
// Throws if the profile or their caches couldn't load.
export async function loadPerson(supabase, username) {
  const name = String(username ?? '').trim()
  if (!name) return null
  const profile = await findProfile(supabase, name)
  if (!profile) return null

  const cachesResult = await supabase
    .from('caches')
    .select(CACHE_COLUMNS)
    .eq('created_by', profile.id)
    // Only what's on the map: the database also lets you read your own
    // taken-down and unplaced caches, which others can't see.
    .eq('is_active', true)
    .not('placed_at', 'is', null)
    .order('placed_at', { ascending: false })
  if (cachesResult.error) throw cachesResult.error
  const found = cachesResult.data ?? []

  const ratings = found.length
    ? await loadCacheRatings(
        supabase,
        found.map((cache) => cache.id),
      ).catch(() => null)
    : {}

  return {
    person: {
      id: profile.id,
      username: profile.username ?? name,
      icon: profileIconId(profile.avatar_icon),
      joinedAt: profile.created_at ?? null,
    },
    caches: found.map((cache) => ({
      ...cache,
      rating: ratings ? (ratings[cache.id] ?? { average: null, count: 0 }) : undefined,
    })),
  }
}

// Their place on the board (see standingFor), or undefined if the
// leaderboard couldn't load (the page then leaves the line out).
export async function loadStanding(supabase, username) {
  try {
    const board = await loadLeaderboard(supabase, STANDING_LIMIT)
    return standingFor(board.rows, username, STANDING_LIMIT)
  } catch {
    return undefined
  }
}

// The profile with exactly that username, or else the one profile whose
// username matches ignoring capitals (so /people/shmingledorf still finds
// Shmingledorf), or null.
async function findProfile(supabase, username) {
  const exact = await selectProfiles(supabase, (query) => query.eq('username', username).limit(1))
  if (exact.length) return exact[0]
  // ilike ignores capitals; _ and % are wildcards there, so they're escaped
  // to mean themselves. Two matches would be a guess, so neither is used.
  const pattern = username.replace(/[\\%_]/g, (character) => `\\${character}`)
  const loose = await selectProfiles(supabase, (query) => query.ilike('username', pattern).limit(2))
  return loose.length === 1 ? loose[0] : null
}

async function selectProfiles(supabase, filter) {
  const run = (columns) => filter(supabase.from('profiles').select(columns))
  let result = await run(PROFILE_COLUMNS)
  // Before the profile icon column existed: the same without it.
  if (result.error && isMissingIconColumn(result.error)) result = await run('id, username, created_at')
  if (result.error) throw result.error
  return result.data ?? []
}

// Someone's place on the board (rows: the leaderboard's top people):
//   { rank, points, finds }  they're on it
//   { rank: null, points: 0, finds: 0 }  not on it yet (no finds), which
//                            we can only tell when the board is shorter
//                            than the most it returns
//   null                     not in a full board: somewhere further down,
//                            so it's not known
export function standingFor(rows, username, limit = STANDING_LIMIT) {
  const row = rows.find((person) => person.username === username)
  if (row) return { rank: row.rank, points: row.points, finds: row.finds }
  return rows.length < limit ? { rank: null, points: 0, finds: 0 } : null
}

// The address of someone's profile. Usernames can hold characters that
// mean something in an address, so it's encoded.
export function personPath(username) {
  return `/people/${encodeURIComponent(username)}`
}

// The line above someone's caches, naming where they are, so the page says
// where on campus they've sent people: "Their caches are at Bunny Statue,
// Snell Library 4th Floor and Krentzman Quad Sign." Up to 3 places (in the
// cards' order, each once), then "and 2 more places". '' with none.
// isYou: "Your caches are at …".
export function placesText(caches, isYou = false) {
  const seen = new Set()
  const places = []
  for (const cache of caches) {
    const place = placeName(cache.location_name)
    const key = place.toLowerCase()
    if (place && !seen.has(key)) {
      seen.add(key)
      places.push(place)
    }
  }
  if (!places.length) return ''
  const named = places.slice(0, 3)
  const more = places.length - named.length
  let list
  if (more > 0) list = `${named.join(', ')} and ${more === 1 ? '1 more place' : `${more} more places`}`
  else if (named.length === 1) list = named[0]
  else list = `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}`
  return `${isYou ? 'Your' : 'Their'} caches are at ${list}.`
}

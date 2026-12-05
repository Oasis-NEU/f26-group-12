import { USERNAME_MAX_LENGTH, checkUsername } from './auth.js'
import { profileIconId, selectProfileRow } from './profileIcon.js'

// The Profile page's data: your username and profile icon, when you joined, your points and
// finds, how many caches you've hidden, and your place on the leaderboard.
//
// Each comes from where the rest of the site gets it, so the numbers always
// agree:
//   points and finds  finds.points, added up like the Journal, the account
//                     menu and the leaderboard (each find stores the points
//                     it earned when it was logged)
//   last find         your newest find, with its cache's name and place
//                     (none when its cache was taken down: finders can't
//                     read taken-down caches)
//   caches hidden     caches you made, taken-down ones included (as on My
//                     caches; the database lets a hider read their own)
//   rank              the leaderboard database function: asked for the top
//                     1, it also returns your own row when you're further
//                     down (supabase/changes/2026-11-27_leaderboard.sql)
// None of it selects secret_code.

// How long to wait before giving up and offering Try again.
export const PROFILE_TIMEOUT_MS = 15000

// Loads the profile. Returns { username, icon, joinedAt, points, finds,
// hidden, rank, lastFind }: icon is a profile icon's name, or null for
// initials (also before the database has the column: see profileIcon.js); lastFind is null with no finds, else { foundAt, cache }
// (cache is { id, title, location_name }, or null if it was taken down);
// rank is null with no finds yet (you're not on the board), or if
// the leaderboard couldn't load (the rest of the page still shows). Throws
// if the rest fails or takes longer than timeoutMs.
export async function loadProfile(supabase, userId, timeoutMs = PROFILE_TIMEOUT_MS) {
  const [profileResult, findsResult, hiddenResult, rank] = await withTimeout(
    Promise.all([
      selectProfileRow(supabase, userId, 'username, created_at'),
      supabase
        .from('finds')
        .select('points, created_at, caches(id, title, location_name)')
        .eq('finder_id', userId)
        .order('created_at', { ascending: false }),
      supabase.from('caches').select('id', { count: 'exact', head: true }).eq('created_by', userId),
      loadRank(supabase),
    ]),
    timeoutMs,
  )
  if (profileResult.error) throw profileResult.error
  if (findsResult.error) throw findsResult.error
  if (hiddenResult.error) throw hiddenResult.error
  if (!profileResult.data) throw new Error('no profile')

  const finds = findsResult.data ?? []
  return {
    username: profileResult.data.username ?? '',
    icon: profileIconId(profileResult.data.avatar_icon),
    joinedAt: profileResult.data.created_at ?? null,
    points: finds.reduce((total, find) => total + (Number(find.points) || 0), 0),
    finds: finds.length,
    hidden: Number(hiddenResult.count) || 0,
    rank,
    lastFind: finds.length ? { foundAt: finds[0].created_at ?? null, cache: finds[0].caches ?? null } : null,
  }
}

// Your place on the leaderboard, or null (not on it yet, or it failed).
async function loadRank(supabase) {
  try {
    const { data, error } = await supabase.rpc('leaderboard', { p_limit: 1 })
    if (error) return null
    const mine = (data ?? []).find((row) => row.is_me === true)
    return mine ? Number(mine.rank) || null : null
  } catch {
    return null
  }
}

// Rejects with Error('timeout') if the promise takes longer than ms, so a
// dead connection ends in the error state instead of "Loading…" forever.
function withTimeout(promise, ms) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

// Saves a new username (the same rules as sign-up: not blank, at most 30
// characters). Returns the saved username, or throws an Error
// whose message is what to show under the field.
export async function saveUsername(supabase, userId, username) {
  const value = username.trim()
  const problem = checkUsername(value)
  if (problem) throw new Error(problem)
  let result
  try {
    result = await supabase.from('profiles').update({ username: value }).eq('id', userId).select('username')
  } catch {
    throw new Error(USERNAME_ERRORS.network)
  }
  const { data, error } = result
  if (error) throw new Error(describeUsernameError(error))
  // No row came back: the save didn't reach this account's profile.
  if (!data?.length) throw new Error(USERNAME_ERRORS.other)
  return data[0].username
}

const USERNAME_ERRORS = {
  taken: 'That username is taken. Try another.',
  length: `Usernames can be up to ${USERNAME_MAX_LENGTH} characters.`,
  network: 'HuskyCache couldn’t be reached. Check your connection and try again.',
  other: 'Your username couldn’t be saved. Try again in a moment.',
}

// What a failed save means, in words.
export function describeUsernameError(error) {
  const code = String(error?.code ?? '')
  const message = String(error?.message ?? '')
  // 23505: another profile has it (usernames are unique).
  if (code === '23505' || /duplicate key|unique/i.test(message)) return USERNAME_ERRORS.taken
  // 23514: the database's length rule.
  if (code === '23514' || /username_length/i.test(message)) return USERNAME_ERRORS.length
  if (error?.name === 'TypeError' || /failed to fetch|network/i.test(message)) return USERNAME_ERRORS.network
  return USERNAME_ERRORS.other
}

// "Joined November 2026", in the viewer's time zone; '' if unknown.
export function joinedText(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  return `Joined ${date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`
}

// The words beside each number: "1 point" / "12 points", "1 cache found" /
// "5 caches found", "1 cache hidden" / "2 caches hidden".
export function statLabels({ points, finds, hidden }) {
  return {
    points: points === 1 ? 'point' : 'points',
    finds: finds === 1 ? 'cache found' : 'caches found',
    hidden: hidden === 1 ? 'cache hidden' : 'caches hidden',
  }
}

// The line under points: where you stand on the leaderboard, that you're
// not on it yet (no finds), or '' when you have finds but the leaderboard
// couldn't load.
export function rankText({ rank, finds }) {
  if (rank) return `#${rank} on the leaderboard`
  return finds === 0 ? 'Not on the leaderboard yet' : ''
}

// "Nov 30" this year, "Nov 30, 2025" before (in the viewer's time zone), or
// '' if unknown. now is for tests.
export function findDateText(timestamp, now = new Date()) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const options = date.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }
  return date.toLocaleDateString('en-US', options)
}

// True for the name the database gives an account made without one
// ("user_" and the start of its id: handle_new_user in schema.sql), so the
// page can offer to choose a real one.
export function isPlaceholderUsername(username, userId) {
  return Boolean(userId) && username === `user_${String(userId).slice(0, 8)}`
}

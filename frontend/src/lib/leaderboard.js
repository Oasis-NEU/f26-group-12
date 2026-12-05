import { profileIconId } from './profileIcon.js'

// The leaderboard, from the leaderboard database function
// (supabase/changes/2026-11-27_leaderboard.sql). Each person can only read
// their own finds, so the database adds everyone's points up and returns
// totals only: rank, username, profile icon (since
// 2026-12-04_profile-icons.sql), points and number of finds. No user ids and
// never which caches anyone found; is_me marks the logged-in person's row,
// and in_top says whether a row is in the list or is your own row from
// further down.

// How many people the page lists.
export const LEADERBOARD_LIMIT = 50

// How long to wait for the board before giving up and offering Try again.
export const LEADERBOARD_TIMEOUT_MS = 15000

// Loads the board. Returns:
//   rows         the top people, best first: { rank, username, icon,
//                points, finds, isMe } (icon: a profile icon's name, or
//                null for initials)
//   ownRowBelow  your own row when you're logged in, have a find, but aren't
//                in the top (the page shows it under the list), else null
// Throws if the function fails (for example, it hasn't been run in Supabase
// yet) or gives no answer within timeoutMs, so the page can say the board
// couldn't load.
export async function loadLeaderboard(supabase, limit = LEADERBOARD_LIMIT, timeoutMs = LEADERBOARD_TIMEOUT_MS) {
  const { data, error } = await withTimeout(supabase.rpc('leaderboard', { p_limit: limit }), timeoutMs)
  if (error) throw error
  const rows = []
  let ownRowBelow = null
  // in_top says which list each row belongs to: the top, or (only ever your
  // own row) under it.
  for (const row of data ?? []) {
    if (row.in_top === false) {
      if (row.is_me === true) ownRowBelow = toPerson(row)
    } else {
      rows.push(toPerson(row))
    }
  }
  return { rows, ownRowBelow }
}

// Rejects with Error('timeout') if the promise takes longer than ms (the
// same helper as useCacheDetail's), so a dead connection ends in the error
// state instead of "Loading…" forever.
function withTimeout(promise, ms) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

// Numbers can arrive as strings from Postgres, so they're turned into numbers.
function toPerson(row) {
  return {
    rank: Number(row.rank) || 0,
    username: row.username ?? '',
    icon: profileIconId(row.avatar_icon),
    points: Number(row.points) || 0,
    finds: Number(row.finds) || 0,
    isMe: row.is_me === true,
  }
}

// The line at the top for someone on the board: "You're #23 with 9 points."
export function yourRankLine(person) {
  const points = person.points === 1 ? '1 point' : `${person.points} points`
  return `You’re #${person.rank} with ${points}.`
}

// "1 find", "8 finds".
export function findsLabel(finds) {
  return finds === 1 ? '1 find' : `${finds} finds`
}

// The word after a points number: "pts" on screen ("1 pt"), and the whole
// word for screen readers, which would otherwise spell out "p-t-s".
export function pointsUnit(points) {
  return points === 1 ? { short: 'pt', spoken: 'point' } : { short: 'pts', spoken: 'points' }
}

// "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "112th".
export function ordinal(n) {
  const tens = n % 100
  if (tens >= 11 && tens <= 13) return `${n}th`
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`
}

// How much of the board "Find logged!" loads to find your place: the
// function's most (100), so the people around you are almost always in it.
export const STANDING_LIMIT = 100

// How many rows the "Find logged!" slice shows: the person just above you,
// you, and the person under you (often someone you just passed).
export const STANDING_ROWS = 3

// Where a find just left you, from the board loaded after it (see
// loadLeaderboard) and the points it earned. Returns null if your row isn't
// there (the board can't have caught up yet). Otherwise:
//   rows        up to STANDING_ROWS rows around yours, best first, each a
//               person plus:
//                 passed    true on people you just went past (they had
//                           your old score or more, and less than your new
//                           one)
//                 fromRank  their place before this find (one lower for
//                           people you passed or, on a first find, went
//                           in above)
//                 slots     how many rows from here the row was before the
//                           find, for the climb: yours, the number of
//                           people you passed in the slice (they were
//                           above you); theirs -1; on a first find, -1 for
//                           everyone under you (you went in above them)
//   me          your row
//   fromRank    your place before this find, or null when it's your first
//               find or it can't be told (someone ahead of your old score
//               is off the loaded list)
//   fromPoints  your points before this find
//   isNew       true on your first find (you weren't on the board before)
// Your old place is worked out, not stored: your points before the find,
// then 1 + how many people had more than that (people tied share a place,
// as on the board).
export function standingAfterFind(board, earned, size = STANDING_ROWS) {
  const list = board?.rows ?? []
  const index = list.findIndex((person) => person.isMe)
  const me = index >= 0 ? list[index] : (board?.ownRowBelow ?? null)
  if (!me) return null

  const fromPoints = Math.max(0, me.points - earned)
  const isNew = me.finds <= 1 || fromPoints === 0
  const others = list.filter((person) => !person.isMe)
  // Everyone who was ahead of you is in the list when it's the whole board
  // (shorter than the limit) or its last row had no more than your old score.
  const complete =
    index >= 0 && (list.length < STANDING_LIMIT || (list.at(-1)?.points ?? 0) <= fromPoints)
  const fromRank =
    !isNew && complete ? 1 + others.filter((person) => person.points > fromPoints).length : null

  // Outside the loaded list, you're shown on your own.
  if (index < 0) {
    return { rows: [{ ...me, passed: false, slots: 0, fromRank: me.rank }], me, fromRank: null, fromPoints, isNew }
  }

  // One row above yours when there is one, then fill down (or up, near the
  // bottom of the board).
  let start = Math.max(0, index - 1)
  const end = Math.min(list.length, start + size)
  start = Math.max(0, end - size)
  const slice = list.slice(start, end)
  const meAt = slice.findIndex((person) => person.isMe)
  const isPassed = (person) =>
    !person.isMe && !isNew && person.points >= fromPoints && person.points < me.points
  const passedCount = slice.filter(isPassed).length
  const rows = slice.map((person, at) => {
    const passed = isPassed(person)
    // On a first find you went in above everyone under you; only people
    // with fewer points than you drop a place (equal points share it).
    const pushedDown = isNew && at > meAt
    let slots = 0
    if (person.isMe) slots = isNew ? 0 : passedCount
    else if (passed || pushedDown) slots = -1
    const dropped = passed || (pushedDown && person.points < me.points)
    return { ...person, passed, slots, fromRank: dropped ? person.rank - 1 : person.rank }
  })
  return { rows, me, fromRank, fromPoints, isNew }
}

// The sentence screen readers hear after "Find logged!": "You’re 4th on the
// leaderboard, up from 6th.", "You’re on the leaderboard now, in 12th.", or
// just "You’re 4th on the leaderboard."
export function standingLine({ me, fromRank, isNew }) {
  if (isNew) return `You’re on the leaderboard now, in ${ordinal(me.rank)}.`
  if (fromRank && fromRank > me.rank) return `You’re ${ordinal(me.rank)} on the leaderboard, up from ${ordinal(fromRank)}.`
  return `You’re ${ordinal(me.rank)} on the leaderboard.`
}

// The podium over the leaderboard: the top three, in the order they stand
// (2nd, 1st, 3rd, so 1st is in the middle). A place nobody holds yet is
// null, so the page can show it as open. rows: the board, best first.
// Returns [{ person, place }] with place 1, 2 or 3.
export function podiumSlots(rows) {
  const top = (rows ?? []).slice(0, 3)
  return [2, 1, 3].map((place) => ({ place, person: top[place - 1] ?? null }))
}

// Logging a find: sending the secret code (with an optional rating and
// journal note) to the log_find database function, and turning its answers
// into what the page shows. Each function takes the Supabase client, so
// tests can pass in a fake one.
//
// The page never sees the real code: log_find checks it inside the
// database (supabase/changes/2026-11-15_secret-codes-and-policies.sql) and
// only says whether it matched.

export const NOTE_MAX_LENGTH = 500
// Secret codes are 6 characters from this alphabet: no 0, O, 1, I or L, so
// nothing on the slip can be misread (see generate_secret_code in the SQL).
export const CODE_LENGTH = 6
const CODE_ALPHABET = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]+$/
// Give up waiting for log_find after this long (weak signal at the cache).
export const LOG_TIMEOUT_MS = 15000

// How people type codes off a slip: "qdr mx4" -> "QDRMX4". (log_find also
// trims and upper-cases, so this only keeps what's sent tidy.)
export function normalizeSecretCode(value) {
  return value.replace(/\s+/g, '').toUpperCase()
}

// '' when the code could be right, or the message to show under the field.
// Catching these here saves a trip to the database on a weak signal.
export function checkSecretCode(value) {
  const code = normalizeSecretCode(value)
  if (!code) return 'Enter the code from the slip.'
  if (/[0O1IL]/.test(code)) return 'Codes never use 0, O, 1, I or L. Check the slip again.'
  if (!CODE_ALPHABET.test(code)) return 'Codes are only letters and numbers. Check the slip again.'
  if (code.length !== CODE_LENGTH) {
    return `Slip codes have ${CODE_LENGTH} characters. You’ve typed ${code.length}.`
  }
  return ''
}

// Sends the find. rating is 1-5 or null; note can be ''. signal (from an
// AbortController) lets the page give up after LOG_TIMEOUT_MS. Returns
// { findId, points } (points is null before 2026-12-02_data-fixes.sql has
// been run, when log_find only sent back the id).
//
// log_find answers a wrong code (and too many wrong codes) with a status
// instead of an error, because it has to keep a note of the wrong try
// (an error would undo that). Those are thrown here as LogFindRefused, so
// the page handles every "no" the same way (describeLogFindError).
export async function logFind(supabase, { cacheId, code, rating, note, signal }) {
  let request = supabase.rpc('log_find', {
    p_cache_id: cacheId,
    p_secret_code: normalizeSecretCode(code),
    p_rating: rating || null,
    p_journal_note: note.trim() || null,
  })
  if (signal && request.abortSignal) request = request.abortSignal(signal)
  const { data, error } = await request
  if (error) throw error
  return readLogFindAnswer(data)
}

// A wrong code, or too many of them (see logFind).
//   status     'wrong-code' or 'too-many-tries'
//   triesLeft  wrong codes left this hour, for 'wrong-code'
//   retryAt    a Date, when they can try again, for 'too-many-tries'
export class LogFindRefused extends Error {
  constructor(status, { triesLeft = null, retryAt = null } = {}) {
    super(status === 'too-many-tries' ? 'Too many wrong codes.' : 'That code doesn’t match.')
    this.name = 'LogFindRefused'
    this.status = status
    this.triesLeft = triesLeft
    this.retryAt = retryAt
  }
}

// log_find's answer as { findId, points }, or throws LogFindRefused.
export function readLogFindAnswer(data) {
  // Before the data fixes, log_find returned just the new find's id.
  if (typeof data === 'number' || typeof data === 'string') return { findId: data, points: null }
  if (data?.status === 'wrong-code') {
    throw new LogFindRefused('wrong-code', { triesLeft: Number.isInteger(data.tries_left) ? data.tries_left : null })
  }
  if (data?.status === 'too-many-tries') {
    const retryAt = new Date(data.retry_at)
    throw new LogFindRefused('too-many-tries', { retryAt: Number.isNaN(retryAt.getTime()) ? null : retryAt })
  }
  if (data?.status === 'found') return { findId: data.find_id, points: data.points ?? null }
  throw new Error('log_find gave an answer we don’t understand.')
}

// "4:15 PM", in the viewer's time zone, for "Try again at 4:15 PM."
function timeText(date) {
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

// Adds a rating and journal note to the find that was just logged (asked
// for after the code is accepted). Finders may only change rating,
// journal_note and photo on their own finds (schema.sql), and each person
// has one find per cache, so cache + finder picks out the row.
export async function saveFindNotes(supabase, { cacheId, userId, rating, note }) {
  const { error } = await supabase
    .from('finds')
    .update({ rating: rating || null, journal_note: note.trim() || null })
    .eq('cache_id', cacheId)
    .eq('finder_id', userId)
  if (error) throw error
}

// What someone typed, kept for this browser tab only (sessionStorage: it
// stays on this device and is gone when the tab closes) when their login
// runs out mid-form, so it's still there when they come back from logging
// in. If storage is blocked, it just isn't kept.
const draftKey = (cacheId) => `huskycache:log-find-draft:${cacheId}`
export function saveDraft(cacheId, draft) {
  try {
    window.sessionStorage.setItem(draftKey(cacheId), JSON.stringify(draft))
  } catch {
    // Storage blocked: nothing kept.
  }
}
export function readDraft(cacheId) {
  try {
    const draft = JSON.parse(window.sessionStorage.getItem(draftKey(cacheId)) ?? 'null')
    if (!draft || typeof draft !== 'object') return null
    return {
      code: typeof draft.code === 'string' ? draft.code : '',
      rating: Number.isInteger(draft.rating) && draft.rating >= 1 && draft.rating <= 5 ? draft.rating : 0,
      note: typeof draft.note === 'string' ? draft.note.slice(0, NOTE_MAX_LENGTH) : '',
    }
  } catch {
    return null
  }
}
export function clearDraft(cacheId) {
  try {
    window.sessionStorage.removeItem(draftKey(cacheId))
  } catch {
    // Storage blocked: nothing to clear.
  }
}

// What a log_find error means for the page:
//   wrong-code     the code didn't match (shown under the code field)
//   too-many       10 wrong codes for this cache in the last hour (also
//                  under the code field, with when to try again)
//   already-found  this person has logged it before
//   hider          they hid this cache
//   inactive       the cache was taken down
//   signed-out     their login ran out
//   timeout        no answer within LOG_TIMEOUT_MS (the page gave up)
//   network        no answer at all
//   other          anything else
// log_find raises plain messages, so they're matched by their wording.
export function describeLogFindError(error) {
  const message = String(error?.message ?? '')
  if (error instanceof LogFindRefused && error.status === 'too-many-tries') {
    const when = error.retryAt ? `Try again at ${timeText(error.retryAt)}.` : 'Try again in an hour.'
    return {
      kind: 'too-many',
      message: `That’s 10 wrong codes for this cache in the last hour, so it’s locked for now. ${when}`,
    }
  }
  if (error instanceof LogFindRefused) {
    // A warning once there are 3 tries or fewer left.
    const left = error.triesLeft
    if (left === 0) {
      return {
        kind: 'wrong-code',
        message: 'That code doesn’t match. That was 10 wrong codes in an hour, so this cache is locked for up to an hour.',
      }
    }
    const warning = left !== null && left <= 3 ? ` You have ${left} more ${left === 1 ? 'try' : 'tries'} this hour.` : ''
    return { kind: 'wrong-code', message: `That code doesn’t match. Check the slip inside the cache and try again.${warning}` }
  }
  if (/doesn.t match/i.test(message)) {
    return { kind: 'wrong-code', message: 'That code doesn’t match. Check the slip inside the cache and try again.' }
  }
  if (/already logged/i.test(message)) {
    return { kind: 'already-found', message: 'You’ve already logged this cache!' }
  }
  if (/you hid this cache/i.test(message)) {
    return { kind: 'hider', message: 'You hid this cache, so you can’t log it as a find.' }
  }
  if (/isn.t active/i.test(message)) {
    return { kind: 'inactive', message: 'This cache has been taken down, so it can’t be logged anymore.' }
  }
  if (/logged in/i.test(message) || error?.code === 'PGRST301' || error?.status === 401) {
    return { kind: 'signed-out', message: 'Your login ran out. Log in again to log this find.' }
  }
  if (error?.name === 'AbortError' || /abort/i.test(message)) {
    return { kind: 'timeout', message: 'That’s taking too long. Check your signal and try again.' }
  }
  if (error?.status === 0 || error instanceof TypeError || /failed to fetch|network/i.test(message)) {
    return { kind: 'network', message: 'HuskyCache couldn’t be reached. Check your connection and try again.' }
  }
  return { kind: 'other', message: 'That didn’t save. Try again in a moment.' }
}

// "+4 points": a find earns its cache's difficulty (PROJECT_CONTEXT.md).
export function pointsText(points) {
  return points === 1 ? '+1 point' : `+${points} points`
}

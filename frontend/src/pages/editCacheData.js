import { MAX_HINTS } from '../lib/hideCache.js'

// Data helpers for the Edit cache page. Kept separate from the page so they
// can be tested without React. useEditCache (src/lib) decides when to run
// them.

// placed_at: null while the cache has a slip but no spot yet (Edit cache
// sends those to Place your cache instead).
const EDIT_CACHE_COLUMNS =
  'id,title,description,location_name,difficulty,image,latitude,longitude,is_active,placed_at,created_by'

export async function loadCacheForEdit(supabase, cacheId) {
  const { data: cache, error } = await supabase
    .from('caches')
    .select(EDIT_CACHE_COLUMNS)
    .eq('id', cacheId)
    .maybeSingle()

  if (error) {
    throw error
  }
  if (!cache) {
    return null
  }

  const { data: hints, error: hintsError } = await supabase
    .from('hints')
    .select('hint_order,hint_text')
    .eq('cache_id', cacheId)
    .order('hint_order', { ascending: true })

  if (hintsError) {
    throw hintsError
  }

  // The secret code lives in its own table. RLS only returns the row to the
  // person who hid the cache, so anyone else just gets null here. It is shown
  // read-only on the page and never sent back in an update.
  const { data: secret, error: secretError } = await supabase
    .from('cache_secrets')
    .select('secret_code')
    .eq('cache_id', cacheId)
    .maybeSingle()

  if (secretError) {
    throw secretError
  }

  return {
    cache: { ...cache, secret_code: secret?.secret_code ?? null },
    hints: (hints ?? []).map(({ hint_text: text }) => text),
  }
}

// Turns what's in the form into the row we save. Returns { errors } when
// something needs fixing, otherwise { values }. placed: false for a cache
// that has a slip but no spot yet (Hide a cache step 1): it has no pin to
// check, and its spot is saved empty (Place your cache sets it).
export function prepareCacheEdits(form, { placed = true } = {}) {
  const errors = {}
  const title = form.title.trim()
  const difficulty = Number(form.difficulty)
  const { lat, lng } = form.position ?? {}

  if (!title) {
    errors.title = 'Give your cache a name.'
  }
  if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
    errors.difficulty = 'Pick a difficulty from 1 to 5.'
  }
  if (placed && (!Number.isFinite(lat) || !Number.isFinite(lng))) {
    errors.position = 'Place the pin on the map.'
  }

  if (Object.keys(errors).length > 0) {
    return { errors }
  }

  return {
    values: {
      title,
      // Empty optional fields are saved as null, not "".
      description: form.description.trim() || null,
      location_name: form.locationName.trim() || null,
      difficulty,
      latitude: placed ? lat : null,
      longitude: placed ? lng : null,
    },
    // Blank hints are dropped and the rest renumbered 1, 2, 3 in order.
    hints: form.hints.map((hint) => hint.trim()).filter(Boolean).slice(0, MAX_HINTS),
  }
}

// A summary of what the form would save, for telling whether it has
// changed since it loaded. Extra spaces and blank hint fields don't count,
// so adding an empty hint box and leaving it isn't a change.
export function formSnapshot(form) {
  return JSON.stringify([
    form.title.trim(),
    form.description.trim(),
    form.locationName.trim(),
    Number(form.difficulty),
    form.position?.lat ?? null,
    form.position?.lng ?? null,
    form.hints.map((hint) => hint.trim()).filter(Boolean),
  ])
}

// The photo field (usePhotoField) as one value, for telling whether it has
// changed: null, the saved or uploaded photo's path, or "new" for one chosen
// but not uploaded yet.
export function photoSnapshot(photo) {
  if (!photo) return null
  return photo.kind === 'new' ? 'new' : photo.path
}

// Thrown when a save changed nothing. The database (RLS) doesn't send an
// error when it blocks an update: it just changes nothing, so without this
// the page would say "saved" when nothing was.
export class NothingSavedError extends Error {
  constructor() {
    super('Nothing was saved.')
    this.name = 'NothingSavedError'
  }
}

// Adds the time limit's signal (from an AbortController) to a request, so
// the page can stop waiting. Requests without one are left as they are.
function withSignal(request, signal) {
  return signal && request.abortSignal ? request.abortSignal(signal) : request
}

// Updates one caches row and checks it really changed. .select('id') asks
// for the changed row back (the owner can always read their own caches,
// even taken-down ones, so it comes back whenever the update worked).
async function updateCacheRow(supabase, cacheId, values, signal) {
  const { data, error } = await withSignal(
    supabase.from('caches').update(values).eq('id', cacheId).select('id'),
    signal,
  )
  if (error) {
    throw error
  }
  if (!data || data.length === 0) {
    throw new NothingSavedError()
  }
}

// Saves the form with the update_cache database function
// (supabase/changes/2026-12-03_cache-photos.sql): the cache's details and its
// hints together, all or nothing, so a dropped signal can't leave half of
// it saved. It runs with the hider's own permissions, and says "Nothing was
// saved." when the cache isn't theirs (the rules let nothing through, which
// on its own wouldn't be an error). Saving again is always safe.
//
// The photo is only changed when values.change_image is true: then it's set
// to values.image (an uploaded photo's path from uploadPhoto in
// lib/cachePhoto.js), or removed when that's null.
//
// signal (optional, from an AbortController) lets the page stop waiting
// after SAVE_TIMEOUT_MS (shared with Hide a cache, in lib/hideCache.js).
export async function saveCacheEdits(supabase, cacheId, values, hints, signal) {
  const { error } = await withSignal(
    supabase.rpc('update_cache', {
      p_cache_id: cacheId,
      p_title: values.title,
      p_latitude: values.latitude,
      p_longitude: values.longitude,
      p_difficulty: values.difficulty,
      p_description: values.description,
      p_location_name: values.location_name,
      p_hints: hints,
      p_change_image: Boolean(values.change_image),
      p_image: values.change_image ? (values.image ?? null) : null,
    }),
    signal,
  )
  if (error) {
    if (/nothing was saved/i.test(String(error.message ?? ''))) {
      throw new NothingSavedError()
    }
    throw error
  }
}

// What a failed save means for the page: signed-out, timeout or other
// (each with the message to show).
export function describeSaveError(error) {
  const message = String(error?.message ?? '')
  if (error?.code === 'PGRST301' || error?.status === 401 || /jwt/i.test(message)) {
    return { kind: 'signed-out', message: 'Your login ran out. Log in again, then save your changes.' }
  }
  if (error?.name === 'AbortError' || /abort/i.test(message)) {
    return {
      kind: 'timeout',
      message: 'That’s taking a while. Check your signal and try again. Saving again is safe.',
    }
  }
  if (error instanceof NothingSavedError) {
    return {
      kind: 'not-saved',
      message: 'Your changes didn’t save. Refresh the page to check you’re logged in as the person who hid this cache.',
    }
  }
  return { kind: 'other', message: 'Your changes didn’t save. Check your connection and try again.' }
}

// Caches are never deleted. Taking one down just hides it from the map.
export async function takeDownCache(supabase, cacheId) {
  await updateCacheRow(supabase, cacheId, { is_active: false })
}

// Puts a taken-down cache back on the map. The hider is allowed to change
// is_active on their own caches (the caches update policy), so this is the
// same one-column update as taking it down, the other way round.
export async function bringBackCache(supabase, cacheId) {
  await updateCacheRow(supabase, cacheId, { is_active: true })
}

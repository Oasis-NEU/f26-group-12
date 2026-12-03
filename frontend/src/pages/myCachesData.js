// Data helpers for the My caches page. Kept separate from the page so they
// can be tested without React. useMyCaches (src/lib) decides when to run
// them.

import { findDateText } from '../lib/profile.js'

// Never select secret_code here: this list doesn't need it. archived: the
// hider removed this taken-down cache from their list
// (supabase/changes/2026-12-03_my-caches-remove-from-list.sql). placed_at:
// null while it has a slip but no spot yet
// (supabase/changes/2026-12-03_split-hide-cache.sql).
const MY_CACHE_COLUMNS = 'id,title,location_name,is_active,archived,placed_at,created_at'

// Each cache gets its find totals from the my_cache_stats database function
// (supabase/changes/2026-12-02_data-fixes.sql): how many people found it
// and its average rating, never who. The page can't count them itself,
// because people can only read their own finds (RLS).
//
// The totals are extra: if they don't load, the list still shows, just
// without them (stats: null).
export async function loadMyCaches(supabase, userId) {
  if (!userId) {
    return []
  }

  const [listResult, stats] = await Promise.all([
    supabase
      .from('caches')
      .select(MY_CACHE_COLUMNS)
      .eq('created_by', userId)
      .order('created_at', { ascending: false }),
    loadCacheStats(supabase),
  ])

  if (listResult.error) {
    throw listResult.error
  }

  const caches = (listResult.data ?? []).map((cache) => ({
    ...cache,
    stats: stats ? (stats.get(cache.id) ?? { finds: 0, averageRating: null, ratingCount: 0 }) : null,
  }))

  // Active caches first, taken-down ones after. Within each group the newest
  // stays on top because sort keeps the order from the query.
  return caches.sort((a, b) => Number(b.is_active) - Number(a.is_active))
}

// A Map of cache id -> { finds, averageRating, ratingCount } for the signed-in hider's
// caches, or null if it couldn't be loaded.
async function loadCacheStats(supabase) {
  try {
    const { data, error } = await supabase.rpc('my_cache_stats')
    if (error) return null
    return new Map(
      (data ?? []).map((row) => [
        row.cache_id,
        {
          finds: Number(row.find_count) || 0,
          averageRating: row.rating_count > 0 && row.average_rating != null ? Number(row.average_rating) : null,
          ratingCount: Number(row.rating_count) || 0,
        },
      ]),
    )
  } catch {
    return null
  }
}

// The grey line under a cache's name: its place and the day it was added
// to the map, e.g. "Back Bay Fens · Added Nov 12", or just one of them.
// ("Added", not "Hidden": on a taken-down cache "hidden" would read like
// the day it came down.) now is for tests.
export function describeCachePlace(cache, now = new Date()) {
  const parts = []
  const place = cache.location_name?.trim()
  if (place) parts.push(place)
  const added = findDateText(cache.created_at, now)
  if (added) parts.push(`Added ${added}`)
  return parts.join(' · ')
}

// What each row shows beside the name: how many people found it ({
// count, label }, e.g. { count: 3, label: 'finds' }) and its rating in the
// shape RatingSummary takes ({ average, count }; average is null with no
// ratings yet). null when the totals didn't load, so the page never says
// "0 finds" by mistake.
export function cacheFigures(cache) {
  const stats = cache.stats
  if (!stats) return null
  return {
    finds: { count: stats.finds, label: stats.finds === 1 ? 'find' : 'finds' },
    rating: { average: stats.averageRating, count: stats.ratingCount ?? 0 },
  }
}

// Splits the list into what the page shows: ready to place (a slip but no
// spot yet), on the map, taken down, and taken down and removed from the
// list. Each keeps the order it came in (newest first).
export function groupMyCaches(caches) {
  const placed = caches.filter(isPlaced)
  return {
    ready: caches.filter((cache) => !isPlaced(cache) && !cache.archived),
    active: placed.filter((cache) => cache.is_active),
    down: placed.filter((cache) => !cache.is_active && !cache.archived),
    // Removed from the list: taken-down caches, and ready-to-place ones
    // that won't be placed.
    removed: caches.filter((cache) => !cache.is_active && cache.archived),
  }
}

// A cache has been put on the map at least once (Place your cache). One
// that hasn't is "Ready to place": saved with its slip, but no spot yet.
export function isPlaced(cache) {
  return cache.placed_at != null
}

// Why a list change failed: 'network' when HuskyCache couldn't be reached,
// else 'refused' (the database said no, or saved nothing, e.g. the cache
// was put back on the map in another tab, which keeps it listed).
export function listErrorKind(error) {
  const message = String(error?.message ?? '')
  return error?.name === 'TypeError' || /failed to fetch|network|load failed/i.test(message) ? 'network' : 'refused'
}

// "Remove from list" (archived true) and "Put back in list" (false) for one
// of your taken-down caches. Never deletes anything: the cache, its finds
// and their points all stay. Returns the saved value, or throws when it
// didn't save (no row back means it isn't yours, or it's on the map, where
// the database keeps it listed).
export async function setCacheArchived(supabase, cacheId, archived) {
  const { data, error } = await supabase
    .from('caches')
    .update({ archived })
    .eq('id', cacheId)
    .select('id,archived')
  if (error) throw error
  const row = data?.[0]
  if (!row || row.archived !== archived) throw new Error('Nothing was saved.')
  return row.archived
}

// The secret code for one cache, for printing its slip. Only loaded when the
// hider presses "Print slip", never with the list above. The code lives in
// its own table, cache_secrets, which RLS only lets the cache's creator read,
// so anyone else just gets no row (and this throws).
export async function loadSecretCode(supabase, cacheId) {
  const { data, error } = await supabase
    .from('cache_secrets')
    .select('secret_code')
    .eq('cache_id', cacheId)
    .maybeSingle()

  if (error) {
    throw error
  }
  if (!data?.secret_code) {
    throw new Error('No secret code for this cache.')
  }
  return data.secret_code
}

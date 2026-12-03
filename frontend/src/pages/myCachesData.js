// Data helpers for the My caches page. Kept separate from the page so they
// can be tested without React. useMyCaches (src/lib) decides when to run
// them.

// Never select secret_code here: this list doesn't need it.
const MY_CACHE_COLUMNS = 'id,title,location_name,is_active,created_at'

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
    stats: stats ? (stats.get(cache.id) ?? { finds: 0, averageRating: null }) : null,
  }))

  // Active caches first, taken-down ones after. Within each group the newest
  // stays on top because sort keeps the order from the query.
  return caches.sort((a, b) => Number(b.is_active) - Number(a.is_active))
}

// A Map of cache id -> { finds, averageRating } for the signed-in hider's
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
        },
      ]),
    )
  } catch {
    return null
  }
}

// The grey line under a cache title, e.g. "Back Bay Fens · 3 finds ·
// Rated 4.2 on average", "Back Bay Fens · No finds yet", or just the place
// when the totals didn't load (so it never says "No finds yet" by mistake).
export function describeCacheStats(cache) {
  const parts = []
  const place = cache.location_name?.trim()
  if (place) {
    parts.push(place)
  }

  const stats = cache.stats
  if (stats) {
    if (stats.finds === 0) {
      parts.push('No finds yet')
    } else {
      parts.push(stats.finds === 1 ? '1 find' : `${stats.finds} finds`)
      if (stats.averageRating !== null) {
        parts.push(`Rated ${stats.averageRating.toFixed(1)} on average`)
      }
    }
  }

  return parts.join(' · ')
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

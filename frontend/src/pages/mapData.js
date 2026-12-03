import { nearestFirst } from '../lib/distance.js'

// image: the cache's photo, for its card in the list. Never secret_code.
const CACHE_COLUMNS = 'id,title,latitude,longitude,location_name,difficulty,image'

export async function loadActiveCaches(supabase) {
  const { data, error } = await supabase
    .from('caches')
    .select(CACHE_COLUMNS)
    .eq('is_active', true)
    .order('created_at', { ascending: false })

  if (error) {
    throw error
  }

  return data ?? []
}

export async function loadUserFinds(supabase, userId) {
  if (!userId) {
    return []
  }

  const { data, error } = await supabase
    .from('finds')
    .select('cache_id')
    .eq('finder_id', userId)

  if (error) {
    throw error
  }

  return (data ?? []).map(({ cache_id: cacheId }) => cacheId)
}

export function subscribeToUserFindChanges(supabase, userId, onChange, onStatus) {
  if (!userId) {
    return null
  }

  return supabase
    .channel(`map-live-${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'finds',
        filter: `finder_id=eq.${userId}`,
      },
      onChange,
    )
    .subscribe(onStatus)
}

// filter: 'all', 'to-find', 'my-finds' or 'favorites' (favoriteIds: the
// caches this person favorited).
export function filterCaches(caches, query, filter, foundIds, favoriteIds = []) {
  const search = query.trim().toLowerCase()

  return caches.filter((cache) => {
    const isFound = foundIds.includes(cache.id)
    const matchesFilter =
      filter === 'to-find'
        ? !isFound
        : filter === 'my-finds'
          ? isFound
          : filter === 'favorites'
            ? favoriteIds.includes(cache.id)
            : true
    const searchableText = `${cache.title} ${cache.location_name ?? ''}`.toLowerCase()

    return matchesFilter && (!search || searchableText.includes(search))
  })
}

// The order of the map's list. Near a searched address (near, from ?near=),
// the nearest caches to it come first. Otherwise, once the person has
// pressed "Show my location" (position) and hasn't asked for the default
// order (nearestToYou false), the nearest to them come first. Otherwise the
// newest come first, as loaded. Returns { caches, sortedBy } where sortedBy
// is 'near', 'you' or null. where(cache) gives a cache's { lat, lng }.
export function orderCaches(caches, { near = null, position = null, nearestToYou = true } = {}, where) {
  if (near) return { caches: nearestFirst(caches, near, where), sortedBy: 'near' }
  if (position && nearestToYou) return { caches: nearestFirst(caches, position, where), sortedBy: 'you' }
  return { caches, sortedBy: null }
}

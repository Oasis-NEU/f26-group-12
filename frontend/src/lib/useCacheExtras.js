import { useEffect, useState } from 'react'
import { loadActiveCaches, loadUserFinds } from '../pages/mapData.js'
import { loadHiderName, nearbyCaches } from './cacheExtras.js'
import { loadCacheRatings } from './cacheRatings.js'
import { supabase } from './supabaseClient.js'

// The extras under a cache's description (see cacheExtras.js), loaded after
// the cache itself so they never hold up the page:
//   hiderName  the hider's username, or null
//   nearby     up to 3 other caches nearest to this one, each with
//              distanceText, rating ({ average, count }, or undefined if
//              ratings couldn't load) and found (true if you found it)
//   loaded     true once the nearby caches are in (or failed: then empty)
// Each part fails quietly: these are extras, so the page just leaves out
// what didn't load. userId: who's signed in (null when signed out), for the
// "Found by you" tags.

export function useCacheExtras(cache, userId) {
  const [result, setResult] = useState({ key: null, hiderName: null, nearby: [], loaded: false })
  const cacheId = cache?.id
  const hiderId = cache?.created_by
  const latitude = cache?.latitude
  const longitude = cache?.longitude
  const key = `${cacheId}:${userId ?? ''}`

  useEffect(() => {
    if (!cacheId) return
    // "active" stops an old cache's answer from landing on a new page.
    let active = true
    const here = { id: cacheId, latitude, longitude }

    loadHiderName(supabase, hiderId)
      .catch(() => null)
      .then((hiderName) => {
        if (active) setResult((current) => ({ ...fresh(current, key), hiderName }))
      })

    loadActiveCaches(supabase)
      .then(async (caches) => {
        const nearby = nearbyCaches(caches, here)
        const ids = nearby.map((other) => other.id)
        const [ratings, found] = await Promise.all([
          ids.length ? loadCacheRatings(supabase, ids).catch(() => null) : {},
          loadUserFinds(supabase, userId).catch(() => []),
        ])
        return nearby.map((other) => ({
          ...other,
          rating: ratings ? (ratings[other.id] ?? { average: null, count: 0 }) : undefined,
          found: found.includes(other.id),
        }))
      })
      .catch(() => [])
      .then((nearby) => {
        if (active) setResult((current) => ({ ...fresh(current, key), nearby, loaded: true }))
      })

    return () => {
      active = false
    }
  }, [cacheId, hiderId, latitude, longitude, userId, key])

  const current = result.key === key
  return {
    hiderName: current ? result.hiderName : null,
    nearby: current ? result.nearby : [],
    loaded: current && result.loaded,
  }
}

// The result so far for this cache, or an empty one if what's there is
// still another cache's (the two parts arrive in either order).
function fresh(current, key) {
  return current.key === key ? current : { key, hiderName: null, nearby: [], loaded: false }
}

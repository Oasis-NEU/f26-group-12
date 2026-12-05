import { useEffect, useState } from 'react'
import { loadActiveCaches } from '../pages/mapData.js'
import { loadCacheRatings } from './cacheRatings.js'
import { supabase } from './supabaseClient.js'

// The landing page's "Caches to find" row: the newest caches on the map.
//   caches  up to LANDING_CACHE_LIMIT caches, newest first, each with rating
//           ({ average, count }, or undefined if ratings couldn't load)
//   total   how many caches are on the map
//   loaded  true once they're in; if they fail, loaded stays false and the
//           row just isn't shown (the page never waits on Supabase)
// It loads only what the map loads (never secret codes).

export const LANDING_CACHE_LIMIT = 3

export function useLandingCaches() {
  const [result, setResult] = useState({ caches: [], total: 0, loaded: false })

  useEffect(() => {
    let active = true
    loadActiveCaches(supabase)
      .then(async (all) => {
        const newest = all.slice(0, LANDING_CACHE_LIMIT)
        const ratings = newest.length
          ? await loadCacheRatings(
              supabase,
              newest.map((cache) => cache.id),
            ).catch(() => null)
          : {}
        const caches = newest.map((cache) => ({
          ...cache,
          rating: ratings ? (ratings[cache.id] ?? { average: null, count: 0 }) : undefined,
        }))
        if (active) setResult({ caches, total: all.length, loaded: true })
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  return result
}

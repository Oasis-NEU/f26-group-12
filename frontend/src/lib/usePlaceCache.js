import { useCallback, useEffect, useState } from 'react'
import { loadCacheToPlace, placeCache } from './hideCache.js'
import { supabase } from './supabaseClient.js'

// Everything the Place your cache page (/caches/:cacheId/place) loads, in
// one hook:
//   - who's signed in (signed out, the page opens the login dialog)
//   - the cache to place (see loadCacheToPlace in hideCache.js), or null
// plus place(values, signal), which puts it on the map (placeCache), and
// retry().
//
// A "hook" is a function starting with "use" that a component calls to get
// state that updates over time.

export function usePlaceCache(cacheId) {
  // undefined while checking, then the user's id, or null when signed out.
  const [userId, setUserId] = useState(undefined)
  // Bumped by retry(), so the cache loads again.
  const [attempt, setAttempt] = useState(0)
  // The last finished load, tagged with whose and which try it was.
  const [result, setResult] = useState({ key: null, cache: null, error: false })
  const key = `${userId}:${cacheId}:${attempt}`

  useEffect(() => {
    let active = true
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUserId(session?.user?.id ?? null)
    })
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setUserId(data.session?.user?.id ?? null)
      })
      // If the session check fails, treat them as signed out instead of loading forever.
      .catch(() => {
        if (active) setUserId(null)
      })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!userId) return
    // "active" stops a slow, out-of-date request from overwriting newer data.
    let active = true
    loadCacheToPlace(supabase, cacheId)
      .then((cache) => {
        if (active) setResult({ key, cache, error: false })
      })
      .catch(() => {
        if (active) setResult({ key, cache: null, error: true })
      })
    return () => {
      active = false
    }
  }, [userId, cacheId, key])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  const place = useCallback((values, signal) => placeCache(supabase, { cacheId, ...values }, signal), [cacheId])

  const current = result.key === key
  return {
    userId,
    loading: Boolean(userId) && !current,
    error: current && result.error,
    cache: current ? result.cache : null,
    retry,
    place,
  }
}

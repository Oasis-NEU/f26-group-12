import { useEffect, useState } from 'react'
import { loadCacheDetails, loadUserFind } from '../pages/cacheDetailData.js'
import { STANDING_LIMIT, loadLeaderboard, standingAfterFind } from './leaderboard.js'
import { supabase } from './supabaseClient.js'

// Everything the "Log a find" page loads, in one hook, reusing the queries
// the cache page and the account menu already use (none of them select
// secret_code):
//   - who’s signed in (signed out, the page opens the login dialog)
//   - the cache (its name, difficulty, whether it's still active, its hider)
//   - whether this person has already logged it
// plus loadStanding(earned), where a find just left them on the
// leaderboard (for "Find logged!").
//
// A "hook" is a function starting with "use" that a component calls to get
// state that updates over time.

export function useLogFind(cacheId) {
  // undefined while checking, then the user's id, or null when signed out.
  const [userId, setUserId] = useState(undefined)
  const [retryCount, setRetryCount] = useState(0)
  // Tagged with what it belongs to, so a result for another cache or user
  // (or an earlier try) is never shown.
  const [loaded, setLoaded] = useState({ key: null, cache: null, find: null, error: false })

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
      .catch(() => {
        if (active) setUserId(null)
      })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const key = `${cacheId}:${userId}:${retryCount}`

  // Load the cache and this person's find of it, once we know who they are.
  useEffect(() => {
    if (!userId) return
    let active = true
    Promise.all([loadCacheDetails(supabase, cacheId), loadUserFind(supabase, cacheId, userId)])
      .then(([cache, find]) => {
        if (active) setLoaded({ key, cache, find, error: false })
      })
      .catch(() => {
        if (active) setLoaded({ key, cache: null, find: null, error: true })
      })
    return () => {
      active = false
    }
  }, [cacheId, userId, key])

  const current = loaded.key === key ? loaded : null

  return {
    userId,
    loading: userId === undefined || (Boolean(userId) && !current),
    error: current?.error ?? false,
    cache: current?.cache ?? null,
    existingFind: current?.find ?? null,
    isHider: Boolean(userId && current?.cache?.created_by === userId),
    retry: () => setRetryCount((count) => count + 1),
    // Where the find just left them on the leaderboard (see
    // standingAfterFind in leaderboard.js), from the leaderboard function:
    // totals only, never anyone's finds. null if it couldn't load; the page
    // then leaves the board out.
    loadStanding: (earned) =>
      loadLeaderboard(supabase, STANDING_LIMIT).then(
        (board) => standingAfterFind(board, earned),
        () => null,
      ),
  }
}

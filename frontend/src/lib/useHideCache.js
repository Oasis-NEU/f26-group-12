import { useEffect, useState } from 'react'
import { countUnplacedCaches } from './hideCache.js'
import { supabase } from './supabaseClient.js'

// What the "Hide a cache" page needs to know before showing the form: who
// is signed in (hiding a cache needs an account, so signed-out visitors get
// the login dialog over the page), and how many of their caches have a
// slip but aren't placed yet (for the line pointing to My caches). Saving
// goes through startCache in hideCache.js.
//
// userId is undefined while checking, then the user's id, or null when
// signed out. unplaced is 0 until it's counted (and if it can't be).
export function useHideCache() {
  const [userId, setUserId] = useState(undefined)
  const [unplaced, setUnplaced] = useState({ userId: null, count: 0 })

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

  useEffect(() => {
    if (!userId) return
    let active = true
    countUnplacedCaches(supabase, userId).then((count) => {
      if (active) setUnplaced({ userId, count })
    })
    return () => {
      active = false
    }
  }, [userId])

  return { userId, unplaced: unplaced.userId === userId ? unplaced.count : 0 }
}

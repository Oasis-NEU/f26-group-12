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
// signed out. unplaced is undefined while it's being counted (the page
// waits for it, so the line doesn't push the form down once someone has
// started typing), then the count: 0 if it can't be counted, or if that
// takes more than COUNT_WAIT_MS (the line is a reminder, not a must).
const COUNT_WAIT_MS = 1500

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
    let settled = false
    const settle = (count) => {
      if (!active || settled) return
      settled = true
      setUnplaced({ userId, count })
    }
    const timer = setTimeout(() => settle(0), COUNT_WAIT_MS)
    countUnplacedCaches(supabase, userId).then(settle)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [userId])

  let count = 0
  if (userId) count = unplaced.userId === userId ? unplaced.count : undefined
  return { userId, unplaced: count }
}

import { useEffect, useState } from 'react'
import { loadWaitingCaches } from './hideCache.js'
import { supabase } from './supabaseClient.js'

// What the "Hide a cache" page needs to know before showing the form: who
// is signed in (hiding a cache needs an account, so signed-out visitors get
// the login dialog over the page), and how many of their caches have a
// slip but aren't placed yet (for the line pointing to My caches). Saving
// goes through startCache in hideCache.js.
//
// userId is undefined while checking, then the user's id, or null when
// signed out. waiting is undefined while it loads (the page waits for it,
// so the line doesn't push the form down once someone has started
// typing), then { count, latest } (see loadWaitingCaches): none if they
// can't be loaded, or if that takes more than COUNT_WAIT_MS (the line is a
// reminder, not a must).
const COUNT_WAIT_MS = 1500
const NONE = { count: 0, latest: null }

export function useHideCache() {
  const [userId, setUserId] = useState(undefined)
  const [waiting, setWaiting] = useState({ userId: null, value: NONE })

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
    const settle = (value) => {
      if (!active || settled) return
      settled = true
      setWaiting({ userId, value })
    }
    const timer = setTimeout(() => settle(NONE), COUNT_WAIT_MS)
    loadWaitingCaches(supabase, userId).then(settle)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [userId])

  let value = NONE
  if (userId) value = waiting.userId === userId ? waiting.value : undefined
  return { userId, waiting: value }
}

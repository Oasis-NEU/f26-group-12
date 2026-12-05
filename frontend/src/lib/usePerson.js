import { useEffect, useState } from 'react'
import { loadUserFinds } from '../pages/mapData.js'
import { loadPerson, loadStanding } from './person.js'
import { supabase } from './supabaseClient.js'

// Everything the public profile page (/people/:username) loads:
//   result    undefined while loading, null when nobody has that username,
//             else loadPerson's { person, caches }
//   error     true when it couldn't load (then retry)
//   standing  'loading' until the leaderboard answers, then loadStanding's
//             answer (undefined if the board couldn't load). Loaded on its
//             own, so a slow board never holds up the profile.
//   foundIds  ids of the caches the logged-in person has found (their own
//             finds, as on the map), for "Found by you" on the cards; []
//             signed out
//   isYou     true when it's the logged-in person's own profile
// The profile is public, so it loads the same signed in or out.
export function usePerson(username) {
  const [retryCount, setRetryCount] = useState(0)
  // Each answer is tagged with what it was loaded for, so a different
  // person's (or an earlier try's) is never shown.
  const [loaded, setLoaded] = useState({ key: null, result: undefined, error: false })
  const [standing, setStanding] = useState({ key: null, value: undefined })
  const [viewerId, setViewerId] = useState(null)
  const [found, setFound] = useState({ viewerId: null, ids: [] })
  const key = `${username}:${retryCount}`
  const name = loaded.key === key ? loaded.result?.person?.username : undefined

  useEffect(() => {
    let active = true
    loadPerson(supabase, username)
      .then((result) => {
        if (active) setLoaded({ key, result, error: false })
      })
      .catch(() => {
        if (active) setLoaded({ key, result: undefined, error: true })
      })
    return () => {
      active = false
    }
  }, [username, key])

  // The board, once we know their exact username.
  useEffect(() => {
    if (!name) return
    let active = true
    loadStanding(supabase, name).then((value) => {
      if (active) setStanding({ key: `${key}:${name}`, value })
    })
    return () => {
      active = false
    }
  }, [name, key])

  useEffect(() => {
    let active = true
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setViewerId(session?.user?.id ?? null)
    })
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setViewerId(data.session?.user?.id ?? null)
      })
      .catch(() => {})
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  // Your finds, for "Found by you". If they can't load, the cards just
  // don't say it.
  useEffect(() => {
    if (!viewerId) return
    let active = true
    loadUserFinds(supabase, viewerId)
      .then((ids) => {
        if (active) setFound({ viewerId, ids })
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [viewerId])

  const current = loaded.key === key
  const result = current ? loaded.result : undefined
  return {
    result,
    loading: !current,
    error: current && loaded.error,
    standing: name && standing.key === `${key}:${name}` ? standing.value : 'loading',
    foundIds: viewerId && found.viewerId === viewerId ? found.ids : [],
    isYou: Boolean(viewerId && result?.person?.id === viewerId),
    retry: () => setRetryCount((count) => count + 1),
  }
}

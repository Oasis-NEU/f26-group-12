import { useCallback, useEffect, useState } from 'react'
import { announceProfileIcon, announceUsername } from '../components/accountData.js'
import { loginRedirects } from '../components/login/loginFlow.js'
import { changeEmail, changePassword, sendPasswordReset } from './auth.js'
import { loadProfile, saveUsername } from './profile.js'
import { saveProfileIcon } from './profileIcon.js'
import { supabase } from './supabaseClient.js'

// Everything the Profile page loads, in one hook:
//   - who's signed in, and their email (signed out, the page opens the
//     login dialog)
//   - their profile: username, when they joined, points, finds, caches
//     hidden and leaderboard place (see profile.js)
// plus changeUsername(name) and changeIcon(icon), which save a new username
// or profile icon and show it here (and in the header) straight away, updatePassword(...) and emailPasswordReset() for changing
// your password, updateEmail(newEmail) for changing your email, and
// logOut().
//
// A "hook" is a function starting with "use" that a component calls to get
// state that updates over time.

export function useProfile() {
  // undefined while checking, then { id, email, newEmail }, or null when
  // signed out. newEmail: an email change waiting to be confirmed, or ''.
  const [user, setUser] = useState(undefined)
  // Bumped by retry(), so the profile loads again.
  const [attempt, setAttempt] = useState(0)
  // The last finished load, tagged with whose profile and which try it was.
  // If that isn't the current one yet, we're still loading.
  const [result, setResult] = useState({ key: null, profile: null, error: false })
  const userId = user?.id
  const key = `${userId}:${attempt}`

  // Find out who is signed in, and keep listening in case that changes.
  useEffect(() => {
    let active = true
    function update(session) {
      if (!active) return
      const next = session?.user
        ? { id: session.user.id, email: session.user.email ?? '', newEmail: session.user.new_email ?? '' }
        : null
      // Same person (e.g. the token refreshed): keep the object, so nothing reloads.
      setUser((current) =>
        current && next && current.id === next.id && current.email === next.email && current.newEmail === next.newEmail
          ? current
          : next,
      )
    }
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => update(session))
    supabase.auth
      .getSession()
      .then(({ data }) => update(data.session))
      // If the session check fails, treat them as signed out instead of loading forever.
      .catch(() => update(null))
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  // Load the profile whenever the signed-in person changes (or on retry).
  useEffect(() => {
    if (!userId) return
    // "active" stops a slow, out-of-date request from overwriting newer data.
    let active = true
    loadProfile(supabase, userId)
      .then((profile) => {
        if (active) setResult({ key, profile, error: false })
      })
      .catch(() => {
        if (active) setResult({ key, profile: null, error: true })
      })
    return () => {
      active = false
    }
  }, [userId, key])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])

  // Saves the new username and puts it on the page. Throws an Error whose
  // message is what to show under the field.
  const changeUsername = useCallback(
    async (username) => {
      const saved = await saveUsername(supabase, userId, username)
      // The header's account menu shows it too.
      announceUsername(userId, saved)
      setResult((current) =>
        current.key === key && current.profile ? { ...current, profile: { ...current.profile, username: saved } } : current,
      )
      return saved
    },
    [userId, key],
  )

  // Saves your profile icon (a name from profileIcon.js, or null for
  // initials) and puts it on the page. Throws an Error to show.
  const changeIcon = useCallback(
    async (icon) => {
      const saved = await saveProfileIcon(supabase, userId, icon)
      announceProfileIcon(userId, saved)
      setResult((current) =>
        current.key === key && current.profile ? { ...current, profile: { ...current.profile, icon: saved } } : current,
      )
      return saved
    },
    [userId, key],
  )

  // Changes your password once your current one checks out, and logs out
  // your other devices. Resolves { othersLoggedOut }; throws the Supabase
  // error (describePasswordChangeError says what to show).
  const updatePassword = useCallback(
    ({ currentPassword, newPassword }) => changePassword(supabase, { email: user?.email ?? '', currentPassword, newPassword }),
    [user],
  )

  // Emails you a link to set a new password, for when you've forgotten the
  // current one. The link opens the Log in page's "Set a new password".
  const emailPasswordReset = useCallback(
    () => sendPasswordReset(supabase, { email: user?.email ?? '', redirectTo: loginRedirects(window.location.origin).reset }),
    [user],
  )

  // Asks for an email change; the confirmation links open the Profile page.
  // Once it's asked, the account shows the address waiting to be confirmed.
  const updateEmail = useCallback(
    async (newEmail) => {
      await changeEmail(supabase, { newEmail, redirectTo: `${window.location.origin}/profile` })
      setUser((current) => (current ? { ...current, newEmail: newEmail.trim() } : current))
    },
    [],
  )

  const logOut = useCallback(() => supabase.auth.signOut(), [])

  const current = result.key === key
  return {
    user,
    loading: Boolean(userId) && !current,
    error: current && result.error,
    profile: current ? result.profile : null,
    retry,
    changeUsername,
    changeIcon,
    updatePassword,
    emailPasswordReset,
    updateEmail,
    logOut,
  }
}

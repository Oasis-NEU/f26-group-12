import { Check, ChevronRight } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { getInitials } from '../components/accountData.js'
import Button from '../components/Button.jsx'
import { RISE_IN } from '../components/cacheForm/formStyles.js'
import { FOCUS_RING } from '../components/focusRing.js'
import LoginRequired from '../components/login/LoginRequired.jsx'
import SiteHeader from '../components/SiteHeader.jsx'
import TextField from '../components/TextField.jsx'
import { USERNAME_MAX_LENGTH, checkUsername } from '../lib/auth.js'
import { isPlaceholderUsername, joinedText, rankText, statLabels } from '../lib/profile.js'
import { useProfile } from '../lib/useProfile.js'

// Profile: /profile. Your own account (there's no Figma section for it; it
// follows the cache page's look and My caches' layout).
//
// At the top, who you are: your initials in the header's Subtle circle,
// your username as the page's heading, the email you log in with and when
// you joined, and "Edit username". Then your three numbers, each one a way
// into the page where it lives:
//   points         -> Leaderboard (with your place on it)
//   caches found   -> Journal
//   caches hidden  -> My caches
// so the page doesn't repeat those pages, it points at them. "Log out" is
// last. Signed-out visitors get the login dialog over the page, and the
// profile appears once they've logged in. The data comes from useProfile
// (src/lib).
//
// Editing the username happens in place: the name's block turns into a
// Username field with "Save username" and "Cancel" (Esc cancels too).
// Taken names and other problems show under the field; once saved, the
// new name is the heading and "Username saved." shows under it.
//
// Phones (the base styles): everything stacks; "Log out" is full width.
// Desktop (lg:): a centred 768px column, like My caches.

const CARD = 'rounded-2xl border border-border-subtle bg-bg-surface contrast-more:border-border-input'

// Motion (DESIGN.md): only what someone did moves, on the shared ease-out.
//   ARRIVE  the profile loads a moment after the page, so when it (or the
//           error) arrives it fades in once, all together (200ms),
//           replacing the loading notice, like My caches and the
//           Leaderboard. Opacity only, so reduced motion keeps it.
//   RISE_IN the username form (after "Edit username") and "Username saved."
//           fade in and rise 4px (200ms); with reduced motion they only
//           fade. Closing the form is instant, like the menus.
// Rows take the page colour on hover and the Subtle fill while pressed
// (rather than shrinking, which would pull a full-width row off the
// card's edges); buttons press like every Button.
const ARRIVE = 'transition-opacity duration-200 ease-out starting:opacity-0'

// Quiet button: no outline, Subtle fill on hover (150ms), 48px.
const QUIET_BUTTON = `flex h-12 cursor-pointer items-center justify-center rounded-lg px-4 text-label text-text-primary hover:bg-bg-subtle active:scale-97 aria-disabled:cursor-wait motion-safe:transition-[background-color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`

// Loading and errors: a short message in a white box, like My caches'.
function Notice({ children, role = 'status' }) {
  return (
    <div role={role} className={`${CARD} p-4 text-body text-text-secondary`}>
      {children}
    </div>
  )
}

// Your initials, as in the header's account button, at 64px.
function Avatar({ username }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-16 shrink-0 items-center justify-center rounded-full bg-bg-subtle text-heading text-text-primary"
    >
      {getInitials(username)}
    </span>
  )
}

// The username field, with "Save username" and "Cancel". initial: what the
// field starts with; unchanged: the current username (saving it again just
// closes the form). onSave(name) resolves once it's saved, or throws an
// Error to show under the field.
function UsernameForm({ initial, unchanged, onSave, onCancel }) {
  const [value, setValue] = useState(initial)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const inputRef = useRef(null)
  const fieldId = useId()

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    // Unchanged: nothing to save.
    if (value.trim() === unchanged) {
      onCancel()
      return
    }
    const problem = checkUsername(value)
    if (problem) {
      setError(problem)
      inputRef.current?.focus()
      return
    }
    setSaving(true)
    try {
      await onSave(value)
    } catch (problemSaving) {
      setError(problemSaving.message)
      setSaving(false)
      inputRef.current?.focus()
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !saving) {
          event.preventDefault()
          onCancel()
        }
      }}
      noValidate
      className={`flex w-full flex-col gap-4 lg:max-w-[28rem] ${RISE_IN}`}
    >
      <TextField
        ref={inputRef}
        id={fieldId}
        label="Username"
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
          setError('')
        }}
        maxLength={USERNAME_MAX_LENGTH + 10}
        autoComplete="nickname"
        autoCapitalize="none"
        spellCheck={false}
        help={`Up to ${USERNAME_MAX_LENGTH} characters. Everyone sees it on the leaderboard.`}
        error={error}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="submit" aria-disabled={saving || undefined} className="aria-disabled:cursor-wait max-lg:flex-1">
          {saving ? 'Saving…' : 'Save username'}
        </Button>
        <button type="button" onClick={onCancel} aria-disabled={saving || undefined} className={QUIET_BUTTON}>
          Cancel
        </button>
      </div>
    </form>
  )
}

// One of your numbers, as a row that goes to the page it lives on.
function StatRow({ to, value, label, detail, destination }) {
  return (
    <li>
      <Link
        to={to}
        className={`group flex min-h-16 items-center gap-4 px-4 py-3 hover:bg-bg-page active:bg-bg-subtle motion-safe:transition-colors motion-safe:duration-150 motion-safe:ease-out lg:px-6 ${FOCUS_RING} focus-visible:rounded-2xl`}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-title text-text-primary tabular-nums">{value}</span>
            <span className="text-body text-text-primary">{label}</span>
          </span>
          {detail && <span className="text-small text-text-secondary">{detail}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-label text-text-secondary group-hover:text-text-primary motion-safe:transition-colors motion-safe:duration-150 motion-safe:ease-out">
          {destination}
          <ChevronRight aria-hidden="true" size={18} strokeWidth={2.25} />
        </span>
      </Link>
    </li>
  )
}

function ProfilePage() {
  const me = useProfile()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  // "Username saved.", shown under the name after a save. Put into a live
  // region that's already on the page, so screen readers read it out.
  const [saved, setSaved] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const editButtonRef = useRef(null)
  // Focus goes back to "Edit username" after saving or cancelling, once
  // it's back on the page.
  const returnFocus = useRef(false)

  useEffect(() => {
    if (editing || !returnFocus.current) return
    returnFocus.current = false
    editButtonRef.current?.focus()
  }, [editing])

  function startEditing() {
    setSaved(false)
    setEditing(true)
  }

  function stopEditing() {
    returnFocus.current = true
    setEditing(false)
  }

  async function saveName(name) {
    await me.changeUsername(name)
    setSaved(true)
    stopEditing()
  }

  async function logOut() {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      await me.logOut()
    } finally {
      navigate('/')
    }
  }

  const { profile } = me
  const signedIn = Boolean(me.user)

  let content
  if (me.user === null) {
    // Signed out: the login dialog opens over the page, and the profile
    // appears once they've logged in (useProfile notices).
    content = (
      <LoginRequired heading="Your profile" task="see your profile">
        Your profile shows your points, the caches you’ve found and hidden, and your username. Log in to see it.
      </LoginRequired>
    )
  } else if (!signedIn || me.loading) {
    content = (
      <>
        <h1 className="sr-only">Your profile</h1>
        <Notice>Loading your profile…</Notice>
      </>
    )
  } else if (me.error || !profile) {
    content = (
      <>
        <h1 className="text-title text-text-primary lg:text-display">Your profile</h1>
        <Notice role="alert">
          Your profile couldn’t load. Check your connection and{' '}
          <button
            type="button"
            onClick={me.retry}
            className={`-my-1 cursor-pointer rounded-lg py-1 font-bold text-text-primary underline ${FOCUS_RING}`}
          >
            try again
          </button>
          .
        </Notice>
      </>
    )
  } else {
    const labels = statLabels(profile)
    const joined = joinedText(profile.joinedAt)
    // Made without a username (the database's "user_…" name): say so, and
    // the button offers to choose one.
    const placeholder = isPlaceholderUsername(profile.username, me.user.id)
    content = (
      <div className={`flex flex-col gap-8 lg:gap-10 ${ARRIVE}`}>
        <section aria-label="Your account" className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <Avatar username={profile.username} />
            <div className="flex min-w-0 flex-col">
              <h1 className="wrap-anywhere text-title text-text-primary lg:text-display">{profile.username}</h1>
              {me.user.email && <p className="wrap-anywhere text-small text-text-secondary">{me.user.email}</p>}
              {joined && <p className="text-small text-text-secondary">{joined}</p>}
            </div>
          </div>
          {placeholder && !editing && (
            <p className="text-body text-text-primary">
              This is a stand-in username. Choose your own, so people know you on the leaderboard.
            </p>
          )}
          {editing ? (
            <UsernameForm
              initial={placeholder ? '' : profile.username}
              unchanged={profile.username}
              onSave={saveName}
              onCancel={stopEditing}
            />
          ) : (
            <Button ref={editButtonRef} variant="secondary" onClick={startEditing} className="max-lg:w-full lg:w-fit">
              {placeholder ? 'Choose a username' : 'Edit username'}
            </Button>
          )}
          {/* Always here (empty until a save), so it's read out. Pulled up
              over the column's gap while empty, so it takes no room. */}
          <div role="status" className={saved && !editing ? '' : '-mt-4'}>
            {saved && !editing && (
              <p className={`flex items-center gap-2 text-small text-text-primary ${RISE_IN}`}>
                {/* Ink, not green: green only ever means "found". */}
                <Check aria-hidden="true" size={18} strokeWidth={2.5} className="shrink-0" />
                Username saved.
              </p>
            )}
          </div>
        </section>

        <section aria-labelledby="profile-numbers" className="flex flex-col gap-3">
          <h2 id="profile-numbers" className="text-heading text-text-primary">
            Your activity
          </h2>
          <ul className={`${CARD} divide-y divide-border-subtle overflow-hidden contrast-more:divide-border-input`}>
            <StatRow
              to="/leaderboard"
              value={profile.points}
              label={labels.points}
              detail={rankText(profile)}
              destination="Leaderboard"
            />
            <StatRow to="/journal" value={profile.finds} label={labels.finds} destination="Journal" />
            <StatRow to="/my-caches" value={profile.hidden} label={labels.hidden} destination="My caches" />
          </ul>
          <p className="text-small text-text-secondary">Each find earns its difficulty in points.</p>
        </section>

        <div className="border-t border-border-subtle pt-6 contrast-more:border-border-input">
          <Button
            variant="secondary"
            onClick={logOut}
            aria-disabled={loggingOut || undefined}
            className="aria-disabled:cursor-wait max-lg:w-full"
          >
            {loggingOut ? 'Logging out…' : 'Log out'}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg-page text-text-primary">
      <title>Your profile · HuskyCache</title>
      {/* Hidden until someone presses Tab, so keyboard users can jump past the header. */}
      <a
        href="#main-content"
        className={`sr-only rounded-lg bg-bg-surface px-4 py-2 text-label text-text-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 ${FOCUS_RING}`}
      >
        Skip to content
      </a>
      <SiteHeader />
      {/* The page's own <main> (Layout leaves it out here), with the header outside it.
          tabIndex={-1} lets the skip link move focus here. */}
      <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        <div className="flex w-full flex-col gap-4 p-4 pb-10 lg:mx-auto lg:max-w-3xl lg:px-0 lg:pb-12 lg:pt-10">
          {content}
        </div>
      </main>
    </div>
  )
}

export default ProfilePage

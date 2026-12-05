import { Check, ChevronRight, Pencil } from 'lucide-react'
import ActionIcon from '../components/ActionIcon.jsx'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import Button from '../components/Button.jsx'
import { RISE_IN } from '../components/cacheForm/formStyles.js'
import { FOCUS_RING } from '../components/focusRing.js'
import LoginRequired from '../components/login/LoginRequired.jsx'
import ProfileAvatar from '../components/ProfileAvatar.jsx'
import SiteHeader from '../components/SiteHeader.jsx'
import TextField from '../components/TextField.jsx'
import { PasswordEye } from '../components/login/LoginScreens.jsx'
import {
  PASSWORD_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  checkEmail,
  checkNewPassword,
  checkUsername,
  describeAuthError,
  describePasswordChangeError,
} from '../lib/auth.js'
import { readEmailChangeLink } from '../lib/emailLink.js'
import { findDateText, isPlaceholderUsername, joinedText, rankText, statLabels } from '../lib/profile.js'
import { useProfile } from '../lib/useProfile.js'
import ErrorLine from './profile/ErrorLine.jsx'
import IconDialog from './profile/IconDialog.jsx'

// Profile: /profile. Your own account (there's no Figma section for it; it
// follows the cache page's look and My caches' layout).
//
// At the top, who you are: your profile icon or initials in the header's
// Husky Red Soft circle (press it to pick a profile icon),
// your username as the page's heading, and when you joined. Then your three
// numbers, each one a way into the page where it lives:
//   points         -> Leaderboard (with your place on it)
//   caches found   -> Journal
//   caches hidden  -> My caches
// so the page doesn't repeat those pages, it points at them. Under them,
// your last find (its cache's name links to it). With no finds yet, a card
// offers "Find a cache" (the map). Last, "Account": a card like the
// numbers', one row each for your username ("Edit"), the email you log in
// with ("Change"), your password ("Change") and "Log out", like a phone's
// settings.
// Signed-out visitors get the login dialog over the page, and the
// profile appears once they've logged in. The data comes from useProfile
// (src/lib).
//
// Picking a profile icon: pressing your circle opens the "Profile icon"
// dialog (your initials and eight outdoor icons; see profile/IconDialog),
// and once it's saved the circle (here and in the header) changes and
// "Profile icon saved." shows under "Joined…".
//
// Editing the username happens in place: its row turns into a Username
// field with "Save username" and "Cancel" (Esc cancels too). Taken names
// and other problems show under the field; once saved, the new name is the
// heading and "Username saved." shows in its row. Changing the password
// works the same way: its row turns into a form asking for the current
// password and the new one (see PasswordForm), and "Password changed."
// shows once it's saved. Changing the email too (see EmailForm): the new
// one gets a confirmation link, and until it's opened the row says which
// address it's changing to.
//
// Phones (the base styles): everything stacks; "Find a cache" is full
// width.
// Desktop (lg:): a centred 768px column, like My caches.

const CARD = 'rounded-2xl border border-border-subtle bg-bg-surface contrast-more:border-border-input'
const DIVIDED = 'divide-y divide-border-subtle contrast-more:divide-border-input'
// A row of the Account card, and its label ("Username") over its value.
const ACCOUNT_ROW = 'flex flex-col px-4 py-3 lg:px-6'
const ROW_LABEL = 'text-small text-text-secondary'
// A row that's a whole button or link: the page colour on hover, the
// Subtle fill while pressed, and the focus ring drawn inside the row (the
// card's edge would hide one outside). The first and last rows round
// their corners to the card's, so the fill and the ring follow it.
const ROW_PRESS =
  'hover:bg-bg-page focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus active:bg-bg-subtle motion-safe:transition-colors motion-safe:duration-150 motion-safe:ease-out'
const ROUNDED_ENDS = 'first:*:rounded-t-[calc(var(--radius-2xl)-1px)] last:*:rounded-b-[calc(var(--radius-2xl)-1px)]'

// Motion (DESIGN.md): only what someone did moves, on the shared ease-out.
//   ARRIVE  the profile loads a moment after the page, so when it (or the
//           error) arrives it fades in once, all together (200ms),
//           replacing the loading notice, like My caches and the
//           Leaderboard. Opacity only, so reduced motion keeps it.
//   RISE_IN the username form (after "Edit username") and "Username saved.",
//           the password form, "We sent a link…" (in its place, after the
//           reset email) and "Password changed.", fade in and rise 4px
//           (200ms); with reduced motion they only fade. Closing a form is
//           instant, like the menus.
//   FADE_IN in the password form, error lines fade in (150ms), so the
//           change reads. Opacity only, so reduced motion keeps it.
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

// The username with places to break after "_", "." and "-", so a long
// name like "the_real_husky_hunter" wraps between its words on a narrow
// phone instead of mid-word (it still breaks anywhere if a part won't fit).
function BreakableName({ name }) {
  const parts = name.split(/(?<=[_.-])/)
  return parts.map((part, index) => (
    <span key={index}>
      {part}
      {index < parts.length - 1 && <wbr />}
    </span>
  ))
}

// Your profile icon or initials, as in the header's account button (Husky
// Red on Husky Red Soft), at 64px. A stand-in name with no icon gets a plain
// person icon instead ("US" from "user_…" would read as a word). It's the
// button that opens the "Profile icon" dialog, so it carries a small white
// pencil badge (it says the circle can be changed); the badge darkens on
// hover and the whole circle presses to 97%, like the other buttons.
function AvatarButton({ ref, username, icon, placeholder, onClick }) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-label="Change profile icon"
      className={`group relative shrink-0 cursor-pointer rounded-full active:scale-97 motion-safe:transition-[scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`}
    >
      <ProfileAvatar
        username={username}
        icon={icon}
        placeholder={placeholder}
        iconSize={28}
        className="size-16 bg-accent-soft text-heading text-accent contrast-more:inset-ring-1 contrast-more:inset-ring-accent"
      />
      <span
        aria-hidden="true"
        className="absolute -right-1 -bottom-1 flex size-7 items-center justify-center rounded-full border border-border-input bg-bg-surface text-text-secondary group-hover:border-border-strong group-hover:text-text-primary motion-safe:transition-colors motion-safe:duration-150 motion-safe:ease-out"
      >
        <Pencil size={14} strokeWidth={2.25} />
      </span>
    </button>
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
  // Counts tries, so the same problem twice is still read out (a new line
  // in the live region each time).
  const [tries, setTries] = useState(0)
  const inputRef = useRef(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    setTries((count) => count + 1)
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
        label="Username"
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
          setError('')
        }}
        // A little past the limit, so a pasted long name shows the length
        // message instead of being cut off without a word.
        maxLength={USERNAME_MAX_LENGTH + 10}
        // Locked while it saves, so what's saved is what's shown.
        readOnly={saving}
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
        {/* Ignored while saving: the save can't be stopped once it's sent. */}
        <button
          type="button"
          onClick={() => {
            if (!saving) onCancel()
          }}
          aria-disabled={saving || undefined}
          className={QUIET_BUTTON}
        >
          Cancel
        </button>
      </div>
      {/* Focus is already in the field when Enter submits, so moving it
          there says nothing: this reads out "Saving…" and any problem. */}
      <p role="status" className="sr-only">
        {saving ? 'Saving your username.' : error && <span key={tries}>{error}</span>}
      </p>
    </form>
  )
}

// After "Email me a reset link": the form gives way to what happens next,
// with "Done" to close it (Esc too). Done takes the focus (the button that was focused
// is gone), and the message is its description, so screen readers read it
// out with the button.
function ResetSent({ email, onDone }) {
  const doneRef = useRef(null)
  const messageId = useId()
  useEffect(() => {
    doneRef.current?.focus()
  }, [])
  return (
    <div
      // Esc closes it too, like the form it replaced.
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onDone()
        }
      }}
      className={`flex w-full flex-col items-start gap-4 lg:max-w-[28rem] ${RISE_IN}`}
    >
      <p id={messageId} className="text-body text-text-primary">
        We sent a link to <strong className="wrap-anywhere">{email}</strong>. Open it to set a new password. You’ll log
        in again with it after.
      </p>
      <Button ref={doneRef} variant="secondary" onClick={onDone} aria-describedby={messageId} className="max-lg:w-full">
        Done
      </Button>
    </div>
  )
}

// The password form, after "Change password": your current password, then
// the new one, with "Save password" and "Cancel" (Esc cancels too). Enter in
// the current password moves on to the new one while that's still empty.
// Under the current password, "Forgot it? Email me a reset link" for anyone
// who logs in with emailed codes and doesn't remember it; once it's sent,
// the form gives way to ResetSent.
// onSave({ currentPassword, newPassword }) resolves once it's changed, or
// throws the error to show.
function PasswordForm({ email, onSave, onEmailReset, onCancel }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNext, setShowNext] = useState(false)
  // { current, new, form }: the message for each field, and for the form.
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  // The reset link: null, 'sending', 'sent', or the message if it failed.
  const [reset, setReset] = useState(null)
  // Counts tries, so the same problem twice is still read out.
  const [tries, setTries] = useState(0)
  const currentRef = useRef(null)
  const nextRef = useRef(null)

  useEffect(() => {
    currentRef.current?.focus()
  }, [])

  function showProblems(found) {
    setErrors(found)
    if (found.current) currentRef.current?.focus()
    else if (found.new) nextRef.current?.focus()
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    setTries((count) => count + 1)
    const found = {}
    if (!current) found.current = 'Enter your current password.'
    const problem = checkNewPassword(next)
    if (problem) found.new = problem === 'Choose a password.' ? 'Choose a new password.' : problem
    else if (next === current) found.new = 'That’s your current password. Choose a new one.'
    if (found.current || found.new) {
      showProblems(found)
      return
    }
    setSaving(true)
    try {
      await onSave({ currentPassword: current, newPassword: next })
    } catch (error) {
      const { field, message } = describePasswordChangeError(error)
      showProblems({ [field ?? 'form']: message })
      setSaving(false)
    }
  }

  async function handleEmailReset() {
    if (reset === 'sending') return
    setReset('sending')
    try {
      await onEmailReset()
      setReset('sent')
    } catch (error) {
      setTries((count) => count + 1)
      setReset(describeAuthError(error).message)
    }
  }

  if (reset === 'sent') return <ResetSent email={email} onDone={onCancel} />

  const resetError = reset && reset !== 'sending' ? reset : ''
  const announcement = saving ? 'Saving your new password.' : errors.current || errors.new || errors.form || resetError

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
      className={`flex w-full flex-col gap-6 lg:max-w-[28rem] ${RISE_IN}`}
    >
      {/* The account's email, unseen, so password managers know which login
          to update. */}
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      <div className="flex flex-col gap-2">
        <TextField
          ref={currentRef}
          label="Current password"
          type={showCurrent ? 'text' : 'password'}
          autoComplete="current-password"
          value={current}
          onChange={(event) => {
            setCurrent(event.target.value)
            setErrors(({ current: _cleared, ...rest }) => rest)
          }}
          onKeyDown={(event) => {
            // Enter goes on to the new password while it's still empty.
            if (event.key === 'Enter' && current && !next) {
              event.preventDefault()
              nextRef.current?.focus()
            }
          }}
          readOnly={saving}
          error={errors.current}
          action={
            <PasswordEye
              label="Show current password"
              shown={showCurrent}
              onToggle={() => setShowCurrent((shown) => !shown)}
            />
          }
        />
        {/* Like the login screen's "Forgot password?": ink and underlined,
            with a 40px tall tap area pulled back so the line stays small. */}
        <button
          type="button"
          onClick={handleEmailReset}
          aria-disabled={reset === 'sending' || undefined}
          className={`-my-2 w-fit origin-left cursor-pointer rounded-sm py-2.5 text-small text-text-primary underline underline-offset-4 hover:decoration-2 active:scale-97 aria-disabled:cursor-wait motion-safe:transition-[scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`}
        >
          {reset === 'sending' ? 'Sending…' : 'Forgot it? Email me a reset link'}
        </button>
        {resetError && <ErrorLine>{resetError}</ErrorLine>}
      </div>
      <TextField
        ref={nextRef}
        label="New password"
        type={showNext ? 'text' : 'password'}
        autoComplete="new-password"
        help={`At least ${PASSWORD_MIN_LENGTH} characters.`}
        value={next}
        onChange={(event) => {
          setNext(event.target.value)
          setErrors(({ new: _cleared, ...rest }) => rest)
        }}
        readOnly={saving}
        error={errors.new}
        action={
          <PasswordEye label="Show new password" shown={showNext} onToggle={() => setShowNext((shown) => !shown)} />
        }
      />
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button type="submit" aria-disabled={saving || undefined} className="aria-disabled:cursor-wait max-lg:flex-1">
            {saving ? 'Saving…' : 'Save password'}
          </Button>
          {/* Ignored while saving: the change can't be stopped once it's sent. */}
          <button
            type="button"
            onClick={() => {
              if (!saving) onCancel()
            }}
            aria-disabled={saving || undefined}
            className={QUIET_BUTTON}
          >
            Cancel
          </button>
        </div>
        {errors.form && <ErrorLine>{errors.form}</ErrorLine>}
      </div>
      {/* Reads out "Saving…" and any problem. */}
      <p role="status" className="sr-only">
        {announcement && <span key={tries}>{announcement}</span>}
      </p>
    </form>
  )
}

// After "Save email": the form gives way to what happens next, with
// "Done" (Esc too), like ResetSent. Done takes the focus and the message
// is its description, so screen readers read them together.
function EmailSent({ email, onDone }) {
  const doneRef = useRef(null)
  const messageId = useId()
  useEffect(() => {
    doneRef.current?.focus()
  }, [])
  return (
    <div
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onDone()
        }
      }}
      className={`flex w-full flex-col items-start gap-4 lg:max-w-[28rem] ${RISE_IN}`}
    >
      <p id={messageId} className="text-body text-text-primary">
        We sent a link to <strong className="wrap-anywhere">{email}</strong>. Open it to confirm your new email. If your
        current address gets one too, open that as well. Until then, you log in with your current email.
      </p>
      <Button ref={doneRef} variant="secondary" onClick={onDone} aria-describedby={messageId} className="max-lg:w-full">
        Done
      </Button>
    </div>
  )
}

// The email form, after "Change" in the Email row: the new address, with
// "Save email" and "Cancel" (Esc cancels too). Nothing changes until the
// emailed link is opened (see changeEmail), so once it's sent the form
// gives way to EmailSent. current: the email they log in with now.
// onSave(newEmail) resolves once the link is sent, or throws the error.
function EmailForm({ current, onSave, onCancel }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [sentTo, setSentTo] = useState('')
  const [tries, setTries] = useState(0)
  const inputRef = useRef(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    setTries((count) => count + 1)
    const problem =
      checkEmail(value) ||
      (value.trim().toLowerCase() === current.toLowerCase() ? 'That’s already your email. Enter a new one.' : '')
    if (problem) {
      setError(problem)
      inputRef.current?.focus()
      return
    }
    setSaving(true)
    try {
      await onSave(value)
      setSentTo(value.trim())
    } catch (problemSaving) {
      setError(describeAuthError(problemSaving).message)
      setSaving(false)
      inputRef.current?.focus()
    }
  }

  if (sentTo) return <EmailSent email={sentTo} onDone={onCancel} />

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
        label="New email"
        type="email"
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
          setError('')
        }}
        readOnly={saving}
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="name@example.com"
        help="We’ll email a link to confirm it. You log in with it once it’s confirmed."
        error={error}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="submit" aria-disabled={saving || undefined} className="aria-disabled:cursor-wait max-lg:flex-1">
          {saving ? 'Sending…' : 'Save email'}
        </Button>
        {/* Ignored while saving: it can't be stopped once it's sent. */}
        <button
          type="button"
          onClick={() => {
            if (!saving) onCancel()
          }}
          aria-disabled={saving || undefined}
          className={QUIET_BUTTON}
        >
          Cancel
        </button>
      </div>
      <p role="status" className="sr-only">
        {saving ? 'Sending the link.' : error && <span key={tries}>{error}</span>}
      </p>
    </form>
  )
}

// Your newest find, as one line under your numbers, with the cache's name
// as a link in the sentence (Links Go Places). Its place is in brackets as
// the hider wrote it ("near Snell Library"), so no word is added before
// it. A cache taken down since can't be opened, so it isn't named.
function LastFind({ find }) {
  const date = findDateText(find.foundAt)
  const on = date ? ` on ${date}` : ''
  const { cache } = find
  if (!cache) {
    return <p className="text-body text-text-primary">Your last find{on} was a cache that’s since been taken down.</p>
  }
  return (
    <p className="text-body text-text-primary">
      Your last find was{' '}
      <Link
        to={`/caches/${cache.id}`}
        className={`-my-1 rounded-sm py-1 font-bold text-text-primary underline underline-offset-4 ${FOCUS_RING}`}
      >
        {cache.title}
      </Link>
      {cache.location_name ? ` (${cache.location_name})` : ''}
      {on}.
    </p>
  )
}

// One of your numbers, as a row that goes to the page it lives on. found:
// the caches-found row, whose number is Found Green (green only ever means
// found; no check, so the three numbers stay lined up).
function StatRow({ to, value, label, detail, destination, found = false }) {
  return (
    <li className={ROUNDED_ENDS}>
      <Link to={to} className={`group flex min-h-16 items-center gap-4 px-4 py-3 lg:px-6 ${ROW_PRESS}`}>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className={`text-title tabular-nums ${found ? 'text-found' : 'text-text-primary'}`}>{value}</span>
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
  // The password form, and "Password changed." after a change. Only one
  // form is open at a time (each has the page's red button).
  const [changingPassword, setChangingPassword] = useState(false)
  // After a change: null, or { othersLoggedOut } (whether other devices
  // were logged out too).
  const [passwordChanged, setPasswordChanged] = useState(null)
  // The email form (one form open at a time, like the others).
  const [changingEmail, setChangingEmail] = useState(false)
  // Came back from an email-change link: 'expired', 'failed' or 'half' (see
  // lib/emailLink.js), read once when the page opens.
  const [emailLink, setEmailLink] = useState(() => readEmailChangeLink(window.location.hash, window.location.search))
  // The "Profile icon" dialog, and "Profile icon saved." after a save.
  const [choosingIcon, setChoosingIcon] = useState(false)
  const [iconSaved, setIconSaved] = useState(false)
  const iconButtonRef = useRef(null)
  const returnIconFocus = useRef(false)
  const editButtonRef = useRef(null)
  const passwordButtonRef = useRef(null)
  const emailButtonRef = useRef(null)
  const returnEmailFocus = useRef(false)
  // Focus goes back to "Edit username" (or "Change password") after saving
  // or cancelling, once it's back on the page.
  const returnFocus = useRef(false)
  const returnPasswordFocus = useRef(false)

  useEffect(() => {
    if (editing || !returnFocus.current) return
    returnFocus.current = false
    editButtonRef.current?.focus()
  }, [editing])

  useEffect(() => {
    if (changingPassword || !returnPasswordFocus.current) return
    returnPasswordFocus.current = false
    passwordButtonRef.current?.focus()
  }, [changingPassword])

  // Focus goes back to your circle once the dialog has closed.
  useEffect(() => {
    if (choosingIcon || !returnIconFocus.current) return
    returnIconFocus.current = false
    iconButtonRef.current?.focus({ preventScroll: true })
  }, [choosingIcon])

  // Then take the link's leftovers out of the address, so a reload doesn't
  // say it again (the page stays, and so does "back").
  useEffect(() => {
    if (emailLink) window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [emailLink])

  useEffect(() => {
    if (changingEmail || !returnEmailFocus.current) return
    returnEmailFocus.current = false
    emailButtonRef.current?.focus()
  }, [changingEmail])

  function startChoosingIcon() {
    setIconSaved(false)
    setChoosingIcon(true)
  }

  function stopChoosingIcon() {
    returnIconFocus.current = true
    setChoosingIcon(false)
  }

  async function saveIcon(icon) {
    await me.changeIcon(icon)
    setIconSaved(true)
    stopChoosingIcon()
  }

  function startEditing() {
    setSaved(false)
    setChangingPassword(false)
    setChangingEmail(false)
    setEditing(true)
  }

  function startChangingPassword() {
    setPasswordChanged(null)
    setEditing(false)
    setChangingEmail(false)
    setChangingPassword(true)
  }

  function startChangingEmail() {
    setEmailLink('')
    setEditing(false)
    setChangingPassword(false)
    setChangingEmail(true)
  }

  function stopChangingEmail() {
    returnEmailFocus.current = true
    setChangingEmail(false)
  }

  function stopChangingPassword() {
    returnPasswordFocus.current = true
    setChangingPassword(false)
  }

  async function savePassword(passwords) {
    const { othersLoggedOut } = await me.updatePassword(passwords)
    setPasswordChanged({ othersLoggedOut })
    stopChangingPassword()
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
            <AvatarButton
              ref={iconButtonRef}
              username={profile.username}
              icon={profile.icon}
              placeholder={placeholder}
              onClick={startChoosingIcon}
            />
            <div className="flex min-w-0 flex-col">
              <h1 className="wrap-anywhere text-title text-text-primary lg:text-display">
                <BreakableName name={profile.username} />
              </h1>
              {joined && <p className="text-small text-text-secondary">{joined}</p>}
              {/* Always here (empty until a save), so it's read out. */}
              <div role="status">
                {iconSaved && (
                  <p className={`flex items-center gap-1.5 pt-1 text-small text-text-primary ${RISE_IN}`}>
                    <Check aria-hidden="true" size={16} strokeWidth={2.5} className="shrink-0" />
                    Profile icon saved.
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>

        <IconDialog
          open={choosingIcon}
          username={profile.username}
          placeholder={placeholder}
          current={profile.icon}
          onSave={saveIcon}
          onClose={stopChoosingIcon}
        />

        <section aria-labelledby="profile-numbers" className="flex flex-col gap-3">
          <h2 id="profile-numbers" className="text-heading text-text-primary">
            Your activity
          </h2>
          <ul className={`${CARD} divide-y divide-border-subtle contrast-more:divide-border-input`}>
            <StatRow
              to="/leaderboard"
              value={profile.points}
              label={labels.points}
              detail={rankText(profile)}
              destination="Leaderboard"
            />
            <StatRow to="/journal" value={profile.finds} label={labels.finds} destination="Journal" found />
            <StatRow to="/my-caches" value={profile.hidden} label={labels.hidden} destination="My caches" />
          </ul>
          {profile.lastFind && <LastFind find={profile.lastFind} />}
          <p className="text-small text-text-secondary">Each find earns its difficulty in points.</p>
        </section>

        {profile.finds === 0 && (
          // No finds yet: the way to the first one. The page's red button,
          // unless "Save username" is showing (one red button at a time).
          <section aria-labelledby="first-find" className={`${CARD} flex flex-col items-start gap-4 p-4 lg:p-6`}>
            <div className="flex flex-col gap-1">
              <h2 id="first-find" className="text-body-strong text-text-primary">
                Find your first cache
              </h2>
              <p className="text-small text-text-secondary">
                Pick one on the map, follow its hints, and type the code inside to log it.
              </p>
            </div>
            <Button to="/map" variant={editing || changingPassword || changingEmail ? 'secondary' : 'primary'} className="max-lg:w-full">
              Find a cache
            </Button>
          </section>
        )}

        <section aria-labelledby="profile-account" className="flex flex-col gap-3">
          <h2 id="profile-account" className="text-heading text-text-primary">
            Account
          </h2>
          <ul className={`${CARD} ${DIVIDED}`}>
            <li className={ACCOUNT_ROW}>
              {editing ? (
                <div className="py-1 lg:py-3">
                  <UsernameForm
                    initial={placeholder ? '' : profile.username}
                    unchanged={profile.username}
                    onSave={saveName}
                    onCancel={stopEditing}
                  />
                </div>
              ) : (
                <div className="flex items-center gap-4">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <p className={ROW_LABEL}>Username</p>
                    <p className="wrap-anywhere text-body text-text-primary">{profile.username}</p>
                    {/* Made without one: say so, and the button offers to choose one. */}
                    {placeholder && (
                      <p className="mt-1 text-small text-text-primary">
                        A stand-in. Choose your own, so people know you on the leaderboard.
                      </p>
                    )}
                  </div>
                  <Button ref={editButtonRef} variant="secondary" onClick={startEditing} className="shrink-0">
                    {placeholder ? 'Choose' : 'Edit'}
                    <span className="sr-only"> username</span>
                  </Button>
                </div>
              )}
              {/* Always here (empty until a save), so it's read out. */}
              <div role="status">
                {saved && !editing && (
                  <p className={`flex items-center gap-2 pt-2 text-small text-text-primary ${RISE_IN}`}>
                    {/* Ink, not green: green only ever means "found". */}
                    <Check aria-hidden="true" size={18} strokeWidth={2.5} className="shrink-0" />
                    Username saved.
                  </p>
                )}
              </div>
            </li>

            {me.user.email && (
              <li className={ACCOUNT_ROW}>
                {changingEmail ? (
                  <div className="py-1 lg:py-3">
                    <EmailForm current={me.user.email} onSave={me.updateEmail} onCancel={stopChangingEmail} />
                  </div>
                ) : (
                  <div className="flex items-center gap-4">
                    <div className="flex min-w-0 flex-1 flex-col">
                      <p className={ROW_LABEL}>Email</p>
                      <p className="wrap-anywhere text-body text-text-primary">{me.user.email}</p>
                      {/* Asked to change, not confirmed yet. */}
                      {me.user.newEmail && (
                        <p className="mt-1 text-small text-text-secondary">
                          Changing to <span className="wrap-anywhere font-bold text-text-primary">{me.user.newEmail}</span>{' '}
                          once you open the link we emailed.
                        </p>
                      )}
                    </div>
                    <Button ref={emailButtonRef} variant="secondary" onClick={startChangingEmail} className="shrink-0">
                      Change<span className="sr-only"> email</span>
                    </Button>
                  </div>
                )}
                {/* Back from an email-change link that didn't finish it. */}
                <div role="status">
                  {emailLink && !changingEmail && (
                    <div className="pt-2">
                      {emailLink === 'half' ? (
                        <p className="text-small text-text-primary">
                          One link done. Open the one we sent to your other address to finish changing your email.
                        </p>
                      ) : (
                        <ErrorLine>
                          {emailLink === 'expired'
                            ? 'That email link has expired or was already used. Change your email again for a new one.'
                            : 'That email link didn’t work. Change your email again for a new one.'}
                        </ErrorLine>
                      )}
                    </div>
                  )}
                </div>
              </li>
            )}

            {me.user.email && (
              <li className={ACCOUNT_ROW}>
                {changingPassword ? (
                  <div className="py-1 lg:py-3">
                    <PasswordForm
                      email={me.user.email}
                      onSave={savePassword}
                      onEmailReset={me.emailPasswordReset}
                      onCancel={stopChangingPassword}
                    />
                  </div>
                ) : (
                  <div className="flex items-center gap-4">
                    <div className="flex min-w-0 flex-1 flex-col">
                      <p className={ROW_LABEL}>Password</p>
                      {/* Always the same 8 dots: they don't give away its length. */}
                      <p aria-hidden="true" className="text-body tracking-widest text-text-primary">
                        ••••••••
                      </p>
                    </div>
                    <Button ref={passwordButtonRef} variant="secondary" onClick={startChangingPassword} className="shrink-0">
                      Change<span className="sr-only"> password</span>
                    </Button>
                  </div>
                )}
                {/* Always here (empty until a change), so it's read out. */}
                <div role="status">
                  {passwordChanged && !changingPassword && (
                    <p className={`flex items-start gap-2 pt-2 text-small text-text-primary ${RISE_IN}`}>
                      <Check aria-hidden="true" size={18} strokeWidth={2.5} className="mt-px shrink-0" />
                      {passwordChanged.othersLoggedOut
                        ? 'Password changed. Other devices will ask for the new one.'
                        : 'Password changed. Use it next time you log in.'}
                    </p>
                  )}
                </div>
              </li>
            )}

            {/* The last row is the button itself, like the numbers' rows. */}
            <li className={ROUNDED_ENDS}>
              <button
                type="button"
                onClick={logOut}
                aria-disabled={loggingOut || undefined}
                className={`flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left text-label text-text-primary aria-disabled:cursor-wait lg:px-6 ${ROW_PRESS}`}
              >
                <ActionIcon action="logOut" size={20} />
                {loggingOut ? 'Logging out…' : 'Log out'}
              </button>
            </li>
          </ul>
        </section>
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

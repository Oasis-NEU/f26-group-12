import { Check, Copy, RefreshCw } from 'lucide-react'
import ActionIcon from '../components/ActionIcon.jsx'
import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import Button from '../components/Button.jsx'
import CacheSlip from '../components/CacheSlip.jsx'
import DescriptionField from '../components/cacheForm/DescriptionField.jsx'
import DifficultyPicker from '../components/cacheForm/DifficultyPicker.jsx'
import FormSection from '../components/cacheForm/FormSection.jsx'
import HintsSection from '../components/cacheForm/HintsSection.jsx'
import { DIFFICULTY_FIRST_ID, FADE_IN, RISE_IN, moveToNextField } from '../components/cacheForm/formStyles.js'
import { FOCUS_RING } from '../components/focusRing.js'
import { useLoginDialog } from '../components/login/loginDialogContext.js'
import LoginRequired from '../components/login/LoginRequired.jsx'
import SiteHeader from '../components/SiteHeader.jsx'
import SlipPreview from '../components/cacheForm/SlipPreview.jsx'
import TextField from '../components/TextField.jsx'
import {
  SAVE_TIMEOUT_MS,
  TITLE_MAX_LENGTH,
  checkSlipForm,
  clearDraft,
  clearHidden,
  describeCreateError,
  generateSecretCode,
  readDraft,
  readHidden,
  saveDraft,
  saveHidden,
  startCache,
} from '../lib/hideCache.js'
import { supabase } from '../lib/supabaseClient.js'
import { useHideCache } from '../lib/useHideCache.js'

// Hide a cache: /caches/new. Step 1 of 2 ("Get your slip"), from the
// Figma section "Hide a cache · /caches/new", split in two on 2026-12-03.
//
// At home, the hider names and describes the cache, picks a difficulty,
// adds up to 3 hints, and gets a secret code (the refresh button inside its
// box makes another). "Get your slip" saves it all with start_cache, off
// the map with no spot yet (lib/hideCache.js), and "Your slip is ready"
// shows the code once more, with a copy button and "Print the slip" (the
// shared CacheSlip). Then "I'm at the spot now" goes straight to step 2,
// Place your cache (/caches/:cacheId/place: the pin, the place name and
// a photo); otherwise it waits in My caches under "Ready to place". If
// they have caches waiting, a line at the top of the form says so.
//
// The form is kept for this tab as they type, and so is "Your slip is
// ready" after saving, so a reload or a dropped tab never loses the code or
// makes it look as if nothing saved. Signed-out visitors get the login
// dialog over the page, and the form appears once they've logged in.
// Enter moves to the next field rather than saving, so the keyboard's Go
// can't save half a cache.
//
// Phones (the base styles): one column, with "Get your slip" in a bar at
// the bottom of the screen. Desktop (lg:): the same column, 640px wide,
// with "Get your slip" and "Cancel" under the form.

// Motion (DESIGN.md), only for changes, on the shared ease-out, under 300ms:
//   ARRIVE   the form waits a moment for the count of caches waiting to be
//            placed, so it fades in once when it shows (200ms, opacity
//            only, so reduced motion keeps it). After "Start another
//            cache" the form is new, so it fades in again, which reads as
//            the page clearing.
//   "Your slip is ready": the code card rises 4px (200ms, RISE_IN);
//            the copy check pops in from 75% (150ms).
//   Save errors fade in (150ms, FADE_IN).
const ARRIVE = 'transition-opacity duration-200 ease-out starting:opacity-0'

const FORM_ID = 'hide-cache-form'
const HEADING_ID = 'hide-cache-heading'
const TEXT_LINK = `-my-1 w-fit cursor-pointer rounded-sm py-1 text-label text-text-primary underline underline-offset-4 hover:decoration-2 ${FOCUS_RING}`

// "K7MQ2X" -> "K 7 M Q 2 X", so screen readers read a code letter by
// letter instead of trying to say it as a word.
function spelled(code) {
  return code.split('').join(' ')
}

// A 48px icon button that sits inside or beside a box (the code's refresh
// and copy buttons): a quiet icon that darkens on hover, with a Subtle fill.
const ICON_BUTTON = `flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-secondary hover:bg-bg-subtle hover:text-text-primary active:scale-97 motion-safe:transition-[background-color,color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`

// The secret code, in JetBrains Mono (the face DESIGN.md keeps for codes),
// with a refresh button inside the box that makes a new random one. Each
// press turns the icon half a turn (250ms, the shared ease-out), and the new
// code fades in from a slight blur (150ms), so it reads as the code
// changing. Reduced motion skips both.
function SecretCodeSection({ code, onChangeCode }) {
  const helpId = useId()
  // How many times it's been pressed: turns the icon, and lets only a code
  // that changed here animate (not the first one on the page).
  const [turns, setTurns] = useState(0)

  function newCode() {
    setTurns((count) => count + 1)
    onChangeCode(generateSecretCode())
  }

  return (
    <FormSection title="Secret code">
      <div className="flex flex-col gap-2">
        <div className="relative">
          <output
            aria-live="polite"
            aria-describedby={helpId}
            className="flex h-14 items-center rounded-lg border border-border-input bg-bg-surface pl-4 pr-14 text-code text-text-primary"
          >
            <span
              key={code}
              className={
                turns
                  ? 'motion-safe:transition-[opacity,filter] motion-safe:duration-150 motion-safe:ease-out motion-safe:starting:opacity-0 motion-safe:starting:blur-[2px]'
                  : ''
              }
            >
              <span aria-hidden="true">{code}</span>
              {/* Read letter by letter, also when a new code is announced. */}
              <span className="sr-only">Your cache’s code: {spelled(code)}</span>
            </span>
          </output>
          <button
            type="button"
            onClick={newCode}
            aria-label="Make a new code"
            title="Make a new code"
            className={`absolute right-1 top-1 ${ICON_BUTTON}`}
          >
            <RefreshCw
              aria-hidden="true"
              size={20}
              style={{ rotate: `${turns * 180}deg` }}
              className="motion-safe:transition-[rotate] motion-safe:duration-250 motion-safe:ease-out"
            />
          </button>
        </div>
        <p id={helpId} className="text-small text-text-secondary">
          We made this code for you. Next you’ll print it on a slip (or write it down) to put inside the cache.
          Finders type it in to prove they found it.
        </p>
      </div>
    </FormSection>
  )
}

// "Your slip is ready": step 1 is saved (off the map), so the code once
// more, big, with a copy button (for writing it down), "Print the slip",
// and the way on: "I'm at the spot now" to place it straight away, or
// later from My caches. The code card rises 4px (200ms) as it arrives;
// with reduced motion it only fades.
function SlipReady({ cache, onStartAnother }) {
  // 'idle' | 'copied' | 'failed'. "Copied" shows as a checkmark for 2s.
  const [copy, setCopy] = useState('idle')

  useEffect(() => {
    document.getElementById(HEADING_ID)?.focus()
  }, [])

  useEffect(() => {
    if (copy !== 'copied') return
    const timer = setTimeout(() => setCopy('idle'), 2000)
    return () => clearTimeout(timer)
  }, [copy])

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(cache.secretCode)
      setCopy('copied')
    } catch {
      setCopy('failed')
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[28rem] flex-col items-center gap-5 text-center">
      <h1 id={HEADING_ID} tabIndex={-1} className="text-display text-text-primary outline-none">
        Your slip is ready
      </h1>
      <p className="text-body text-text-secondary">
        “<span className="wrap-break-word text-text-primary">{cache.title}</span>” is saved, but it isn’t on the map yet.
        Print the slip (or write the code down) and put it inside the container. Then place it when you’re at the spot.
      </p>
      <div className={`flex w-full flex-col items-center gap-1.5 rounded-2xl bg-bg-subtle p-5 ${RISE_IN}`}>
        <p className="text-label text-text-secondary">Secret code</p>
        {/* Code Large: bigger than the Code style (Figma's 32px), for reading off the screen. */}
        <div className="flex items-center gap-2 pl-14">
          <p className="text-code-large text-text-primary">
            <span aria-hidden="true">{cache.secretCode}</span>
            <span className="sr-only">{spelled(cache.secretCode)}</span>
          </p>
          {/* Copy, then a checkmark for 2s. The check is ink, not green:
              green only ever means "found". The new icon pops in from 75%
              (150ms); reduced motion just swaps it. */}
          <button
            type="button"
            onClick={copyCode}
            aria-label="Copy code"
            title="Copy code"
            // On the Subtle card, the hover fill is a step darker so it shows.
            className={ICON_BUTTON.replace('hover:bg-bg-subtle', 'hover:bg-border-subtle')}
          >
            <span
              key={copy === 'copied' ? 'check' : 'copy'}
              className="block motion-safe:transition-[opacity,scale] motion-safe:duration-150 motion-safe:ease-out motion-safe:starting:scale-75 motion-safe:starting:opacity-0"
            >
              {copy === 'copied' ? (
                <Check aria-hidden="true" size={20} strokeWidth={2.5} className="text-text-primary" />
              ) : (
                <Copy aria-hidden="true" size={20} />
              )}
            </span>
          </button>
        </div>
        {/* role="alert", so screen readers hear it too. */}
        {copy === 'failed' && (
          <p role="alert" className="text-small text-error">
            Couldn’t copy. Write it down instead.
          </p>
        )}
        <p className="sr-only" aria-live="polite">
          {copy === 'copied' ? 'Code copied.' : ''}
        </p>
      </div>
      <div className="flex w-full flex-col gap-3">
        {/* Prints just the slip (CacheSlip, at the bottom of the page). */}
        <Button fullWidth icon="print" onClick={() => window.print()}>
          Print the slip
        </Button>
        {/* The one-go path, for someone already standing at the spot. */}
        <Button to={`/caches/${cache.cacheId}/place`} variant="secondary" icon="place" fullWidth>
          I’m at the spot now
        </Button>
      </div>
      <div className="flex flex-col gap-1 text-balance text-small text-text-secondary">
        <p>Fold the slip into a small zip bag so it stays dry.</p>
        <p>
          Not there yet? It waits in{' '}
          <Link to="/my-caches" className={`${TEXT_LINK} text-small`}>
            My caches
          </Link>{' '}
          until you place it.
        </p>
      </div>
      {/* The third, lesser action: a quiet button (no outline; fills
          Subtle on hover), under Primary "Print the slip" and Secondary
          "I'm at the spot now". 8px below the tips, so it sits with them. */}
      <button
        type="button"
        onClick={onStartAnother}
        className={`-mt-3 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-5 text-label text-text-primary hover:bg-bg-subtle active:scale-97 motion-safe:transition-[background-color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`}
      >
        <ActionIcon action="add" />
        Start another cache
      </button>
    </div>
  )
}

function emptyForm() {
  return {
    title: '',
    description: '',
    difficulty: null,
    hints: [''],
    secretCode: generateSecretCode(),
  }
}

function AddCachePage() {
  const { userId, waiting } = useHideCache()
  const { openLogin } = useLoginDialog()
  // Starts from the draft kept for this tab, if any (with a new code only
  // if it had none).
  const [form, setForm] = useState(() => {
    const draft = readDraft()
    return draft ? { ...draft, secretCode: draft.secretCode ?? generateSecretCode() } : emptyForm()
  })
  const [problems, setProblems] = useState({})
  // A save problem: { message, mayHaveSaved } or null. mayHaveSaved (a slow
  // save) adds a link to My caches, so they check before trying again.
  const [formError, setFormError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  // After saving: { cacheId, secretCode, title }, kept for this tab.
  const [hidden, setHidden] = useState(readHidden)
  // Set when the login ran out mid-form.
  const [needsLogin, setNeedsLogin] = useState(false)
  // Bumped by "Start another cache", so the form starts fresh (new hint keys).
  const [formVersion, setFormVersion] = useState(0)
  const firstRender = useRef(true)

  // Keep the form for this tab as they go (not before they've touched it).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    if (!hidden) saveDraft(form)
  }, [form, hidden])

  // Phones: leave room for the bottom bar when the browser scrolls a field
  // into view (e.g. the keyboard opening), so it never hides behind it.
  useEffect(() => {
    const root = document.documentElement
    const before = root.style.scrollPaddingBottom
    root.style.scrollPaddingBottom = '6rem'
    return () => {
      root.style.scrollPaddingBottom = before
    }
  }, [])

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    if (problems[field]) setProblems((current) => ({ ...current, [field]: '' }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting) return
    setFormError(null)
    const found = checkSlipForm(form)
    setProblems(found)
    // Move to the first problem, in the order the form shows them.
    const first = ['title', 'difficulty'].find((field) => found[field])
    if (first) {
      const target = { title: 'cache-title', difficulty: DIFFICULTY_FIRST_ID }[first]
      requestAnimationFrame(() => document.getElementById(target)?.focus())
      return
    }

    setSubmitting(true)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), SAVE_TIMEOUT_MS)
    try {
      const saved = await startCache(supabase, form, controller.signal)
      const result = { ...saved, title: form.title.trim() }
      saveHidden(result)
      clearDraft()
      setHidden(result)
      window.scrollTo({ top: 0 })
    } catch (error) {
      const { kind, message } = describeCreateError(error)
      if (kind === 'signed-out') setNeedsLogin(true)
      else setFormError({ message, mayHaveSaved: kind === 'timeout' })
    } finally {
      clearTimeout(timer)
      setSubmitting(false)
    }
  }

  function startAnother() {
    clearHidden()
    clearDraft()
    setForm(emptyForm())
    setFormVersion((count) => count + 1)
    setProblems({})
    setFormError(null)
    setHidden(null)
    window.scrollTo({ top: 0 })
    // The button that was pressed is gone, so start keyboard focus at the
    // top of the new form.
    requestAnimationFrame(() => document.getElementById(HEADING_ID)?.focus())
  }

  // The submit button. While working it stays red and says so; aria-disabled
  // marks it busy and the form ignores more presses.
  function submitButton(className = '') {
    return (
      <Button
        type="submit"
        form={FORM_ID}
        aria-disabled={submitting || undefined}
        className={`aria-disabled:cursor-wait ${className}`}
      >
        {submitting ? 'Saving…' : 'Get your slip'}
      </Button>
    )
  }

  // A save problem, with a link to My caches when it may have saved anyway.
  const errorMessage = formError && (
    <p role="alert" className={`text-small text-error ${FADE_IN}`}>
      {formError.message}{' '}
      {formError.mayHaveSaved && (
        <Link to="/my-caches" className={`${TEXT_LINK} text-small`}>
          Go to My caches
        </Link>
      )}
    </p>
  )

  let content = null
  let title = 'Hide a cache'
  if (userId === undefined || (userId && !hidden && !needsLogin && waiting === undefined)) {
    content = (
      <p role="status" className="text-body text-text-secondary">
        Loading…
      </p>
    )
  } else if (hidden) {
    title = 'Your slip is ready'
    content = <SlipReady cache={hidden} onStartAnother={startAnother} />
  } else if (userId === null) {
    // Signed out: the login dialog opens over this, and the form appears
    // once they've logged in (useHideCache notices by itself).
    title = 'Log in to hide a cache'
    content = (
      <div className="pb-8 lg:pt-4">
        <LoginRequired
          heading="Log in to hide a cache"
          headingId={HEADING_ID}
          task="hide a cache"
          onLoggedIn={() => setNeedsLogin(false)}
        >
          Hiding a cache needs an account, so it’s saved as yours and you can edit it later.
        </LoginRequired>
      </div>
    )
  } else if (needsLogin) {
    title = 'Log in again'
    content = (
      <div className="flex max-w-[28rem] flex-col gap-4">
        <h1 id={HEADING_ID} tabIndex={-1} className="text-title text-text-primary outline-none lg:text-display">
          Log in again to hide your cache
        </h1>
        <p className="text-body text-text-primary">
          Your login ran out. Everything you filled in is kept, so it’ll be here once you’ve logged in.
        </p>
        {/* Opens the login dialog; once they're back in, the form returns
            as they left it. */}
        <Button
          onClick={() =>
            openLogin({ task: 'hide your cache', expired: true, onLoggedIn: () => setNeedsLogin(false) })
          }
          aria-haspopup="dialog"
          fullWidth
          className="lg:w-fit"
        >
          Log in
        </Button>
      </div>
    )
  } else if (userId) {
    content = (
      <>
        {/* Wide screens (xl:): the form, and beside it the slip it makes
            (SlipPreview), which stays in view while the form scrolls.
            Narrower screens show the preview at the end of the form. */}
        <div key={formVersion} className={`flex w-full items-start gap-12 ${ARRIVE}`}>
        <form
          id={FORM_ID}
          noValidate
          onSubmit={handleSubmit}
          onKeyDown={moveToNextField}
          className="flex w-full min-w-0 flex-col gap-7 lg:max-w-[40rem]"
        >
          <div className="flex flex-col gap-3">
            <h1 id={HEADING_ID} tabIndex={-1} className="text-title text-text-primary outline-none lg:text-display">
              Hide a cache
            </h1>
            <p className="text-small text-text-secondary lg:text-body">
              Fill in the details and print the slip here. You’ll place it later, standing at the spot.
            </p>
          </div>
          {/* Caches saved with a slip but not placed yet, in case placing
              one is what they came to do (someone at the spot often taps
              "Hide a cache"). One waiting: "Place it" goes straight there;
              several: to My caches, where they're listed. Secondary, so
              "Get your slip" stays the page's one red button. Loaded before
              the form shows, so it never pushes it down. */}
          {waiting.count > 0 && (
            <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-bg-surface p-4 contrast-more:border-border-input lg:flex-row lg:items-center lg:justify-between lg:gap-6">
              <p className="min-w-0 text-body text-text-primary">
                {waiting.count === 1 && waiting.latest ? (
                  <>
                    “<span className="wrap-break-word">{waiting.latest.title}</span>” has a slip but isn’t on the map
                    yet. At the spot now?
                  </>
                ) : (
                  `You have ${waiting.count} caches with a slip that aren’t on the map yet.`
                )}
              </p>
              {waiting.count === 1 && waiting.latest ? (
                <Button
                  to={`/caches/${waiting.latest.id}/place`}
                  variant="secondary"
                  icon="place"
                  fullWidth
                  className="sm:w-fit sm:shrink-0"
                >
                  Place it<span className="sr-only"> {waiting.latest.title}</span>
                </Button>
              ) : (
                <Button to="/my-caches" variant="secondary" fullWidth className="sm:w-fit sm:shrink-0">
                  See caches to place
                </Button>
              )}
            </div>
          )}
          <FormSection title="What is it?">
            <TextField
              id="cache-title"
              label="Cache name"
              placeholder="e.g. Husky Hideout"
              help="A name for the cache, not a clue to where it is."
              maxLength={TITLE_MAX_LENGTH}
              enterKeyHint="next"
              aria-required="true"
              value={form.title}
              onChange={(event) => update('title', event.target.value)}
              error={problems.title}
            />
            <DescriptionField value={form.description} onChange={(value) => update('description', value)} />
            <DifficultyPicker
              value={form.difficulty}
              onChange={(value) => update('difficulty', value)}
              error={problems.difficulty}
            />
          </FormSection>
          <HintsSection hints={form.hints} onChange={(value) => update('hints', value)} />
          <SecretCodeSection code={form.secretCode} onChangeCode={(value) => update('secretCode', value)} />
          {/* Below xl: the slip preview at the end of the form, with the
              name and code it shows both filled in above it. */}
          <SlipPreview
            title={form.title}
            code={form.secretCode}
            headingId="slip-preview-heading-inline"
            className="flex xl:hidden"
          />
          {/* Desktop: the buttons sit right under the form, with any save
              problem just above them. */}
          <div className="hidden flex-col gap-3 lg:flex">
            {errorMessage}
            <div className="flex items-center gap-3">
              {submitButton()}
              <Button to="/map" variant="secondary">
                Cancel
              </Button>
            </div>
          </div>
        </form>
        {/* As tall as the form, so the preview can stay in view while it
            scrolls. It starts level with the page heading (pt-1 lines "Your
            slip" up with it optically), so nothing above the form (the
            "waiting to be placed" card, a longer intro) can knock it out of
            line. */}
        <div className="hidden w-[22rem] shrink-0 self-stretch pt-1 xl:block">
          <div className="sticky top-8">
            <SlipPreview title={form.title} code={form.secretCode} />
          </div>
        </div>
        </div>
        {/* Phones: "Get your slip" is pinned to the bottom of the screen,
            with any save problem right above it, where it's seen. */}
        <div className="sticky bottom-0 z-20 -mx-4 mt-auto flex flex-col gap-3 border-t border-border-subtle bg-bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] contrast-more:border-border-input lg:hidden">
          {errorMessage}
          {submitButton('w-full')}
        </div>
      </>
    )
  }

  return (
    <>
      <div className="flex min-h-dvh flex-col bg-bg-page text-text-primary print:hidden">
        <title>{`${title} · HuskyCache`}</title>
        {/* Hidden until someone presses Tab, so keyboard users can jump past the header. */}
        <a
          href="#main-content"
          className={`sr-only rounded-lg bg-bg-surface px-4 py-2 text-label text-text-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 ${FOCUS_RING}`}
        >
          Skip to content
        </a>
        <SiteHeader />
        {/* The page's own <main> (Layout leaves it out here), with the header outside it. */}
        <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
          <div
            className={`flex w-full flex-1 flex-col gap-5 overflow-clip px-4 lg:px-[10%] ${
              hidden ? 'pb-8 pt-10 lg:pt-16' : 'pt-4 lg:pb-12 lg:pt-8'
            }`}
          >
            {content}
          </div>
        </main>
      </div>
      {hidden && <CacheSlip cache={hidden} />}
    </>
  )
}

export default AddCachePage

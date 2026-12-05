import ActionIcon from '../components/ActionIcon.jsx'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import Button from '../components/Button.jsx'
import HiddenPin from '../components/cacheForm/HiddenPin.jsx'
import PhotoSection from '../components/cacheForm/PhotoSection.jsx'
import { usePhotoField } from '../components/cacheForm/usePhotoField.js'
import WhereSection from '../components/cacheForm/WhereSection.jsx'
import {
  FADE_IN,
  LOCATION_BUTTON_ID,
  PHOTO_BUTTON_ID,
  RISE_IN,
  moveToNextField,
} from '../components/cacheForm/formStyles.js'
import { FOCUS_RING } from '../components/focusRing.js'
import { useLoginDialog } from '../components/login/loginDialogContext.js'
import LoginRequired from '../components/login/LoginRequired.jsx'
import SiteHeader from '../components/SiteHeader.jsx'
import { describePhotoError, uploadPhoto } from '../lib/cachePhoto.js'
import { SAVE_TIMEOUT_MS, checkPlaceForm, clearHidden, describePlaceError, readHidden } from '../lib/hideCache.js'
import { supabase } from '../lib/supabaseClient.js'
import { usePlaceCache } from '../lib/usePlaceCache.js'

// Place your cache: /caches/:cacheId/place. Step 2 of 2 of hiding a cache
// (step 1 is Hide a cache, /caches/new, which saves the details and the
// secret code off the map). No Figma section of its own: it uses the "Where
// is it?" and photo parts of the Figma Hide a cache form.
//
// Standing at the spot, the hider drops the pin (or uses their current
// location), can name the place and add a photo of the area, and presses
// "Put it on the map". The photo is uploaded first (lib/cachePhoto.js), then
// place_cache gives the cache its spot and puts it on the map, once
// (lib/hideCache.js). Then "Cache hidden!", with the red pin.
//
// They get here from "I'm at the spot now" on "Your slip is ready", or from
// "Place it" in My caches (Ready to place). A cache that's already placed,
// someone else's, or missing gets a short message instead of the form.
//
// Phones (the base styles): one column, with "Put it on the map" in a bar at
// the bottom of the screen. Desktop (lg:): the same column, 640px wide, with
// "Put it on the map" and "Not now" under the form.

// Motion (DESIGN.md), only for changes, on the shared ease-out, under 300ms:
//   ARRIVE   the cache loads a moment after the page, so when the form (or
//            a message instead of it) arrives it fades in once (200ms,
//            opacity only, so reduced motion keeps it), replacing
//            "Loading your cache…".
//   "Cache hidden!": the pin grows in from 90% (250ms, HiddenPin), then
//            the buttons rise 4px (200ms, from 100ms, RISE_IN), like "Find
//            logged!". The rest of the page doesn't move.
//   Save errors fade in (150ms, FADE_IN). The map, the photo and the
//   location button keep their own motion (components/cacheForm/).
const ARRIVE = 'transition-opacity duration-200 ease-out starting:opacity-0'

const FORM_ID = 'place-cache-form'
const HEADING_ID = 'place-cache-heading'

const TEXT_LINK = `-my-1 w-fit cursor-pointer rounded-sm py-1 text-label text-text-primary underline underline-offset-4 hover:decoration-2 ${FOCUS_RING}`

// A short page in place of the form: a heading, a line, and what to do.
function StateMessage({ heading, children, action }) {
  return (
    <div className="flex max-w-[28rem] flex-col gap-4 pb-8 lg:pt-4">
      <h1 id={HEADING_ID} tabIndex={-1} className="text-title text-text-primary outline-none lg:text-display">
        {heading}
      </h1>
      <p className="text-body text-text-primary">{children}</p>
      {action}
    </div>
  )
}

// "Cache hidden!": the hider's version of "Find logged!". The pin grows in
// from 90% (250ms, in HiddenPin), then the buttons rise 4px (200ms, from
// 100ms), done by about 300ms. With reduced motion they only fade.
function CacheHidden({ cache }) {
  useEffect(() => {
    document.getElementById(HEADING_ID)?.focus()
  }, [])

  return (
    <div className="mx-auto flex w-full max-w-[28rem] flex-col items-center gap-5 text-center">
      <HiddenPin />
      <h1 id={HEADING_ID} tabIndex={-1} className="text-display text-text-primary outline-none">
        Cache hidden!
      </h1>
      <p className="text-body text-text-secondary">
        “<span className="wrap-break-word text-text-primary">{cache.title}</span>” is on the map now. Make sure the slip
        is inside before you leave.
      </p>
      <div className={`flex w-full flex-col gap-3 delay-100 ${RISE_IN}`}>
        <Button to={`/caches/${cache.id}`} fullWidth>
          View your cache
        </Button>
        <Button to="/my-caches" variant="secondary" fullWidth>
          Back to My caches
        </Button>
      </div>
      {/* The third, lesser way on: quiet (no outline; fills Subtle on hover). */}
      <Link
        to="/caches/new"
        className={`-mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-lg px-5 text-label text-text-primary hover:bg-bg-subtle active:scale-97 motion-safe:transition-[background-color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`}
      >
        <ActionIcon action="add" />
        Hide another cache
      </Link>
    </div>
  )
}

// The form: where it is, and a photo. Only drawn for the hider's own
// cache that isn't placed yet.
function PlaceCacheForm({ cache, place, onPlaced, onSignedOut }) {
  const [position, setPosition] = useState(null)
  const [locationName, setLocationName] = useState(cache.location_name ?? '')
  const [problem, setProblem] = useState('')
  // A save problem: { message, mayHaveSaved } or null. mayHaveSaved (a slow
  // save) adds a link to My caches, so they check before trying again.
  const [formError, setFormError] = useState(null)
  // null, 'photo' (the photo is being uploaded) or 'placing'.
  const [stage, setStage] = useState(null)
  const submitting = stage !== null
  const photoField = usePhotoField()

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

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting) return
    setFormError(null)
    const found = checkPlaceForm({ position })
    setProblem(found.position ?? '')
    if (found.position) {
      // The location button, which the error describes.
      requestAnimationFrame(() => document.getElementById(LOCATION_BUTTON_ID)?.focus())
      return
    }
    if (photoField.preparing) {
      photoField.setError('The photo is still getting ready. Try again in a moment.')
      requestAnimationFrame(() => document.getElementById(PHOTO_BUTTON_ID)?.focus())
      return
    }

    // The photo first: if it can't be uploaded, nothing changes, and the
    // hider can try again or remove it. Once uploaded, it's kept, so if
    // placing fails, trying again doesn't upload it twice.
    let image = null
    const { photo } = photoField
    if (photo?.kind === 'new') {
      setStage('photo')
      photoField.setError('')
      try {
        image = await uploadPhoto(supabase, photo)
        photoField.markUploaded(image)
      } catch (error) {
        setStage(null)
        if (error?.kind === 'signed-out') {
          onSignedOut()
        } else {
          photoField.setError(describePhotoError(error))
          requestAnimationFrame(() => document.getElementById(PHOTO_BUTTON_ID)?.focus())
        }
        return
      }
    } else if (photo?.kind === 'uploaded') {
      image = photo.path
    }

    setStage('placing')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), SAVE_TIMEOUT_MS)
    try {
      await place({ position, locationName, image }, controller.signal)
      photoField.reset()
      onPlaced()
      window.scrollTo({ top: 0 })
    } catch (error) {
      const { kind, message } = describePlaceError(error)
      if (kind === 'signed-out') onSignedOut()
      else setFormError({ message, mayHaveSaved: kind === 'timeout' })
    } finally {
      clearTimeout(timer)
      setStage(null)
    }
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
        {stage === 'photo' ? 'Uploading the photo…' : stage === 'placing' ? 'Placing…' : 'Put it on the map'}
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

  return (
    <>
      <form
        id={FORM_ID}
        noValidate
        onSubmit={handleSubmit}
        onKeyDown={moveToNextField}
        className="flex w-full flex-col gap-7 lg:max-w-[40rem]"
      >
        <div className="flex flex-col gap-3">
          <h1 id={HEADING_ID} tabIndex={-1} className="text-title text-text-primary outline-none lg:text-display">
            Place your cache
          </h1>
          <p className="text-small text-text-secondary lg:text-body">
            Put “<span className="wrap-break-word text-text-primary">{cache.title}</span>” where you want it found, with
            the slip inside. Then use your current location, and move the pin if you need to.
          </p>
        </div>
        <WhereSection
          position={position}
          onPosition={(value) => {
            setPosition(value)
            setProblem('')
          }}
          locationName={locationName}
          onLocationName={setLocationName}
          error={problem}
          // They're standing at the spot, so their location comes first.
          locateFirst
        />
        <PhotoSection field={photoField} busy={submitting} />
        {/* Desktop: the buttons sit right under the form, with any save
            problem just above them. */}
        <div className="hidden flex-col gap-3 lg:flex">
          {errorMessage}
          <div className="flex items-center gap-3">
            {submitButton()}
            <Button to="/my-caches" variant="secondary">
              Not now
            </Button>
          </div>
        </div>
      </form>
      {/* Phones: "Put it on the map" is pinned to the bottom of the screen,
          with any save problem right above it, where it's seen. */}
      <div className="sticky bottom-0 z-20 -mx-4 mt-auto flex flex-col gap-3 border-t border-border-subtle bg-bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] contrast-more:border-border-input lg:hidden">
        {errorMessage}
        {submitButton('w-full')}
      </div>
    </>
  )
}

function PlaceCachePage() {
  const { cacheId } = useParams()
  const placing = usePlaceCache(cacheId)
  const { cache } = placing
  const { openLogin } = useLoginDialog()
  // Set once it's on the map (only for this visit: after a reload, the
  // cache loads as placed and gets "already on the map").
  const [placed, setPlaced] = useState(false)
  // Set when the login ran out mid-form.
  const [needsLogin, setNeedsLogin] = useState(false)

  let title = 'Place your cache'
  let content
  // Everything but "Loading your cache…" fades in as it arrives (ARRIVE).
  let arrived = true
  if (placing.userId === null) {
    // Signed out: the login dialog opens over this, and the form appears
    // once they've logged in (usePlaceCache notices by itself).
    title = 'Log in to place your cache'
    content = (
      <div className="pb-8 lg:pt-4">
        <LoginRequired
          heading="Log in to place your cache"
          headingId={HEADING_ID}
          task="place your cache"
          onLoggedIn={() => setNeedsLogin(false)}
        >
          Only the person who hid a cache can place it, so log in with the account you started it with.
        </LoginRequired>
      </div>
    )
  } else if (placing.userId === undefined || placing.loading) {
    arrived = false
    content = (
      <p role="status" className="text-body text-text-secondary">
        Loading your cache…
      </p>
    )
  } else if (placing.error) {
    content = (
      <StateMessage heading="Place your cache">
        <span role="alert">
          This cache couldn’t load. Check your connection and{' '}
          <button
            type="button"
            onClick={placing.retry}
            className={`-my-1 cursor-pointer rounded-lg py-1 font-bold underline ${FOCUS_RING}`}
          >
            try again
          </button>
          .
        </span>
      </StateMessage>
    )
  } else if (!cache) {
    // No such cache, or someone else's that isn't on the map (RLS hides those).
    title = 'Cache not found'
    content = (
      <StateMessage
        heading="We couldn’t find that cache"
        action={
          <Button to="/my-caches" fullWidth className="lg:w-fit">
            Go to My caches
          </Button>
        }
      >
        The link may be wrong, or it belongs to someone else.
      </StateMessage>
    )
  } else if (cache.created_by !== placing.userId) {
    // place_cache refuses too; this is just a clear message.
    title = 'Not your cache'
    content = (
      <StateMessage
        heading="This isn’t your cache"
        action={
          <Button to={`/caches/${cache.id}`} fullWidth className="lg:w-fit">
            View the cache
          </Button>
        }
      >
        Only the person who hid a cache can place it.
      </StateMessage>
    )
  } else if (placed) {
    title = 'Cache hidden!'
    content = <CacheHidden cache={cache} />
  } else if (cache.placed_at) {
    // Placed already (on another visit or device). Moving it is Edit cache's job.
    title = 'Already on the map'
    content = (
      <StateMessage
        heading="This cache is already on the map"
        action={
          <Button to={`/caches/${cache.id}`} fullWidth className="lg:w-fit">
            View your cache
          </Button>
        }
      >
        To move it, use{' '}
        <Link to={`/caches/${cache.id}/edit`} className={TEXT_LINK}>
          Edit cache
        </Link>
        .
      </StateMessage>
    )
  } else if (needsLogin) {
    title = 'Log in again'
    content = (
      <StateMessage
        heading="Log in again to place your cache"
        action={
          // Opens the login dialog; once they're back in, the form returns.
          <Button
            onClick={() =>
              openLogin({ task: 'place your cache', expired: true, onLoggedIn: () => setNeedsLogin(false) })
            }
            aria-haspopup="dialog"
            fullWidth
            className="lg:w-fit"
          >
            Log in
          </Button>
        }
      >
        Your login ran out. Log in again, then set the pin once more.
      </StateMessage>
    )
  } else {
    title = `Place ${cache.title}`
    content = (
      <PlaceCacheForm
        key={cache.id}
        cache={cache}
        place={placing.place}
        onPlaced={() => {
          // Hide a cache keeps "Your slip is ready" for the tab; once this
          // cache is placed that screen is out of date, so the next visit
          // there starts a new cache.
          if (readHidden()?.cacheId === cache.id) clearHidden()
          setPlaced(true)
        }}
        onSignedOut={() => setNeedsLogin(true)}
      />
    )
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg-page text-text-primary">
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
            placed ? 'pb-8 pt-16 lg:pt-24' : 'pt-4 lg:pb-12 lg:pt-8'
          }`}
        >
          {arrived ? <div className={`flex flex-1 flex-col gap-5 ${ARRIVE}`}>{content}</div> : content}
        </div>
      </main>
    </div>
  )
}

export default PlaceCachePage

import { ImagePlus } from 'lucide-react'
import { useCallback, useId, useRef, useState } from 'react'
import { cachePhotoUrl } from '../../lib/cachePhoto.js'
import Button from '../Button.jsx'
import { FOCUS_RING } from '../focusRing.js'
import FieldMessage from './FieldMessage.jsx'
import FormSection from './FormSection.jsx'
import { PHOTO_BUTTON_ID, RISE_IN } from './formStyles.js'

// The photo in a Subtle 2:1 frame. Edit cache's saved photo comes over the
// network, so it fades in as it arrives (200ms, the shared ease-out), like
// card photos; one the browser already has (a new photo's copy on this
// device, or a cached one) just shows. If it can't load, the frame says so,
// and "Change photo" and "Remove photo" still work.
function PhotoPreview({ src }) {
  // 'loading' | 'loaded' | 'ready' (already there, no fade) | 'failed'
  const [state, setState] = useState('loading')
  const checkReady = useCallback((image) => {
    if (image?.complete && image.naturalWidth > 0) setState((current) => (current === 'loading' ? 'ready' : current))
  }, [])
  return (
    <div className="flex aspect-[2/1] w-full items-center justify-center overflow-hidden rounded-2xl bg-bg-subtle">
      {state === 'failed' ? (
        <p className="px-6 text-center text-small text-text-secondary">The photo couldn’t load.</p>
      ) : (
        <img
          ref={checkReady}
          src={src}
          alt="Your cache’s photo"
          onLoad={() => setState((current) => (current === 'loading' ? 'loaded' : current))}
          onError={() => setState('failed')}
          className={`size-full object-cover ${state === 'loading' ? 'opacity-0' : 'opacity-100'} ${
            state === 'loaded' ? 'transition-opacity duration-200 ease-out' : ''
          }`}
        />
      )}
    </div>
  )
}

// The cache form's photo (Hide a cache and Edit cache): a dashed "Add a
// photo" box like "Add another hint", then the photo with "Change photo" and
// "Remove photo". field comes from usePhotoField. busy (while the form
// saves) stops the photo changing under it. savedPath (Edit cache): the
// cache's photo as saved, so "Put the old photo back" can restore it.
//
// The chosen file is shrunk on this device straight away (a moment), and
// checked when the form is saved.
function PhotoSection({ field, busy = false, savedPath = null }) {
  const messageId = useId()
  const input = useRef(null)
  const { photo, preparing, error } = field
  // The photo shown: the shrunk copy on this device for a new one, the
  // saved one otherwise.
  const shownUrl = photo?.previewUrl ?? (photo?.kind === 'saved' ? cachePhotoUrl(photo.path) : null)
  // Only a photo picked here rises in (not the one Edit cache starts with).
  const [picked, setPicked] = useState(false)
  // Read out by screen readers once a pick is done ("Photo added.", or
  // what went wrong).
  const [announcement, setAnnouncement] = useState('')
  // Edit cache: the photo the cache has now, which can be put back after
  // changing or removing it (without Cancel, which loses every change).
  const canPutBack = Boolean(savedPath) && photo?.kind !== 'saved'

  function focusPhotoButton() {
    requestAnimationFrame(() => document.getElementById(PHOTO_BUTTON_ID)?.focus())
  }

  function openPicker() {
    if (busy || preparing) return
    input.current?.click()
  }

  async function onFile(event) {
    const file = event.target.files?.[0]
    // Cleared so picking the same file again still counts.
    event.target.value = ''
    if (!file) return
    setPicked(true)
    setAnnouncement('')
    const result = await field.choose(file)
    if (result.ok) {
      setAnnouncement('Photo added.')
      // "Add a photo" has just been replaced by the photo, so focus moves to
      // "Change photo" rather than dropping to the top of the page.
      focusPhotoButton()
    } else if (result.message) {
      setAnnouncement(result.message)
    }
  }

  function remove() {
    if (busy) return
    field.remove()
    setAnnouncement('Photo removed.')
    focusPhotoButton()
  }

  function putBack() {
    if (busy) return
    field.reset({ kind: 'saved', path: savedPath })
    setAnnouncement('The old photo is back.')
    focusPhotoButton()
  }

  const help = photo
    ? photo.kind === 'new'
      ? 'Show the area, not the hiding spot. It’s checked when you save, before anyone sees it.'
      : null
    : 'Show the area around the cache, not the hiding spot. Photos are checked before anyone sees them, and the location saved in them is removed.'

  // Quiet buttons (no outline; Subtle fill on hover), after Secondary
  // "Change photo". 48px on phones, like the rest of the form; 40px on
  // desktop, beside the 40px "Change photo".
  const quietButton = `flex h-12 cursor-pointer items-center rounded-lg px-4 text-label text-text-primary hover:bg-bg-subtle active:scale-97 aria-disabled:cursor-wait lg:h-10 motion-safe:transition-[background-color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`
  // On its own line under the photo or the "Add a photo" box, pulled 16px
  // left so its words line up with the field's edge (its hover fill reaches
  // past it, as quiet buttons' fills do).
  const putBackButton = canPutBack && (
    <button type="button" onClick={putBack} aria-disabled={busy || undefined} className={`-ml-4 w-fit ${quietButton}`}>
      Put the old photo back
    </button>
  )

  return (
    <FormSection title="Photo (optional)">
      <div className="flex flex-col gap-2">
        {/* Picks a file (or, on phones, offers the camera too). Hidden: the
            buttons below open it. */}
        <input
          ref={input}
          type="file"
          accept="image/*"
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          onChange={onFile}
        />
        {photo && shownUrl ? (
          <div className="flex flex-col gap-3">
            {/* Keyed by the photo, so a new one rises in (and loads afresh)
                while the buttons below stay put and keep focus. */}
            <div key={shownUrl} className={picked ? RISE_IN : ''}>
              <PhotoPreview src={shownUrl} />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button
                id={PHOTO_BUTTON_ID}
                variant="secondary"
                onClick={openPicker}
                aria-disabled={busy || preparing || undefined}
                aria-describedby={error || help ? messageId : undefined}
                className="aria-disabled:cursor-wait lg:h-10 lg:px-4"
              >
                {preparing ? 'Getting the photo ready…' : 'Change photo'}
              </Button>
              <button type="button" onClick={remove} aria-disabled={busy || undefined} className={quietButton}>
                Remove photo
              </button>
            </div>
            {putBackButton}
          </div>
        ) : (
          <>
            <button
              id={PHOTO_BUTTON_ID}
              type="button"
              onClick={openPicker}
              aria-disabled={busy || preparing || undefined}
              aria-describedby={error || help ? messageId : undefined}
              className={`flex h-12 w-full cursor-pointer items-center gap-2 rounded-lg border-2 border-dashed border-border-input px-4 text-label text-text-secondary hover:border-text-secondary hover:text-text-primary active:scale-97 aria-disabled:cursor-wait contrast-more:border-text-secondary motion-safe:transition-[border-color,color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`}
            >
              <ImagePlus aria-hidden="true" size={18} strokeWidth={2.25} />
              {preparing ? 'Getting the photo ready…' : 'Add a photo'}
            </button>
            {putBackButton}
          </>
        )}
        <FieldMessage id={messageId} error={error} help={help} />
        <p className="sr-only" aria-live="polite">
          {preparing ? 'Getting the photo ready.' : announcement}
        </p>
      </div>
    </FormSection>
  )
}

export default PhotoSection

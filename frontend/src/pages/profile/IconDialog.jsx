import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import Button from '../../components/Button.jsx'
import { FOCUS_RING } from '../../components/focusRing.js'
import ProfileAvatar from '../../components/ProfileAvatar.jsx'
import { PROFILE_ICONS } from '../../components/profileIcons.js'
import ErrorLine from './ErrorLine.jsx'

// "Profile icon": the dialog that opens from your circle at the top of the
// Profile page. The choices are your initials (no icon) and the eight
// outdoor icons, in a 3 by 3 grid, each a circle with its name under it.
// They're radio buttons (arrow keys move between them, and focus starts on
// the chosen one). The choices are ink on Subtle; the chosen one turns
// Husky Red on Husky Red Soft, like your circle in the header (red here
// means "you", so only one circle is red), with a 2px ink ring and its name
// in bold, so it never rests on colour alone. Then "Save icon" and "Cancel".
//
// It's a native <dialog> opened with showModal(), drawn like the login
// dialog: a sheet from the bottom on phones, a centred card on desktop. The
// browser keeps focus inside it and closes it on Escape; a click on the
// dimmed backdrop closes it too. While it saves, nothing closes it (the save
// can't be stopped once it's sent).
//
// open: whether it's showing. current: the saved icon (null for initials).
// onSave(icon) resolves once it's saved (the page then closes it), or throws
// an Error to show. onClose: Cancel, Escape, the X or the backdrop.

// Motion, as the login dialog's (DESIGN.md): the phone sheet slides up
// (250ms), the desktop card fades in and grows from 97% (200ms), the
// backdrop fades in alongside; reduced motion only fades. Closing is
// instant.
const OPEN_MOTION = [
  'transition-[translate,opacity,scale] duration-250 ease-out starting:open:translate-y-full',
  'backdrop:transition-opacity backdrop:duration-250 backdrop:ease-out starting:open:backdrop:opacity-0',
  'lg:duration-200 lg:starting:open:translate-y-0 lg:starting:open:scale-97 lg:starting:open:opacity-0 lg:backdrop:duration-200',
  'motion-reduce:starting:open:translate-y-0 motion-reduce:starting:open:opacity-0 lg:motion-reduce:starting:open:scale-100',
].join(' ')

const QUIET_BUTTON = `flex h-12 cursor-pointer items-center justify-center rounded-lg px-4 text-label text-text-primary hover:bg-bg-subtle active:scale-97 aria-disabled:cursor-wait motion-safe:transition-[background-color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`

const INITIALS = 'initials'

function IconDialog({ open, username, placeholder, current, onSave, onClose }) {
  const dialogRef = useRef(null)
  const pressedBackdrop = useRef(false)
  // Saving, kept in a ref too so the dialog's own events can read it.
  const savingRef = useRef(false)
  const headingId = useId()

  // Open the <dialog> when asked; the page behind stops scrolling meanwhile.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!open || !dialog) return
    if (!dialog.open) dialog.showModal()
    // Focus the chosen circle now that the dialog is showing (the choices'
    // own effect runs first, while it's still closed, so it can't), so
    // arrow keys pick from there.
    dialog.querySelector('input:checked')?.focus({ preventScroll: true })
    const root = document.documentElement
    const before = root.style.overflow
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = before
      if (dialog.open) dialog.close()
    }
  }, [open])

  function requestClose() {
    if (!savingRef.current) onClose()
  }

  // A click on the dimmed backdrop closes it (the backdrop counts as the
  // <dialog> itself), only if the press started there too.
  function handlePointerDown(event) {
    pressedBackdrop.current = event.target === event.currentTarget
  }
  function handleClick(event) {
    if (event.target === event.currentTarget && pressedBackdrop.current) requestClose()
    pressedBackdrop.current = false
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      // Escape: the browser's "cancel". Handled here, so it closes through
      // the page (and not while saving).
      onCancel={(event) => {
        event.preventDefault()
        requestClose()
      }}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.stopPropagation()
      }}
      className={`fixed inset-x-0 bottom-0 top-auto m-0 h-auto max-h-[calc(100dvh-3rem)] w-full max-w-none overflow-hidden rounded-t-2xl border-0 bg-bg-surface p-0 text-text-primary shadow-overlay backdrop:bg-bg-inverse/40 open:flex open:flex-col lg:inset-x-0 lg:top-0 lg:bottom-auto lg:mx-auto lg:mb-0 lg:mt-24 lg:max-h-[calc(100dvh-8rem)] lg:max-w-[28rem] lg:rounded-2xl lg:border lg:border-border-subtle lg:contrast-more:border-border-input ${OPEN_MOTION}`}
    >
      {open && (
        <IconChoices
          headingId={headingId}
          username={username}
          placeholder={placeholder}
          current={current}
          onSave={onSave}
          onClose={requestClose}
          savingRef={savingRef}
        />
      )}
    </dialog>
  )
}

// What's inside while it's open. Mounted on each opening, so it always
// starts from the saved icon.
function IconChoices({ headingId, username, placeholder, current, onSave, onClose, savingRef }) {
  const [choice, setChoice] = useState(current ?? INITIALS)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const name = useId()
  const lineId = useId()
  const errorId = useId()

  function setBusy(value) {
    savingRef.current = value
    setSaving(value)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    // Unchanged: nothing to save.
    if (choice === (current ?? INITIALS)) {
      onClose()
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSave(choice === INITIALS ? null : choice)
      savingRef.current = false
    } catch (problemSaving) {
      setError(problemSaving.message)
      setBusy(false)
    }
  }

  const options = [{ id: INITIALS, name: placeholder ? 'Plain' : 'Initials' }, ...PROFILE_ICONS]
  return (
    <>
      {/* The top row: the close button, like the login dialog's. */}
      <div className="flex shrink-0 justify-end px-4 pt-3 lg:px-8 lg:pt-5">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          aria-disabled={saving || undefined}
          className={`-mr-2 flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-secondary hover:bg-bg-subtle hover:text-text-primary active:scale-97 aria-disabled:cursor-wait motion-safe:transition-[background-color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`}
        >
          <X aria-hidden="true" size={20} />
        </button>
      </div>
      {/* Scrolls inside the sheet when it's taller than the screen (large
          text). overscroll-contain keeps it from scrolling the page. */}
      <div className="min-h-0 shrink overflow-y-auto overscroll-contain px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] lg:px-8 lg:pb-8">
        <form onSubmit={handleSubmit} className="mx-auto flex w-full max-w-[28rem] flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h2 id={headingId} className="text-title text-text-primary">
              Profile icon
            </h2>
            <p id={lineId} className="text-small text-text-secondary lg:text-body">
              Pick what shows in your circle. Everyone sees it next to your name on the leaderboard.
            </p>
          </div>
          <div
            role="radiogroup"
            aria-labelledby={headingId}
            aria-describedby={error ? `${lineId} ${errorId}` : lineId}
            className="grid grid-cols-3 gap-x-2 gap-y-1"
          >
            {options.map((option) => (
              <label
                key={option.id}
                className={`group flex flex-col items-center gap-1.5 rounded-lg py-2 ${saving ? 'cursor-wait' : 'cursor-pointer'}`}
              >
                <input
                  type="radio"
                  name={name}
                  value={option.id}
                  checked={choice === option.id}
                  onChange={() => {
                    // Locked while it saves, so what's saved is what's shown.
                    if (saving) return
                    setChoice(option.id)
                    setError('')
                  }}
                  className="peer sr-only"
                />
                <ProfileAvatar
                  username={username}
                  icon={option.id === INITIALS ? null : option.id}
                  placeholder={placeholder}
                  iconSize={24}
                  className="size-14 bg-bg-subtle text-label text-text-primary ring-offset-2 ring-offset-bg-surface group-active:scale-97 peer-checked:bg-accent-soft peer-checked:text-accent peer-checked:ring-2 peer-checked:ring-text-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-focus contrast-more:inset-ring-1 contrast-more:inset-ring-border-input motion-safe:transition-[background-color,color,scale] motion-safe:duration-150 motion-safe:ease-out"
                />
                <span className="text-small text-text-secondary group-hover:text-text-primary peer-checked:font-bold peer-checked:text-text-primary motion-safe:transition-colors motion-safe:duration-150 motion-safe:ease-out">
                  {option.name}
                </span>
              </label>
            ))}
          </div>
          {error && (
            <div id={errorId}>
              <ErrorLine>{error}</ErrorLine>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Button type="submit" aria-disabled={saving || undefined} className="flex-1 aria-disabled:cursor-wait lg:flex-none">
              {saving ? 'Saving…' : 'Save icon'}
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-disabled={saving || undefined}
              className={QUIET_BUTTON}
            >
              Cancel
            </button>
          </div>
          <p role="status" className="sr-only">
            {saving ? 'Saving your icon.' : error}
          </p>
        </form>
      </div>
    </>
  )
}

export default IconDialog

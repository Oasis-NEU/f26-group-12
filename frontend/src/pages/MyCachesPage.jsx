import { Check, ChevronDown } from 'lucide-react'
import ActionIcon from '../components/ActionIcon.jsx'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import Button from '../components/Button.jsx'
import CacheSlip from '../components/CacheSlip.jsx'
import FieldMessage from '../components/cacheForm/FieldMessage.jsx'
import { FADE_IN, RISE_IN } from '../components/cacheForm/formStyles.js'
import { FOCUS_RING } from '../components/focusRing.js'
import LoginRequired from '../components/login/LoginRequired.jsx'
import RatingSummary from '../components/RatingSummary.jsx'
import SiteHeader from '../components/SiteHeader.jsx'
import { useMyCaches } from '../lib/useMyCaches.js'
import { cacheFigures, describeCachePlace, groupMyCaches, isPlaced, listErrorKind } from './myCachesData.js'

// My caches: /my-caches. Started from the Figma section "My caches ·
// /my-caches", redesigned 2026-12-03 (see DESIGN.md).
//
// The caches you've hidden, grouped by where they stand instead of a pill
// on every row:
//   Ready to place  saved with a slip on Hide a cache, but no spot yet (so
//                not on the map). Each with "Place it" (Place your cache,
//                /caches/:cacheId/place), "Edit" (to fix the name,
//                description, difficulty or hints before placing it),
//                "Print slip" and a quiet "Remove
//                from list" (for one that won't be placed; it goes to the
//                removed ones, like a taken-down cache). Only shown when
//                there are some.
//   On the map   each with "Edit" and "Print slip" (the same slip as "Cache
//                hidden!": CacheSlip). The secret code is loaded only when
//                "Print slip" is pressed, from cache_secrets (only the
//                hider can read it); the list itself never selects it.
//   Taken down   each with "Edit" (where it's put back on the map) and
//                "Remove from list", which clears it off this page. Nothing
//                is deleted: the cache, its finds and their points all
//                stay (caches.archived, see myCachesData.js). In its place
//                a line says it's removed, with "Undo".
//   Removed      behind a quiet "Removed caches (2)" toggle (its chevron
//                and aria-expanded say open or closed), each with "Edit"
//                and "Put back in list".
// Each group is one white card with its caches as rows split by lines (a
// list to work through, so no photos). Every row shows the cache's place
// and the day it was added, then how many people found it and its rating
// in stars (my_cache_stats, see myCachesData.js).
//
// After "Save changes" on Edit cache, people land back here with a line
// saying it saved; after taking a cache down or putting it back there and
// pressing "Back to My caches", a line saying that. Signed-out visitors get
// the login dialog over the page, and the list appears once they've logged
// in. The data comes from useMyCaches (src/lib).
//
// Phones (the base styles): each row stacks: name, place, the figures in
// one line, then its buttons in a line, each hugging its icon and words.
// Desktop (lg:): a centred 768px column, and each row lays out across:
// name and place, the finds and rating in one column, then the buttons at
// the end.

const CARD = 'rounded-2xl border border-border-subtle bg-bg-surface contrast-more:border-border-input'
const DIVIDED = 'divide-y divide-border-subtle contrast-more:divide-border-input'
// One row of a group's card.
const ROW = 'flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:gap-6 lg:px-5'

// A quiet button: no outline, Subtle fill on hover (The Links Go Places
// rule: an action is a button, and the quiet ones step back from Edit).
const QUIET_BUTTON = `inline-flex h-12 cursor-pointer items-center justify-center rounded-lg px-4 text-label text-text-primary hover:bg-bg-subtle active:scale-97 aria-disabled:cursor-wait motion-safe:transition-[background-color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`
// The quiet button at the end of a row (Remove from list, Put back in
// list): an icon so it reads as a button, Text Secondary so it steps back
// from the outlined ones (ink on hover). ml-auto sends it to the right
// when it wraps onto its own line on a phone.
// (QUIET_BUTTON's px-4 swapped for px-3: two px- classes would fight in the
// CSS, and px-4 would win.)
const ROW_QUIET = `${QUIET_BUTTON.replace(' px-4 ', ' ')} ml-auto gap-2 px-3 text-text-secondary hover:text-text-primary`

// Motion (DESIGN.md): only for changes, on the shared ease-out, under
// 300ms. starting: is the style each one animates from (CSS
// @starting-style), which runs when the element is put on the page.
//   ARRIVE   the list loads a moment after the page, so when it (or the
//            empty card, or the error) arrives it fades in once, all
//            together (200ms), replacing the loading notice. No rise and
//            no row-by-row stagger: it's a list to work through. Opacity
//            only, so reduced motion keeps it.
//   RISE_IN  "Saved your changes…" (and "Took … down.") is the result of a
//            press on Edit cache, so it fades in and rises 4px (200ms); the
//            removed caches do the same when they're shown. With reduced
//            motion they only fade.
//   FADE_IN  a row swapping for its "Removed …" line, and back on Undo, and
//            the "back in your list" line: a quick 150ms fade, so the swap
//            reads as a change and not a flash.
// The chevron on "Removed caches" turns 180° (150ms). Error lines fade
// in by themselves (FieldMessage), and buttons press like every Button.
const ARRIVE = 'transition-opacity duration-200 ease-out starting:opacity-0'

// The line at the top after coming back from Edit cache, by what was done
// there (passed along with the page change as { kind, title }).
const NOTICE_WORDS = {
  saved: (title) => `Saved your changes to “${title}”.`,
  down: (title) => `Took “${title}” down.`,
  up: (title) => `Put “${title}” back on the map.`,
}

// What a failed list change says: which button it was, and why (no
// connection, or the database refused, e.g. the cache was put back on the
// map in another tab, which keeps it listed, so a reload shows the truth).
const LIST_ERRORS = {
  remove: 'Couldn’t remove it from your list.',
  undo: 'Couldn’t undo that.',
  putBack: 'Couldn’t put it back in your list.',
}
const LIST_ERROR_FIX = {
  network: 'Check your connection and try again.',
  refused: 'Reload the page to see where it is now.',
}
function listErrorText(change) {
  if (change?.status !== 'error') return null
  return `${LIST_ERRORS[change.action]} ${LIST_ERROR_FIX[change.kind] ?? LIST_ERROR_FIX.network}`
}

// Ids the page moves focus to after a list change.
const removeButtonId = (id) => `remove-${id}`
const undoButtonId = (id) => `undo-${id}`
const restoredLineId = (id) => `restored-${id}`

// The error line under a row's details. Always on the page (empty until it
// fails), so screen readers read the problem out the moment it appears.
function RowError({ id, error }) {
  return (
    <div role="alert">
      {error && (
        <div className="pt-2">
          <FieldMessage id={id} error={error} />
        </div>
      )}
    </div>
  )
}

// A cache's name and the line under it (its place and the day it was
// added). Taken-down names are in Text Secondary (not ready-to-place ones:
// those aren't down, just not placed yet).
function CacheName({ cache, children }) {
  const place = describeCachePlace(cache)
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <h3 className={`wrap-break-word text-body-strong ${cache.is_active || !isPlaced(cache) ? 'text-text-primary' : 'text-text-secondary'}`}>
        {cache.title}
      </h3>
      {place && <p className="mt-0.5 text-small text-text-secondary">{place}</p>}
      {children}
    </div>
  )
}

// How many people found it ("9 finds", the number in bold Found Green on a
// cache that's on the map: people found it) and its
// rating as everywhere else on the site (RatingSummary: "★ 4.3 (5)", or
// "No ratings yet"). Phones: one line. Desktop: a 128px column, one above
// the other, so they line up down the card. Taken-down rows grey them too,
// like their names. Nothing when the totals didn't load.
function CacheFigures({ cache }) {
  const figures = cacheFigures(cache)
  if (!figures) return null
  const { finds, rating } = figures
  const live = cache.is_active
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 lg:w-32 lg:shrink-0 lg:flex-col lg:items-start">
      <p className="whitespace-nowrap text-small text-text-secondary">
        <span className={`font-bold tabular-nums ${live && finds.count > 0 ? 'text-found' : live ? 'text-text-primary' : ''}`}>
          {finds.count}
        </span>{' '}
        {finds.label}
      </p>
      {/* RatingSummary draws its star and number in ink; on a taken-down
          row its parts take Text Secondary instead. */}
      <RatingSummary rating={rating} className={live ? '' : '*:text-text-secondary [&>svg]:fill-text-secondary'} />
    </div>
  )
}

// The buttons of a row, in one line that wraps on a narrow phone. Each
// hugs its icon and words; lg: puts them at the end of the row.
function RowActions({ children }) {
  return <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">{children}</div>
}

// "Edit", with the cache's name after the word for screen readers, so a
// list of "Edit" buttons still says which is which.
function EditButton({ cache }) {
  return (
    <Button to={`/caches/${cache.id}/edit`} variant="secondary" icon="edit" className="px-4">
      Edit<span className="sr-only"> {cache.title}</span>
    </Button>
  )
}

// "Print slip". While the code loads its printer turns into a spinner and
// it ignores more presses (aria-disabled, so it stays focusable); the words
// stay, so the button keeps its width and nothing beside it moves.
function PrintButton({ cache, slip, errorId, onPrint }) {
  const loading = slip === 'loading'
  return (
    <Button
      variant="secondary"
      onClick={() => onPrint(cache)}
      aria-disabled={loading || undefined}
      aria-describedby={slip === 'error' ? errorId : undefined}
      icon={loading ? 'loading' : 'print'}
      className="px-4 aria-disabled:cursor-wait"
    >
      Print slip
      <span className="sr-only">
        {' '}
        for {cache.title}
        {loading ? ', getting the code' : ''}
      </span>
    </Button>
  )
}

// A cache on the map. slip: this row's "Print slip" state: 'idle' |
// 'loading' | 'error'.
function ActiveRow({ cache, slip, onPrint }) {
  const errorId = `print-error-${cache.id}`
  return (
    <li className={ROW}>
      <CacheName cache={cache}>
        <RowError id={errorId} error={slip === 'error' ? 'Couldn’t get the code to print. Check your connection and try again.' : null} />
      </CacheName>
      <CacheFigures cache={cache} />
      <RowActions>
        <EditButton cache={cache} />
        <PrintButton cache={cache} slip={slip} errorId={errorId} onPrint={onPrint} />
      </RowActions>
    </li>
  )
}

// A cache with a slip but no spot yet. No figures: nobody can find it
// until it's placed. slip: as on ActiveRow; change: as on DownRow (one
// that won't be placed can be removed from the list, like a taken-down
// one, so it stops waiting).
function ReadyRow({ cache, slip, onPrint, change, onRemove }) {
  const errorId = `print-error-${cache.id}`
  const listErrorId = `list-error-${cache.id}`
  const removing = change?.status === 'saving'
  const listError = listErrorText(change)
  return (
    <li className={`${ROW} ${FADE_IN}`}>
      <CacheName cache={cache}>
        <RowError id={errorId} error={slip === 'error' ? 'Couldn’t get the code to print. Check your connection and try again.' : null} />
        <RowError id={listErrorId} error={listError} />
      </CacheName>
      <RowActions>
        <Button to={`/caches/${cache.id}/place`} variant="secondary" icon="place" className="px-4">
          Place it<span className="sr-only"> {cache.title}</span>
        </Button>
        <EditButton cache={cache} />
        <PrintButton cache={cache} slip={slip} errorId={errorId} onPrint={onPrint} />
        {/* Quiet, after the two that move it on. On a narrow phone it
            wraps onto its own line, at the right. */}
        <button
          id={removeButtonId(cache.id)}
          type="button"
          onClick={() => !removing && onRemove(cache)}
          aria-disabled={removing || undefined}
          aria-describedby={listError ? listErrorId : undefined}
          className={ROW_QUIET}
        >
          <ActionIcon action="removeFromList" />
          {removing ? 'Removing…' : 'Remove from list'}
          <span className="sr-only"> {cache.title}</span>
        </button>
      </RowActions>
    </li>
  )
}

// A taken-down cache still on the list. change: this cache's list change
// in progress or failed ({ action, status }), or undefined.
function DownRow({ cache, change, onRemove }) {
  const errorId = `list-error-${cache.id}`
  const saving = change?.status === 'saving'
  const error = listErrorText(change)
  return (
    <li className={`${ROW} ${FADE_IN}`}>
      <CacheName cache={cache}>
        <RowError id={errorId} error={error} />
      </CacheName>
      <CacheFigures cache={cache} />
      <RowActions>
        <EditButton cache={cache} />
        <button
          id={removeButtonId(cache.id)}
          type="button"
          onClick={() => !saving && onRemove(cache)}
          aria-disabled={saving || undefined}
          aria-describedby={error ? errorId : undefined}
          className={ROW_QUIET}
        >
          <ActionIcon action="removeFromList" />
          {saving ? 'Removing…' : 'Remove from list'}
          <span className="sr-only"> {cache.title}</span>
        </button>
      </RowActions>
    </li>
  )
}

// Where a cache was, just after "Remove from list", so it doesn't vanish
// without a word: it says so, with "Undo" (focus moves there).
function RemovedLine({ cache, change, onUndo }) {
  const errorId = `list-error-${cache.id}`
  const saving = change?.status === 'saving'
  const error = listErrorText(change)
  return (
    <li className={`flex flex-col px-4 py-1 lg:px-5 ${FADE_IN}`}>
      {/* Undo stays at the right, even when the line wraps on a phone. */}
      <div className="flex items-center justify-between gap-x-4">
        <p className="min-w-0 flex-1 wrap-break-word py-2.5 text-small text-text-secondary">
          Removed “{cache.title}” from your list.
        </p>
        <button
          id={undoButtonId(cache.id)}
          type="button"
          onClick={() => !saving && onUndo(cache)}
          aria-disabled={saving || undefined}
          aria-describedby={error ? errorId : undefined}
          className={`${QUIET_BUTTON} -mr-2 shrink-0 px-3`}
        >
          {saving ? 'Undoing…' : 'Undo'}
          <span className="sr-only"> removing {cache.title}</span>
        </button>
      </div>
      <RowError id={errorId} error={error} />
    </li>
  )
}

// A removed cache, under "Removed caches", with "Edit" (putting it
// back on the map there puts it back in the list too) and a quiet "Put
// back in list". Once it's put back it says so in its place (focus moves
// to that line, with a ring for keyboard users), and it's in Taken down
// again.
function RemovedRow({ cache, change, restored, onPutBack }) {
  const errorId = `list-error-${cache.id}`
  const saving = change?.status === 'saving'
  const error = listErrorText(change)
  if (restored) {
    return (
      <li className={`px-4 py-4 lg:px-5 ${FADE_IN}`}>
        <p id={restoredLineId(cache.id)} tabIndex={-1} className="-mx-1 flex items-start gap-2 rounded-lg px-1 text-small text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2">
          <Check aria-hidden="true" size={18} strokeWidth={2.5} className="mt-px shrink-0" />
          <span className="min-w-0 wrap-break-word">
            “{cache.title}” is back in your list, under {isPlaced(cache) ? 'Taken down' : 'Ready to place'}.
          </span>
        </p>
      </li>
    )
  }
  return (
    <li className={ROW}>
      <CacheName cache={cache}>
        <RowError id={errorId} error={error} />
      </CacheName>
      {isPlaced(cache) && <CacheFigures cache={cache} />}
      <RowActions>
        <EditButton cache={cache} />
        <button
          type="button"
          onClick={() => !saving && onPutBack(cache)}
          aria-disabled={saving || undefined}
          aria-describedby={error ? errorId : undefined}
          className={ROW_QUIET}
        >
          <ActionIcon action="putBackInList" />
          {saving ? 'Putting it back…' : 'Put back in list'}
          <span className="sr-only"> {cache.title}</span>
        </button>
      </RowActions>
    </li>
  )
}

// A group's heading, with how many caches are in it in a small grey pill
// after the words (fully round and Tag text, like the status pill, so it
// reads as a count, not a stray digit). Screen readers hear "On the map,
// 2 caches".
function GroupHeading({ id, title, count }) {
  return (
    <h2 id={id} className="flex items-center gap-2 text-heading text-text-primary">
      {title}
      <span className="sr-only">,</span>
      <span className="inline-flex min-w-6 justify-center rounded-full bg-bg-subtle px-2 py-0.5 text-tag tabular-nums text-text-secondary">
        {count}
        <span className="sr-only">&nbsp;{count === 1 ? 'cache' : 'caches'}</span>
      </span>
    </h2>
  )
}

// Loading and errors: a short message in a white box, like the Journal's.
function Notice({ children, role = 'status' }) {
  return (
    <div role={role} className={`${CARD} p-4 text-body text-text-secondary`}>
      {children}
    </div>
  )
}

// No caches yet: say what this page is for, and offer the way to hide one
// (the page's one red button; the dashed "Hide a new cache" after the list
// isn't there, as there's no list).
function EmptyList() {
  return (
    <div className={`${CARD} flex flex-col items-start gap-4 p-4 lg:p-6`}>
      <div className="flex flex-col gap-1">
        <h2 className="text-body-strong text-text-primary">You haven’t hidden any caches yet</h2>
        <p className="text-small text-text-secondary">
          Hide one and it shows up here, ready to edit, with a slip to print.
        </p>
      </div>
      <Button to="/caches/new" className="max-lg:w-full">
        Hide a cache
      </Button>
    </div>
  )
}

// The groups. Kept apart from the page so the page reads as states.
function CacheGroups({ caches, printing, onPrint, changes, justRemoved, restored, onRemove, onUndo, onPutBack }) {
  const [showRemoved, setShowRemoved] = useState(false)
  const { active, removed } = groupMyCaches(caches)
  // Caches removed during this visit keep their place in Taken down (as the
  // "Removed …" line, with Undo) and stay out of the removed ones until the
  // page loads again, so each cache is in one place and the counts match
  // what's shown. Ones put back keep their place under the removed ones (as
  // "back in your list"), so nothing jumps.
  const placed = caches.filter(isPlaced)
  const ready = caches.filter((cache) => !isPlaced(cache) && (!cache.archived || justRemoved.has(cache.id)))
  const down = placed.filter((cache) => !cache.is_active && (!cache.archived || justRemoved.has(cache.id)))
  const removedShown = caches.filter(
    (cache) => !cache.is_active && ((cache.archived && !justRemoved.has(cache.id)) || restored.has(cache.id)),
  )
  const readyCount = ready.filter((cache) => !cache.archived).length
  const downCount = down.filter((cache) => !cache.archived).length
  const removedCount = removed.filter((cache) => !justRemoved.has(cache.id)).length

  return (
    <div className="flex flex-col gap-8 lg:gap-10">
      {/* First, as it's the one with something left to do. */}
      {ready.length > 0 && (
        <section aria-labelledby="ready-to-place" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <GroupHeading id="ready-to-place" title="Ready to place" count={readyCount} />
            <p className="text-small text-text-secondary">
              These have a slip but aren’t on the map yet. Place each one when you’re at the spot.
            </p>
          </div>
          <ul className={`${CARD} ${DIVIDED}`}>
            {ready.map((cache) =>
              cache.archived ? (
                <RemovedLine key={cache.id} cache={cache} change={changes[cache.id]} onUndo={onUndo} />
              ) : (
                <ReadyRow
                  key={cache.id}
                  cache={cache}
                  slip={printing.cacheId === cache.id ? printing.status : 'idle'}
                  onPrint={onPrint}
                  change={changes[cache.id]}
                  onRemove={onRemove}
                />
              ),
            )}
          </ul>
        </section>
      )}

      <section aria-labelledby="on-the-map" className="flex flex-col gap-3">
        <GroupHeading id="on-the-map" title="On the map" count={active.length} />
        {active.length > 0 ? (
          <ul className={`${CARD} ${DIVIDED}`}>
            {active.map((cache) => (
              <ActiveRow
                key={cache.id}
                cache={cache}
                slip={printing.cacheId === cache.id ? printing.status : 'idle'}
                onPrint={onPrint}
              />
            ))}
          </ul>
        ) : (
          <p className={`${CARD} p-4 text-body text-text-secondary lg:px-5`}>
            None of your caches are on the map right now. Edit a taken-down one to put it back, or hide a new one.
          </p>
        )}
      </section>

      {down.length > 0 && (
        <section aria-labelledby="taken-down" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <GroupHeading id="taken-down" title="Taken down" count={downCount} />
            <p className="text-small text-text-secondary">
              Finders can’t see these. Edit one to put it back on the map, or remove it from this list. Their finds stay in
              everyone’s journals.
            </p>
          </div>
          <ul className={`${CARD} ${DIVIDED}`}>
            {down.map((cache) =>
              cache.archived ? (
                <RemovedLine key={cache.id} cache={cache} change={changes[cache.id]} onUndo={onUndo} />
              ) : (
                <DownRow key={cache.id} cache={cache} change={changes[cache.id]} onRemove={onRemove} />
              ),
            )}
          </ul>
        </section>
      )}

      {/* One more for the list: a dashed tile after your caches (like the
          form's "Add another hint"), before the removed ones. Its words are
          ink, not grey: it's the page's only way to hide another cache, so
          it has to read at a glance outdoors. On hover the edge turns ink
          and it fills white, like a card arriving. Only here when
          you have caches: signed out there's no list, and with none the
          empty card has the red "Hide a cache" instead. */}
      <Link
        to="/caches/new"
        className={`flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border-input px-4 text-label text-text-primary hover:border-border-strong hover:bg-bg-surface active:scale-[0.99] contrast-more:border-text-secondary motion-safe:transition-[border-color,background-color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`}
      >
        <ActionIcon action="add" />
        Hide a new cache
      </Link>

      {removedShown.length > 0 && (
        <section aria-labelledby="removed-heading" className="flex flex-col items-start gap-3">
          {/* The toggle is the section's heading, so people moving by
              heading find it too. */}
          <h2 id="removed-heading" className="text-label">
            <button
              type="button"
              onClick={() => setShowRemoved((open) => !open)}
              aria-expanded={showRemoved}
              aria-controls="removed-caches"
              className={`${QUIET_BUTTON} -ml-4 gap-1.5`}
            >
              Removed caches{' '}
              {/* No "(0)" once every removed cache has been put back. */}
              {removedCount > 0 && <span className="font-normal tabular-nums text-text-secondary">({removedCount})</span>}
              <ChevronDown
                aria-hidden="true"
                size={18}
                strokeWidth={2.25}
                className={`motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out ${showRemoved ? 'rotate-180' : ''}`}
              />
            </button>
          </h2>
          {showRemoved && (
            <div id="removed-caches" className={`flex w-full flex-col gap-3 ${RISE_IN}`}>
              <p className="text-small text-text-secondary">
                Removed from your list, and not on the map. Put one back in the list, or edit it.
              </p>
              <ul className={`${CARD} ${DIVIDED}`}>
                {removedShown.map((cache) => (
                  <RemovedRow
                    key={cache.id}
                    cache={cache}
                    change={changes[cache.id]}
                    restored={restored.has(cache.id) && !cache.archived}
                    onPutBack={onPutBack}
                  />
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

function MyCachesPage() {
  const mine = useMyCaches()
  const location = useLocation()
  const navigate = useNavigate()
  // "Print slip": which cache's code is loading or failed, and the slip
  // that's ready to print ({ title, secretCode }, with a fresh id each press
  // so printing the same slip twice still prints).
  const [printing, setPrinting] = useState({ cacheId: null, status: 'idle' })
  const [slip, setSlip] = useState(null)
  // Counts "Print slip" presses, so only the latest one prints: pressing
  // another cache's button while a code loads switches to that cache.
  const printRequest = useRef(0)
  // "Remove from list", "Undo" and "Put back in list": per cache id, the
  // change in progress or the one that failed ({ action, status }, and for
  // a failure kind: 'network' or 'refused', see listErrorKind).
  const [changes, setChanges] = useState({})
  // Caches removed and put back during this visit (see CacheGroups).
  const [justRemoved, setJustRemoved] = useState(() => new Set())
  const [restored, setRestored] = useState(() => new Set())
  // Where focus goes once a list change has drawn ({ id }, a new object each
  // time so the same place can take focus twice).
  const [focusTarget, setFocusTarget] = useState(null)
  // What was just done on Edit cache ({ kind, title }), passed along with
  // the page change. Kept here, then cleared from the history entry, so a
  // reload or coming Back doesn't show it again.
  const [arrivedNotice] = useState(() => location.state?.notice ?? null)
  // The line that's showing. It's filled in a moment after the page
  // appears, into a live region that's already there (an empty one), so
  // screen readers announce it.
  const [notice, setNotice] = useState(null)

  useEffect(() => {
    if (location.state?.notice) navigate('.', { replace: true, state: null })
  }, [location.state, navigate])

  useEffect(() => {
    if (!arrivedNotice) return
    const timer = setTimeout(() => setNotice(arrivedNotice), 100)
    return () => clearTimeout(timer)
  }, [arrivedNotice])

  // Print once the slip is on the page (it's drawn below, hidden on screen).
  useEffect(() => {
    if (slip) window.print()
  }, [slip])

  useEffect(() => {
    if (focusTarget) document.getElementById(focusTarget.id)?.focus()
  }, [focusTarget])

  async function printSlip(cache) {
    // The same cache again while its code loads: already on it.
    if (printing.status === 'loading' && printing.cacheId === cache.id) return
    const request = ++printRequest.current
    setPrinting({ cacheId: cache.id, status: 'loading' })
    try {
      const secretCode = await mine.secretCode(cache.id)
      // Another "Print slip" was pressed meanwhile: that one wins.
      if (request !== printRequest.current) return
      setPrinting({ cacheId: null, status: 'idle' })
      setSlip({ id: Date.now(), title: cache.title, secretCode })
    } catch {
      if (request !== printRequest.current) return
      setPrinting({ cacheId: cache.id, status: 'error' })
    }
  }

  // Saves one list change, then updates the page and moves focus.
  async function changeList(cache, action) {
    const archived = action === 'remove'
    setChanges((current) => ({ ...current, [cache.id]: { action, status: 'saving' } }))
    try {
      await mine.setArchived(cache.id, archived)
    } catch (error) {
      setChanges((current) => ({ ...current, [cache.id]: { action, status: 'error', kind: listErrorKind(error) } }))
      return
    }
    setChanges(({ [cache.id]: _done, ...rest }) => rest)
    setJustRemoved((current) => toggled(current, cache.id, archived))
    setRestored((current) => toggled(current, cache.id, action === 'putBack'))
    const id = { remove: undoButtonId, undo: removeButtonId, putBack: restoredLineId }[action](cache.id)
    setFocusTarget({ id })
  }

  const noticeText = notice ? NOTICE_WORDS[notice.kind]?.(notice.title) : null
  const signedIn = Boolean(mine.userId)
  const empty = signedIn && !mine.loading && !mine.error && mine.caches.length === 0

  let content
  if (mine.userId === null) {
    // Signed out: the login dialog opens over the page, and the list
    // appears once they've logged in (useMyCaches notices).
    content = (
      <LoginRequired task="see the caches you’ve hidden">
        This page keeps the caches you’ve hidden, so you can edit them and print their slips. Log in to see them.
      </LoginRequired>
    )
  } else if (!signedIn || mine.loading) {
    content = <Notice>Loading your caches…</Notice>
  } else if (mine.error) {
    content = (
      <Notice role="alert">
        Your caches couldn’t load. Check your connection and{' '}
        <button
          type="button"
          onClick={mine.retry}
          className={`-my-1 cursor-pointer rounded-lg py-1 font-bold text-text-primary underline ${FOCUS_RING}`}
        >
          try again
        </button>
        .
      </Notice>
    )
  } else if (empty) {
    content = <EmptyList />
  } else {
    content = (
      <CacheGroups
        caches={mine.caches}
        printing={printing}
        onPrint={printSlip}
        changes={changes}
        justRemoved={justRemoved}
        restored={restored}
        onRemove={(cache) => changeList(cache, 'remove')}
        onUndo={(cache) => changeList(cache, 'undo')}
        onPutBack={(cache) => changeList(cache, 'putBack')}
      />
    )
  }

  return (
    <>
      <div className="flex min-h-dvh flex-col bg-bg-page text-text-primary print:hidden">
        <title>My caches · HuskyCache</title>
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
          <div className="flex w-full flex-col gap-4 p-4 pb-12 lg:mx-auto lg:max-w-3xl lg:px-0 lg:pt-10">
            <h1 className="text-title text-text-primary lg:text-display">My caches</h1>
            <p className="text-small text-text-secondary lg:text-body">
              Caches you’ve hidden. Edit them, print a new slip, or take them down.
            </p>
            <div className="pt-2 lg:pt-4">
              {/* The live region is always here (empty, taking no room)
                  and the line is put inside it, so it's read out. */}
              <div role="status">
                {noticeText && (
                  <p className={`${CARD} mb-6 flex items-start gap-2 px-4 py-3 text-body text-text-primary ${RISE_IN}`}>
                    {/* Ink, not green: green only ever means "found". */}
                    <Check aria-hidden="true" size={20} strokeWidth={2.5} className="mt-0.5 shrink-0" />
                    <span className="min-w-0 wrap-break-word">{noticeText}</span>
                  </p>
                )}
              </div>
              {/* Try again goes back through loading, so whatever loads fades
                  in afresh each time. */}
              {mine.loading || !signedIn ? content : <div className={`flex flex-col gap-4 ${ARRIVE}`}>{content}</div>}
            </div>
          </div>
        </main>
      </div>
      {slip && <CacheSlip key={slip.id} cache={slip} />}
    </>
  )
}

// A copy of set with id added (when on) or taken out.
function toggled(set, id, on) {
  const next = new Set(set)
  if (on) next.add(id)
  else next.delete(id)
  return next
}

export default MyCachesPage

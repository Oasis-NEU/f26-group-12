import { matchParts } from '../lib/cacheSearch.js'
import { FOCUS_RING } from './focusRing.js'

// The pieces of a search box's suggestions list, shared by the header search
// (caches, places and addresses) and the phone map's search box (addresses),
// so the two look and behave the same. Both follow the ARIA combobox
// pattern: focus stays in the text box, the arrow keys move a highlight
// through the options (aria-activedescendant names the highlighted one),
// Enter picks it and Escape closes the box. These pieces only draw the
// list; each search box handles its own keys.

// The typed text in bold wherever it appears in a suggestion.
export function Highlighted({ text, query }) {
  return matchParts(text, query).map((part, index) =>
    part.match ? (
      <strong key={index} className="font-bold">
        {part.text}
      </strong>
    ) : (
      <span key={index}>{part.text}</span>
    ),
  )
}

// One group of options ("Caches", "Addresses"…), named by its heading for
// screen readers. A group without a heading needs a label instead.
// divided: a line above it, for a different kind of result.
export function SuggestionGroup({ id, heading, label, divided = false, children }) {
  const headingId = `${id}-heading`
  return (
    <div
      role="group"
      aria-labelledby={heading ? headingId : undefined}
      aria-label={heading ? undefined : label}
      className={divided ? 'mt-1 border-t border-border-subtle pt-1 contrast-more:border-border-input' : ''}
    >
      {heading && (
        <div id={headingId} role="presentation" className="px-3 pb-1 pt-2 text-small text-text-secondary">
          {heading}
        </div>
      )}
      {children}
    </div>
  )
}

// One option: an icon in a circle, its main line and an optional second
// line. active: the arrow keys (or the mouse) are on it. Pressing it doesn't
// take focus from the text box, so picking isn't a blur.
export function SuggestionOption({ id, icon: Icon, main, sub, active, onChoose, onHover }) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      // Keep focus in the box, so the click isn't a blur.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onChoose}
      onMouseMove={onHover}
      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 ${active ? 'bg-bg-subtle' : ''}`}
    >
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-bg-page text-text-secondary"
      >
        <Icon size={16} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body text-text-primary">{main}</span>
        {sub && <span className="truncate text-small text-text-secondary">{sub}</span>}
      </span>
    </div>
  )
}

// Says where address suggestions come from, wherever they're shown (and
// while they're being looked up): what's typed goes to Komoot's Photon, and
// the addresses are OpenStreetMap's, whose licence asks to be credited with
// a link. It sits outside the list, so it isn't read as a suggestion. The
// link opens in a new tab, so the search isn't lost; its 28px tap area
// comes from padding, pulled back with negative margins so the line stays
// the same height.
export function AddressCredit() {
  return (
    <p className="px-3 pb-1 pt-2 text-small text-text-secondary">
      Addresses are looked up with Photon by Komoot · ©{' '}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noopener noreferrer"
        className={`-my-1 inline-block rounded-sm py-1 underline underline-offset-4 hover:text-text-primary ${FOCUS_RING}`}
      >
        OpenStreetMap<span className="sr-only"> (opens in a new tab)</span>
      </a>
    </p>
  )
}

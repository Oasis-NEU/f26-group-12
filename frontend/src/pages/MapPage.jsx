import { ChevronUp, List, LocateFixed, Map as MapIcon, MapPin as PlaceIcon, Minus, Plus, Signpost, University, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Marker, useMap } from 'react-map-gl/maplibre'
import { useSearchParams } from 'react-router'
import BaseMap from '../components/BaseMap.jsx'
import Button from '../components/Button.jsx'
import CacheCard, { FoundTag } from '../components/CacheCard.jsx'
import DifficultyMeter from '../components/DifficultyMeter.jsx'
import FavoriteButton from '../components/FavoriteButton.jsx'
import { FOCUS_RING } from '../components/focusRing.js'
import { MAP_BUTTON, ZOOM_BUTTON, ZOOM_GROUP } from '../components/mapButton.js'
import MapPin from '../components/MapPin.jsx'
import RatingSummary from '../components/RatingSummary.jsx'
import SiteHeader from '../components/SiteHeader.jsx'
import { AddressCredit, Highlighted, SuggestionGroup, SuggestionOption } from '../components/SuggestionList.jsx'
import { wantsAddressSearch } from '../lib/addressSearch.js'
import { placeName } from '../lib/cacheSearch.js'
import { distanceMeters, formatDistance, referencePoint } from '../lib/distance.js'
import { moveTo, zoomStep } from '../lib/mapMotion.js'
import { popupPlacement } from '../lib/popupPlacement.js'
import { readNear, readSearch, withNear, withSearch } from '../lib/searchQuery.js'
import { useAddressSuggestions } from '../lib/useAddressSuggestions.js'
import { useMapData } from '../lib/useMapData.js'
import { useMyLocation } from '../lib/useMyLocation.js'
import { useSettledPoint } from '../lib/useSettledPoint.js'
import { cachePhotoUrl } from '../lib/cachePhoto.js'
import { useSavedCaches } from '../lib/useSavedCaches.js'
import { cacheCoordinates } from './cacheDetail/coords.js'
import { filterCaches, orderCaches } from './mapData.js'

// The map of caches. From the Figma section "Map · /".
//
// Phones (the base styles): the map fills the screen, with search, the
// filters and a List button floating on top. Tapping a pin brings up a card
// for that cache under the map. "List" swaps the map for the list of caches.
// Desktop (lg:): the map fills everything under the header, the list floats
// over it in a panel on the left, and the filters float in a bar along the
// top, right of the panel. The search is the one in the header. Clicking a
// pin highlights its card in the list and opens a small popup beside the
// pin instead of the card. On both, a click or tap on the map itself closes
// the popup or card.
//
// The search is kept in the address bar as ?q= (searchQuery.js), shared by
// this page's search box and the header's. A street address picked in either
// search box comes as ?near=lat,lng&label=…: the map centres there and the
// list puts the nearest caches first.
//
// Distances: with an address picked, or after "Show my location", every
// cache says how far it is ("350 m · 4 min walk"), measured from the
// address if there is one, or else from the person. With only their
// position, the list is also nearest to them first, until they ask for the
// default order (newest first). Their position stays in this page's memory:
// it's never saved, sent, or put in the address bar.
//
// The map is MapLibre with OpenFreeMap's street map (components/BaseMap.jsx).
// Pins, the popup and the position dot are our own components inside map
// markers, so they look exactly like the rest of the app.
//
// The data (caches, your finds, who's signed in) comes from useMapData, and
// "Show my location" from useMyLocation (both in src/lib); this file only
// decides how to show them.

// The position has to move this far (metres) before the list re-sorts by
// it, so walking around doesn't keep reshuffling the list under your thumb.
// The distances themselves follow every update.
const RESORT_AFTER_M = 50

const CAMPUS_CENTER = { lat: 42.3398, lng: -71.0892 }
const CAMPUS_ZOOM = 15
// Close enough to see the paths around a cache.
const CLOSE_ZOOM = 16
// How far the zoom buttons go: from greater Boston to a single doorway.
const MIN_ZOOM = 10
const MAX_ZOOM = 19
// Desktop: how much of the map's left side the floating list panel covers
// (16px from the edge + 400px wide). The map is told about it (its
// "padding"), so moving to a cache puts it in the middle of the part you can
// see, not behind the panel. Phones have nothing over the map's sides.
const PANEL_PADDING = { top: 0, right: 0, bottom: 0, left: 416 }
const NO_PADDING = { top: 0, right: 0, bottom: 0, left: 0 }
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'to-find', label: 'To find' },
  { id: 'my-finds', label: 'My finds' },
  { id: 'favorites', label: 'Favorites' },
]

// The line above the list: how many caches are showing, in the filter's words.
function countText(count, filter, searching) {
  if (searching) return count === 1 ? '1 match' : `${count} matches`
  if (filter === 'to-find') return `${count} to find`
  if (filter === 'my-finds') return `${count} found by you`
  if (filter === 'favorites') return count === 1 ? '1 favorite' : `${count} favorites`
  return count === 1 ? '1 cache' : `${count} caches`
}

// The order the list is in, for the phone map's bar (orderCaches's sortedBy).
function orderText(sortedBy) {
  if (sortedBy === 'near') return 'Nearest first'
  if (sortedBy === 'you') return 'Nearest to you first'
  return 'Newest first'
}

// What screen readers hear for a pin: its name, difficulty and, for
// logged-in people, whether they've found it.
function pinLabel(cache, found, signedIn) {
  const level = Math.min(5, Math.max(1, Math.round(Number(cache.difficulty)) || 1))
  const state = signedIn ? (found ? ', found by you' : ', not found yet') : ''
  return `${cache.title}, difficulty ${level}${state}`
}

// True on desktop-sized screens (Tailwind's lg, 1024px), where the list is
// always shown and a pin opens the popup instead of the phone card.
function useIsDesktop() {
  const query = '(min-width: 64rem)'
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const onChange = () => setMatches(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return matches
}

// The search box (phones and tablets; desktop uses the header's). It has no
// visible label (as in Figma), so screen readers get one instead. Our own
// clear button replaces the browser's, which looks different in every
// browser.
//
// Typing filters the list straight away (onChange). From 3 letters it also
// suggests street addresses and named places around Boston under the box,
// like the header search (the same Photon lookup, lib/addressSearch.js, so
// what's typed is sent to Komoot once typing pauses, and the box says so).
// Picking one calls onPickAddress, which shows the caches near it. It's the
// ARIA combobox pattern, like the header's: focus stays in the box, the
// arrow keys move through the addresses, Enter picks, Escape closes.
function SearchField({ value, onChange, onPickAddress }) {
  const baseId = useId()
  const listId = `${baseId}-list`
  const optionId = (index) => `${baseId}-option-${index}`
  const inputRef = useRef(null)
  const wrapperRef = useRef(null)
  const [focused, setFocused] = useState(false)
  // Escape (or picking one) hides the suggestions until the next key.
  const [dismissed, setDismissed] = useState(false)
  // Which address the arrow keys are on (-1: none, typing in the box).
  const [active, setActive] = useState(-1)
  const asks = wantsAddressSearch(value)
  const open = focused && asks && !dismissed
  const { addresses, searching } = useAddressSuggestions(value, open)
  // The box shows while addresses are being looked up or there are some.
  const shown = open && (searching || addresses.length > 0)
  const listShown = shown && addresses.length > 0
  const activeIndex = active < addresses.length ? active : -1

  function change(text) {
    setDismissed(false)
    setActive(-1)
    onChange(text)
  }

  function choose(address) {
    setDismissed(true)
    setActive(-1)
    // Put the phone keyboard away, so the map shows the place.
    inputRef.current?.blur()
    onPickAddress({ lat: address.lat, lng: address.lng, label: address.label })
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!asks) return
      event.preventDefault()
      if (!open) {
        setDismissed(false)
        return
      }
      if (!addresses.length) return
      // -1 (the box itself), then each address, then back to the box.
      const step = event.key === 'ArrowDown' ? 1 : -1
      const slots = addresses.length + 1
      setActive(((activeIndex + 1 + step + slots) % slots) - 1)
    } else if (event.key === 'Enter' && listShown && activeIndex >= 0) {
      event.preventDefault()
      choose(addresses[activeIndex])
    } else if (event.key === 'Escape' && shown) {
      // Also stops the browser clearing the box, and the map closing its
      // card (it leaves Escape alone once it's been handled here).
      event.preventDefault()
      setDismissed(true)
      setActive(-1)
    }
  }

  return (
    <div
      ref={wrapperRef}
      onFocus={() => setFocused(true)}
      // Closes when focus leaves (a press on a suggestion keeps focus in the
      // box; the OpenStreetMap link is inside, so it doesn't count either).
      onBlur={(event) => {
        if (!wrapperRef.current?.contains(event.relatedTarget)) {
          setFocused(false)
          setActive(-1)
        }
      }}
      // z-20: the suggestions cover the filters and the "Near" line below.
      className="relative z-20 w-full lg:hidden"
    >
      <label htmlFor="cache-search" className="sr-only">
        Search caches or addresses
      </label>
      <input
        ref={inputRef}
        id="cache-search"
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={listShown}
        aria-controls={listShown ? listId : undefined}
        aria-activedescendant={listShown && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        value={value}
        onChange={(event) => change(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Search caches or addresses"
        autoComplete="off"
        enterKeyHint="search"
        className={`h-12 w-full appearance-none rounded-lg border border-border-input bg-bg-surface pl-4 pr-12 text-body text-text-primary placeholder:text-text-secondary [&::-webkit-search-cancel-button]:appearance-none ${FOCUS_RING}`}
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            change('')
            inputRef.current?.focus()
          }}
          aria-label="Clear search"
          className={`absolute right-1 top-1 flex size-10 cursor-pointer items-center justify-center rounded-lg text-text-secondary hover:text-text-primary ${FOCUS_RING}`}
        >
          <X aria-hidden="true" size={18} />
        </button>
      )}

      {/* The addresses: a floating box under the search, like the header's
          (Overlay shadow). It appears as you type, so it doesn't animate. */}
      {shown && (
        <div className="absolute inset-x-0 top-full mt-2 max-h-[min(24rem,60dvh)] overflow-y-auto overscroll-contain rounded-2xl border border-border-subtle bg-bg-surface p-2 shadow-overlay contrast-more:border-border-input">
          {!listShown && <p className="px-3 py-2.5 text-small text-text-secondary">Searching addresses…</p>}
          <div id={listId} role="listbox" aria-label="Suggestions" hidden={!listShown}>
            {listShown && (
              <SuggestionGroup id={`${baseId}-address`} heading="Addresses">
                {addresses.map((address, index) => (
                  <SuggestionOption
                    key={address.id}
                    id={optionId(index)}
                    icon={Signpost}
                    main={<Highlighted text={address.label} query={value} />}
                    sub={address.detail || null}
                    active={index === activeIndex}
                    onChoose={() => choose(address)}
                    onHover={() => setActive(index)}
                  />
                ))}
              </SuggestionGroup>
            )}
          </div>
          <AddressCredit />
        </div>
      )}
    </div>
  )
}

// The chip look: 40px (big enough for a thumb outdoors, and the same as
// the Journal's tabs), 8px corners. Selected is the dark Inverse fill.
// Pressing shrinks it to 97% and the fill eases (150ms), like the Journal's
// tabs; with reduced motion it still shrinks, just without the animation.
function chipClass(selected) {
  return `flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 text-label active:scale-97 motion-safe:transition-[background-color,color,scale] motion-safe:duration-150 motion-safe:ease-out ${
    selected
      ? 'border-bg-inverse bg-bg-inverse text-text-on-accent'
      : 'border-border-strong bg-bg-surface text-text-primary hover:bg-bg-subtle'
  } ${FOCUS_RING}`
}

// All / To find / My finds / Favorites. Only shown to logged-in people: the
// others need to know what you've found or favorited.
function FilterChips({ value, onChange }) {
  const rowRef = useRef(null)
  // Whether there's more to scroll to on the right, so the edge fades and
  // the cut-off chip reads as "keep going", not as broken.
  const [moreRight, setMoreRight] = useState(false)

  useEffect(() => {
    const row = rowRef.current
    if (!row) return
    const check = () => setMoreRight(row.scrollWidth - row.scrollLeft - row.clientWidth > 1)
    const observer = new ResizeObserver(check)
    observer.observe(row)
    row.addEventListener('scroll', check, { passive: true })
    return () => {
      observer.disconnect()
      row.removeEventListener('scroll', check)
    }
  }, [])

  return (
    // On a phone with the List button they can be wider than the screen, so
    // the chips scroll sideways (no scrollbar) instead of squeezing, and the
    // right edge fades while there's more. The 4px padding keeps the
    // keyboard focus ring from being cut off at the edges.
    <div
      ref={rowRef}
      role="group"
      aria-label="Show caches"
      className={`-m-1 flex min-w-0 gap-2 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
        moreRight ? '[mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)]' : ''
      }`}
    >
      {FILTERS.map(({ id, label }) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={chipClass(value === id)}>
          {label}
        </button>
      ))}
    </div>
  )
}

// "Near 360 Huntington Avenue": the address picked in a search box,
// with × to go back to the plain map. Over the phone map there's only room
// for the place; with the list it also says how the list is sorted.
function NearLine({ place, compact, onClear }) {
  return (
    <div className="flex min-h-12 shrink-0 items-center gap-3 rounded-lg border border-border-subtle bg-bg-surface py-1 pl-3 pr-1 contrast-more:border-border-input">
      <PlaceIcon aria-hidden="true" size={18} className="shrink-0 text-text-primary" />
      <p className="min-w-0 flex-1">
        <span className="block truncate text-body-strong text-text-primary">Near {place.label}</span>
        <span className={`block text-small text-text-secondary ${compact ? 'max-lg:sr-only' : ''}`}>
          Nearest caches first
        </span>
      </p>
      <button
        type="button"
        onClick={onClear}
        aria-label="Clear the address"
        title="Clear the address"
        className={`flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-secondary hover:bg-bg-subtle hover:text-text-primary active:scale-97 motion-safe:transition-[background-color,color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`}
      >
        <X aria-hidden="true" size={18} />
      </button>
    </div>
  )
}

// Above the list once "Show my location" has found the person (and no
// address is picked): how the list is sorted, and a quiet button for the
// other order. "Nearest to you first" is the default once there's a
// position; "Newest first" is the list's usual order. The line also says
// the position stays on the device. Nothing here goes in the address bar.
//
// The button sits beside the words when there's room (the tablet list) and
// wraps under them otherwise (the desktop panel, phones), so the words keep
// a readable width instead of squeezing into a narrow column. Its -ml-3
// lines its label up with the words when it wraps, and keeps a 12px gap
// beside them when it doesn't.
function YouLine({ nearestToYou, onToggle, className = '' }) {
  return (
    <div
      className={`flex min-h-12 shrink-0 items-start gap-3 rounded-lg border border-border-subtle bg-bg-surface py-1 pl-3 pr-1 contrast-more:border-border-input ${className}`}
    >
      {/* Lined up with the first line of words (24px tall). */}
      <LocateFixed aria-hidden="true" size={18} className="mt-[7px] shrink-0 text-text-primary" />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
        <p className="min-w-0 flex-[1_1_15rem] py-1">
          <span className="block text-body-strong text-text-primary">
            {nearestToYou ? 'Nearest to you first' : 'Newest first'}
          </span>
          <span className="block text-small text-text-secondary">Your location stays on this device.</span>
        </p>
        <button
          type="button"
          onClick={onToggle}
          className={`-ml-3 flex min-h-10 shrink-0 cursor-pointer items-center rounded-lg px-3 text-label text-text-primary hover:bg-bg-subtle active:scale-97 motion-safe:transition-[background-color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`}
        >
          {nearestToYou ? 'Show newest first' : 'Show nearest first'}
        </button>
      </div>
    </div>
  )
}

// "Try again" inside a sentence, for the map that couldn't load.
function InlineButton({ onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`cursor-pointer rounded-sm font-bold text-text-primary underline underline-offset-4 ${FOCUS_RING}`}
    >
      {children}
    </button>
  )
}

// A short message in a white box, for loading, empty and error states.
function Notice({ role = 'status', children }) {
  return (
    <div
      role={role}
      className="rounded-2xl border border-border-subtle bg-bg-surface p-4 text-body text-text-secondary contrast-more:border-border-input"
    >
      {children}
    </div>
  )
}

// Map markers stack in the order they're added, so these set which is on
// top: the popup, then the selected pin, then unfound pins over found ones.
// The searched place sits under the pins, and "you are here" over them.
const LAYER = { place: 0, found: 1, unfound: 2, selected: 3, popup: 4, position: 5 }

// One cache on the map: a real button holding our MapPin (red to find,
// green once found, bigger with a gold ring when selected), centred on the
// cache's spot. Its name tells screen readers which cache it is; title shows
// the name on hover. The selected one is "current" (aria-current), like its
// card in the list: pressing it again keeps it open, so it isn't a toggle.
//
// inTabOrder: on desktop the list beside the map has a card for every cache
// that selects its pin, so the pins are left out of the Tab order (dozens
// of stops on the way to the controls). Screen readers still find them on
// the map, and the cards reach every cache. On phones the list is behind
// the List button, so the pins stay in the Tab order there.
function CachePinMarker({ cache, position, found, selected, signedIn, inTabOrder, onSelect }) {
  const label = pinLabel(cache, found, signedIn)
  return (
    <Marker
      longitude={position.lng}
      latitude={position.lat}
      anchor="center"
      style={{ zIndex: selected ? LAYER.selected : found ? LAYER.found : LAYER.unfound }}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-label={label}
        aria-current={selected || undefined}
        tabIndex={inTabOrder ? undefined : -1}
        title={cache.title}
        className={`block cursor-pointer rounded-full ${FOCUS_RING}`}
      >
        <MapPin found={found} selected={selected} hoverable />
      </button>
    </Marker>
  )
}

// "You are here": an ink dot with a white ring and the pin shadow. Not
// blue, since Focus Blue only ever means keyboard focus (DESIGN.md).
function PositionMarker({ position }) {
  return (
    <Marker longitude={position.lng} latitude={position.lat} anchor="center" style={{ zIndex: LAYER.position }}>
      <span aria-hidden="true" className="block size-4 rounded-full bg-text-primary shadow-pin ring-3 ring-bg-surface" />
    </Marker>
  )
}

// The address picked in the header search: an ink map-pin outline (not a
// round cache pin or the position dot), so it's clear where "near" is. It's
// decoration; the "Near …" line says the same in words.
function PlaceMarker({ place }) {
  return (
    <Marker longitude={place.lng} latitude={place.lat} anchor="bottom" style={{ zIndex: LAYER.place }}>
      <PlaceIcon aria-hidden="true" size={32} strokeWidth={2} className="block fill-bg-surface text-text-primary" />
    </Marker>
  )
}

// Stops presses, scrolls and double-clicks inside element (the popup) from
// reaching the map underneath, so selecting its text or scrolling over it
// doesn't drag or zoom the map. MapLibre listens with plain browser events,
// so this has to be a plain listener too (React's onMouseDown runs too late).
function useKeepFromMap() {
  const ref = useRef(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const stop = (event) => event.stopPropagation()
    const events = ['mousedown', 'touchstart', 'pointerdown', 'dblclick', 'wheel']
    for (const name of events) element.addEventListener(name, stop, { passive: true })
    return () => {
      for (const name of events) element.removeEventListener(name, stop)
    }
  }, [])
  return ref
}

// The × that puts away the popup or the phone card. 40px to tap, pulled
// into the corner with negative margins so it doesn't push the title down.
function CloseButton({ onClose }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label="Close"
      className={`-m-2 flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-secondary hover:text-text-primary active:scale-97 motion-safe:transition-[color,scale] motion-safe:duration-150 motion-safe:ease-out ${FOCUS_RING}`}
    >
      <X aria-hidden="true" size={20} />
    </button>
  )
}

// Where the popup sits for each way it can open (lib/popupPlacement.js),
// measured from the pin's spot: 32px above or below it and 30px to one
// side, clear of the 40px selected pin (as in Figma), growing out of the
// corner nearest the pin. Written out in full so Tailwind finds them.
const POPUP_PLACEMENTS = {
  'above-right': 'bottom-8 left-[1.875rem] origin-bottom-left',
  'above-left': 'bottom-8 right-[1.875rem] origin-bottom-right',
  'below-right': 'top-8 left-[1.875rem] origin-top-left',
  'below-left': 'top-8 right-[1.875rem] origin-top-right',
}
// The popup's size with its offset from the pin, before it's measured: 260px
// wide plus 30px, and about 230px tall plus 32px.
const POPUP_ESTIMATE = { width: 290, height: 262 }

// Which way a popup of size ({ width, height }) should open from the pin at
// position on map, with the filter bar reaching topInset px down the map.
function placePopup(map, position, topInset, size) {
  if (!map) return 'above-right'
  const { x, y } = map.project([position.lng, position.lat])
  const container = map.getContainer()
  return popupPlacement({
    x,
    y,
    mapWidth: container.clientWidth,
    mapHeight: container.clientHeight,
    padding: map.getPadding(),
    topInset,
    popupWidth: size.width,
    popupHeight: size.height,
  })
}

// Desktop: the small popup beside the selected pin: its name, place (and how
// far it is), difficulty and rating, "Found by you" for signed-in people
// who have, and "View cache". Its map marker is an empty point on the pin's
// spot, and the popup is placed beside that point (POPUP_PLACEMENTS). The
// marker lets clicks through (pointer-events none: MapLibre's markers take
// clicks by default), so only the white popup itself takes them and pins
// next to it can still be clicked. Its heading takes focus when it opens
// (tabIndex -1), so keyboard and screen-reader users land in it.
//
// Placement: up and to the right of the pin, unless that would run past the
// visible map (the part beside the list panel, under the filter bar): then
// to the left near the right edge, and below near the top. It's worked out
// when the popup opens, then checked again with the popup's real height
// straight after (before the browser draws it, since opening comes from a
// click or key press); moving the map afterwards doesn't flip it.
//
// Motion: it fades in and grows from 97% out of the corner nearest the pin
// (150ms, the shared ease-out), like the account menu growing out of the
// avatar. Opening another pin's popup plays it again from that pin (the
// page gives each cache its own popup). Closing is instant. With reduced
// motion it only fades.
function PinPopup({ cache, rating, save, position, distance, found, signedIn, topInset, onClose }) {
  const keepFromMap = useKeepFromMap()
  const { current: map } = useMap()
  const [placement, setPlacement] = useState(() => placePopup(map, position, topInset(), POPUP_ESTIMATE))
  // The latest topInset, for the check below (which shouldn't re-run just
  // because the page drew again).
  const latest = useRef({ topInset })
  useEffect(() => {
    latest.current = { topInset }
  })
  // Once it's on the map, check again with its real height (a long name
  // wraps). Only when it opens: the page gives each cache its own popup.
  // (Not a layout effect: the map adds the marker to the page in an
  // ordinary effect, which runs just before this one.)
  const { lat, lng } = position
  useEffect(() => {
    const section = keepFromMap.current
    if (!section?.offsetHeight) return
    const size = { width: section.offsetWidth + 30, height: section.offsetHeight + 32 }
    setPlacement(placePopup(map, { lat, lng }, latest.current.topInset(), size))
  }, [keepFromMap, map, lat, lng])

  const place = [cache.location_name ? placeName(cache.location_name) : '', distance].filter(Boolean).join(' · ')
  return (
    <Marker
      longitude={position.lng}
      latitude={position.lat}
      anchor="center"
      style={{ zIndex: LAYER.popup, pointerEvents: 'none' }}
    >
      <div className="relative hidden lg:block">
        <section
          ref={keepFromMap}
          data-selection
          aria-labelledby="pin-popup-title"
          className={`pointer-events-auto absolute flex w-[260px] flex-col gap-3 rounded-2xl bg-bg-surface p-4 shadow-overlay transition-[opacity,scale] duration-150 ease-out starting:opacity-0 contrast-more:border contrast-more:border-border-input motion-safe:starting:scale-97 ${POPUP_PLACEMENTS[placement]}`}
        >
          <div className="flex items-start justify-between gap-2">
            <h2
              id="pin-popup-title"
              tabIndex={-1}
              className={`min-w-0 wrap-break-word rounded-sm text-body-strong text-text-primary ${FOCUS_RING}`}
            >
              {cache.title}
            </h2>
            <div className="-my-1 flex shrink-0 items-center gap-2">
              {save}
              <CloseButton onClose={onClose} />
            </div>
          </div>
          {place && <p className="-mt-2 wrap-break-word text-small text-text-secondary">{place}</p>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <DifficultyMeter level={cache.difficulty} />
            <RatingSummary rating={rating} />
          </div>
          {/* Only logged-in people have finds. */}
          {signedIn && found && (
            <div className="flex">
              <FoundTag />
            </div>
          )}
          <Button to={`/caches/${cache.id}`} fullWidth>
            View cache
          </Button>
        </section>
      </div>
    </Marker>
  )
}

// Phones showing the map, with no pin picked: a bar along the bottom that
// says how many caches there are and in what order ("7 caches", "Newest
// first"), and opens the list, so the list is one tap away from where the
// thumb already is. It's one big button (64px), white like the cache card
// that takes its place when a pin is picked, with the Overlay Up shadow.
function ListBar({ count, filter, searching, sortedBy, onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`relative z-20 flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-t-2xl bg-bg-surface px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 text-left shadow-overlay-up active:bg-bg-subtle contrast-more:border-t contrast-more:border-border-input motion-safe:transition-colors motion-safe:duration-150 motion-safe:ease-out lg:hidden ${FOCUS_RING}`}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body-strong text-text-primary">{countText(count, filter, searching)}</span>
        <span className="text-small text-text-secondary">{orderText(sortedBy)}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-label text-text-primary">
        <List aria-hidden="true" size={18} />
        Show the list
        <ChevronUp aria-hidden="true" size={18} />
      </span>
    </button>
  )
}

// Phones: the card for the selected pin, under the map (the map shrinks to
// make room, so the map's credits stay visible above it). Its shadow is
// the Overlay shadow turned upward (shadow-overlay-up), since it rises from
// below. The place (with how far it is) and the difficulty and rating share
// a line when there's room; on narrow phones the place takes its own line
// and they wrap under it, rather than squeezing the place into a column.
//
// Motion: opening, it slides up from the bottom edge (250ms, the shared
// ease-out), like the login sheet, so it's clear where it came from.
// Picking another pin while it's open just changes what it says, and
// closing is instant. With reduced motion it fades in instead.
function SelectedCacheCard({ cache, rating, save, found, signedIn, distance, onClose }) {
  const place = [cache.location_name ? placeName(cache.location_name) : '', distance].filter(Boolean).join(' · ')
  return (
    <section
      data-selection
      aria-labelledby="selected-cache-title"
      className="relative z-20 flex flex-col gap-3 rounded-t-2xl bg-bg-surface px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-4 shadow-overlay-up transition-[translate,opacity] duration-250 ease-out starting:translate-y-full contrast-more:border-t contrast-more:border-border-input motion-reduce:starting:translate-y-0 motion-reduce:starting:opacity-0 lg:hidden"
    >
      <div className="flex items-start justify-between gap-3">
        <h2
          id="selected-cache-title"
          tabIndex={-1}
          className={`min-w-0 wrap-break-word rounded-sm text-heading text-text-primary ${FOCUS_RING}`}
        >
          {cache.title}
        </h2>
        <div className="-my-1 flex shrink-0 items-center gap-2">
          {save}
          <CloseButton onClose={onClose} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        {/* At least 12rem wide, or it wraps onto its own line. */}
        {place && <p className="min-w-0 flex-[1_1_12rem] wrap-break-word text-small text-text-secondary">{place}</p>}
        <div className="flex shrink-0 items-center gap-3">
          <DifficultyMeter level={cache.difficulty} />
          <RatingSummary rating={rating} />
        </div>
      </div>
      {/* Only logged-in people have finds, so the status is only shown to them. */}
      {signedIn &&
        (found ? (
          <div className="flex">
            <FoundTag />
          </div>
        ) : (
          <p className="text-small text-text-secondary">You haven’t found it yet</p>
        ))}
      <Button to={`/caches/${cache.id}`} fullWidth>
        View cache
      </Button>
    </section>
  )
}

// What "Show my location" says when it can't show anything.
const LOCATION_MESSAGES = {
  denied: 'Location is off for this site. You can allow it in your browser’s settings.',
  unavailable: 'Your location isn’t available right now. Try again in a moment.',
}

// The buttons in the map's bottom-right corner: show my location, back to
// campus (a university building, the clearest "campus" icon there is), and
// (desktop only; phones pinch) zoom. On desktop they sit above the map's
// credits; on phones and tablets the credits are in the bottom-left corner
// instead, kept clear of these, so the buttons can sit lower.
function MapControls({ locationStatus, onLocate, onCampus, onZoom }) {
  const message = LOCATION_MESSAGES[locationStatus]
  return (
    <div className="absolute bottom-4 right-4 z-10 flex flex-col items-end gap-2 lg:bottom-12 lg:right-6">
      {message && (
        <p role="status" className="max-w-[16rem] rounded-lg bg-bg-surface px-3 py-2 text-small text-text-primary shadow-overlay contrast-more:border contrast-more:border-border-input">
          {message}
        </p>
      )}
      <button
        type="button"
        onClick={onLocate}
        aria-label="Show my location"
        title="Show my location"
        aria-busy={locationStatus === 'locating' || undefined}
        className={`${MAP_BUTTON} ${locationStatus === 'locating' ? 'cursor-wait' : ''}`}
      >
        <LocateFixed aria-hidden="true" size={20} className={locationStatus === 'locating' ? 'motion-safe:animate-pulse' : ''} />
      </button>
      <button type="button" onClick={onCampus} aria-label="Back to campus" title="Back to campus" className={MAP_BUTTON}>
        <University aria-hidden="true" size={20} />
      </button>
      <div className={`${ZOOM_GROUP} max-lg:hidden`}>
        <button type="button" aria-label="Zoom in" onClick={() => onZoom(1)} className={ZOOM_BUTTON}>
          <Plus aria-hidden="true" size={18} />
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => onZoom(-1)} className={ZOOM_BUTTON}>
          <Minus aria-hidden="true" size={18} />
        </button>
      </div>
    </div>
  )
}

function MapPage() {
  const { caches, foundIds, ratings, userId, authChecked, cacheLoading, dataError, authError, realtimeStatus, retry } =
    useMapData()
  // Your favorite caches, for the heart buttons and the "Favorites" filter.
  const saved = useSavedCaches(userId)
  const myLocation = useMyLocation()
  const isDesktop = useIsDesktop()
  const [searchParams, setSearchParams] = useSearchParams()
  const search = readSearch(searchParams)
  // An address picked in the header search: { lat, lng, label } or null.
  const near = readNear(searchParams)
  const clearNear = () => setSearchParams((current) => withNear(current, null), { replace: true })
  // replace: typing doesn't add a history entry per letter.
  const setSearch = (text) => setSearchParams((current) => withSearch(current, text), { replace: true })
  // The filter is kept in the address (?show=), so coming back from a cache
  // keeps it. Favorites shows a cache you just unfavorited until you change
  // the filter (keptIds), so it doesn't vanish under your thumb and you can
  // tap the heart again.
  const filter = FILTERS.some(({ id }) => id === searchParams.get('show')) ? searchParams.get('show') : 'all'
  const [keptIds, setKeptIds] = useState([])
  function setFilter(id) {
    setKeptIds(id === 'favorites' ? saved.savedIds : [])
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (id === 'all') next.delete('show')
        else next.set('show', id)
        return next
      },
      { replace: true },
    )
  }
  // Nothing is selected until someone picks a pin or a card.
  const [selectedId, setSelectedId] = useState(null)
  // Phones only: the map, or the list instead of it.
  const [phoneView, setPhoneView] = useState('map')
  // Whether the List / Map button has been pressed, so the swap fades
  // (150ms) but the page itself doesn't fade in when it first opens.
  const [swapped, setSwapped] = useState(false)
  const swapFade = swapped ? 'max-lg:transition-opacity max-lg:duration-150 max-lg:ease-out max-lg:starting:opacity-0' : ''
  const [mapFailed, setMapFailed] = useState(false)
  // Bumped by "Try again" after a failed map, to start it over.
  const [mapAttempt, setMapAttempt] = useState(0)
  // The map itself, for moving it from buttons and the list (null until
  // it has loaded).
  const mapRef = useRef(null)
  const [mapLoaded, setMapLoaded] = useState(false)
  // Where focus was before a cache was opened, to go back to on close.
  const openerRef = useRef(null)
  // Bumped each time a cache is opened, so its popup or card takes focus.
  const [focusRequest, setFocusRequest] = useState(0)

  const signedIn = Boolean(userId)
  // There's no key to set up any more, so the map is only missing when it
  // couldn't load (offline, or the map service is down).
  const mapReady = !mapFailed
  // On phones the list replaces the map when there's no map or "List" is on.
  const phoneList = !mapReady || phoneView === 'list'
  // Search and filters float over the map on phones showing the map.
  const floating = mapReady && !phoneList
  // Filters are only for logged-in people, so everyone else sees every cache.
  const activeFilter = signedIn ? filter : 'all'
  // Favorites view: your favorites, plus any you unfavorited since choosing it.
  const favoriteIds = useMemo(() => [...new Set([...keptIds, ...saved.savedIds])], [keptIds, saved.savedIds])
  // The order of the list (pages/mapData.js orderCaches): near a searched
  // address, the nearest to it first; with only your position, the nearest
  // to you first unless you chose "Show newest first"; otherwise newest
  // first. Your position only re-sorts the list once it has moved
  // RESORT_AFTER_M from where it last sorted (sortPoint), so walking doesn't
  // keep reshuffling it.
  const position = myLocation.position
  const sortPoint = useSettledPoint(position, RESORT_AFTER_M)
  const [nearestToYou, setNearestToYou] = useState(true)
  const nearLat = near?.lat
  const nearLng = near?.lng
  const { caches: visibleCaches, sortedBy } = useMemo(() => {
    const matching = filterCaches(caches, search, activeFilter, foundIds, favoriteIds)
    const nearPoint = nearLat === undefined ? null : { lat: nearLat, lng: nearLng }
    return orderCaches(matching, { near: nearPoint, position: sortPoint, nearestToYou }, cacheCoordinates)
  }, [caches, search, activeFilter, foundIds, favoriteIds, nearLat, nearLng, sortPoint, nearestToYou])

  // How far each cache is, from the searched address or else from you
  // (lib/distance.js): "350 m · 4 min walk", or undefined with neither.
  const reference = referencePoint(nearLat === undefined ? null : { lat: nearLat, lng: nearLng }, position)
  function distanceFor(cache) {
    const spot = cacheCoordinates(cache)
    return reference && spot ? formatDistance(distanceMeters(reference.point, spot)) : undefined
  }

  // The favorite (heart) button for a cache's card, popup or phone card. It
  // waits (not pressable) until we know who's signed in and their favorites
  // have loaded.
  function toggleFavorite(cacheId, source) {
    if (activeFilter === 'favorites') setKeptIds((ids) => (ids.includes(cacheId) ? ids : [...ids, cacheId]))
    saved.toggle(cacheId, source)
  }
  const favoriteButtonFor = (cache) => (
    <FavoriteButton
      title={cache.title}
      saved={saved.isSaved(cache.id)}
      signedIn={authChecked ? signedIn : undefined}
      ready={saved.loaded}
      onToggle={(source) => toggleFavorite(cache.id, source)}
      error={saved.error}
      cacheId={cache.id}
    />
  )

  // A cache's rating for its card, popup or phone card. A cache missing from
  // the ratings has none yet; no ratings at all (null) means they couldn't
  // load, and then they're left out (undefined).
  const ratingFor = (id) => (ratings ? (ratings[id] ?? { average: null, count: 0 }) : undefined)

  // If the selected cache is filtered out, nothing is selected.
  const selectedCache = visibleCaches.find((cache) => cache.id === selectedId) ?? null
  const selectedPosition = selectedCache ? cacheCoordinates(selectedCache) : null

  // When a cache opens, move focus to its popup (desktop) or card (phones),
  // so keyboard and screen-reader users land on it. The popup is drawn into
  // the map a moment later, so this waits for it (up to about a quarter
  // second).
  useEffect(() => {
    if (!focusRequest) return
    const id = isDesktop ? 'pin-popup-title' : 'selected-cache-title'
    let frame
    let tries = 0
    const tryFocus = () => {
      const heading = document.getElementById(id)
      if (heading) heading.focus({ preventScroll: true })
      else if (tries++ < 15) frame = requestAnimationFrame(tryFocus)
    }
    frame = requestAnimationFrame(tryFocus)
    return () => cancelAnimationFrame(frame)
  }, [focusRequest, isDesktop])

  // Close the popup or card. If focus was inside it, put focus back where it
  // was before (the card in the list, or the pin). Closed by a click on the
  // map, focus goes to the map instead, where the person just clicked (a
  // card in the list could be far from there).
  function closeSelection({ fromMap = false } = {}) {
    const active = document.activeElement
    const focusInside = active === document.body || Boolean(active?.closest('[data-selection]'))
    setSelectedId(null)
    if (!focusInside) return
    if (fromMap) mapRef.current?.getCanvas().focus({ preventScroll: true })
    else if (openerRef.current?.isConnected) openerRef.current.focus({ preventScroll: true })
  }

  // A click or tap on the map closes the popup or card. MapLibre only calls
  // this for a real click (a press that moved less than a few pixels), so
  // dragging the map leaves it open. Clicks on a pin or inside the popup
  // reach the map too (they're drawn inside it), so those are left out: a
  // pin selects itself, and the popup's own buttons do their own thing.
  function closeFromMap(event) {
    if (!selectedId) return
    if (event.originalEvent.target.closest?.('.maplibregl-marker')) return
    closeSelection({ fromMap: true })
  }

  // Escape closes it too, unless something else had it first: a search
  // box's suggestions (they handle it and mark it handled,
  // defaultPrevented) or anything in a dialog (the login dialog) or a
  // search box, where Escape belongs to them. closeSelection only uses a
  // state setter and refs, which never change, so it isn't listed as a
  // dependency.
  useEffect(() => {
    if (!selectedId) return
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (event.target instanceof Element && event.target.closest('dialog, [role="dialog"], [role="search"], [role="combobox"]')) return
      closeSelection()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedId])

  function openCache(cache) {
    openerRef.current = document.activeElement
    setSelectedId(cache.id)
    setFocusRequest((count) => count + 1)
  }

  // From a pin: the map stays where it is (you were already looking there);
  // on desktop, its card in the list scrolls into view.
  function selectFromPin(cache) {
    openCache(cache)
    requestAnimationFrame(() => {
      document.getElementById(`map-card-${cache.id}`)?.scrollIntoView({ block: 'nearest' })
    })
  }

  // Eases the map to center (a { lat, lng }), at zoom if given, or zoomed
  // in to at least CLOSE_ZOOM with closeUp (300ms for a short move, 450ms
  // for a long one, instant with reduced motion; lib/mapMotion.js). Does
  // nothing before the map has loaded.
  function moveMap(center, { zoom, closeUp = false } = {}) {
    const map = mapRef.current
    if (!map) return
    const current = map.getZoom()
    moveTo(map, center, zoom ?? (closeUp ? Math.max(current, CLOSE_ZOOM) : current))
  }

  // From the list: bring the map to the cache, zooming in if it's far out.
  function selectFromList(cache) {
    openCache(cache)
    const position = cacheCoordinates(cache)
    if (position) moveMap(position, { closeUp: true })
  }

  function zoom(step) {
    if (mapRef.current) zoomStep(mapRef.current, step, MIN_ZOOM, MAX_ZOOM)
  }

  function backToCampus() {
    moveMap(CAMPUS_CENTER, { zoom: CAMPUS_ZOOM })
  }

  // Also goes back to nearest-to-you first, if "Show newest first" was on.
  function showMyLocation() {
    setNearestToYou(true)
    myLocation.locate((spot) => moveMap(spot, { closeUp: true }))
  }

  // An address picked in this page's own search box (phones and tablets):
  // the same as picking one in the header search. A new history entry, so
  // Back returns to the map as it was.
  function pickAddress(place) {
    setSearchParams((current) => withNear(current, place))
  }

  // Desktop: how far down the map the filter bar reaches, so the popup can
  // open below a pin that's under it (0 when there's no bar).
  const filterBarRef = useRef(null)
  function filterBarBottom() {
    const bar = filterBarRef.current
    const map = mapRef.current
    if (!bar || !map) return 0
    return bar.getBoundingClientRect().bottom - map.getContainer().getBoundingClientRect().top
  }

  // A searched address (arriving with ?near=, or picking another one while
  // here): centre the map on it, close enough to see the caches around it.
  // Arriving, the map already starts there, so only a new pick moves it.
  useEffect(() => {
    if (!mapLoaded || nearLat === undefined || !mapRef.current) return
    moveTo(mapRef.current, { lat: nearLat, lng: nearLng }, CLOSE_ZOOM)
  }, [mapLoaded, nearLat, nearLng])

  // Desktop: tell the map the panel covers its left side (see
  // PANEL_PADDING), and stop when the window narrows to the phone layout.
  useEffect(() => {
    if (mapLoaded) mapRef.current?.setPadding(isDesktop ? PANEL_PADDING : NO_PADDING)
  }, [mapLoaded, isDesktop])

  // While searching, tell screen readers how many match, half a second after
  // typing stops (not on every letter).
  const [searchAnnouncement, setSearchAnnouncement] = useState('')
  const matchCount = visibleCaches.length
  useEffect(() => {
    const text = search.trim() && !cacheLoading ? countText(matchCount, activeFilter, true) : ''
    const timer = setTimeout(() => setSearchAnnouncement(text), 500)
    return () => clearTimeout(timer)
  }, [search, matchCount, activeFilter, cacheLoading])

  // After the map couldn't load: start it again from scratch.
  function retryMap() {
    setMapFailed(false)
    setMapAttempt((count) => count + 1)
  }

  // Only say something about live updates when they've stopped working.
  const realtimeUnavailable = signedIn && realtimeStatus === 'polling'
  const liveMessage = realtimeUnavailable ? 'Live updates are off right now. The map still refreshes every 30 seconds.' : ''

  // Shown instead of the list (and on top of the map on phones) when there's
  // nothing to list.
  let emptyNotice = null
  if (visibleCaches.length === 0 && !dataError) {
    if (cacheLoading) emptyNotice = 'Loading caches…'
    else if (caches.length === 0) emptyNotice = 'There are no caches on the map yet.'
    else if (activeFilter === 'favorites' && !search.trim()) {
      if (!saved.loaded) emptyNotice = 'Loading your favorites…'
      else if (saved.loadError)
        emptyNotice = (
          <>
            Your favorites couldn’t load.{' '}
            <button
              type="button"
              onClick={saved.reload}
              className={`cursor-pointer rounded-sm font-bold text-text-primary underline underline-offset-4 ${FOCUS_RING}`}
            >
              Try again
            </button>
          </>
        )
      else if (favoriteIds.length > 0) emptyNotice = 'None of your favorites are on the map right now.'
      else emptyNotice = 'You haven’t added any favorites yet. Tap the heart on a cache to add it.'
    }
    // Filters are only for logged-in people, so don't suggest them otherwise.
    else emptyNotice = signedIn ? 'No caches match. Try a different search or filter.' : 'No caches match. Try a different search.'
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg-page text-text-primary">
      <title>Map · HuskyCache</title>
      {/* Hidden until someone presses Tab, so keyboard users can jump past the header. */}
      <a
        href="#main-content"
        className={`sr-only rounded-lg bg-bg-surface px-4 py-2 text-label text-text-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 ${FOCUS_RING}`}
      >
        Skip to content
      </a>
      <SiteHeader />

      {/* The page's own <main> (Layout leaves it out here), with the header outside it. */}
      <main id="main-content" tabIndex={-1} className="relative flex min-h-0 flex-1 outline-none">
        {/* Desktop, logged in: the filters (and, when live updates stop, a
            note about it) float in a bar along the top of the map, right of
            the panel; the note moves under the filters when there isn't room
            beside them. The bar comes first so Tab reaches the filters
            before the list. The row lets clicks through between its pieces,
            so the map can still be dragged there. */}
        {isDesktop && signedIn && (
          <div
            ref={filterBarRef}
            className="pointer-events-none absolute left-108 right-4 top-4 z-10 flex flex-wrap items-start gap-3 *:pointer-events-auto"
          >
            <div className="rounded-2xl bg-bg-surface p-2 shadow-overlay contrast-more:border contrast-more:border-border-input">
              <FilterChips value={activeFilter} onChange={setFilter} />
            </div>
            {liveMessage && (
              <p className="ml-auto max-w-[240px] rounded-lg bg-bg-surface px-3 py-2 text-small text-text-secondary shadow-overlay contrast-more:border contrast-more:border-border-input">
                {liveMessage}
              </p>
            )}
          </div>
        )}

        {/* Heading, search, filters and the list. Phones showing the map:
            search and filters float over the top of it (the gaps let the map
            be dragged). Phones showing the list: it fills the screen.
            Desktop: a 400px panel floating over the map's left side, 16px
            from the edges, with its own scroll. It's an overlay, so it takes
            the Overlay shadow (DESIGN.md, The Flat Field Rule). */}
        <div
          className={`flex flex-col gap-3 ${
            floating
              ? 'absolute inset-x-0 top-0 z-10 p-4 max-lg:pointer-events-none max-lg:*:pointer-events-auto'
              : 'min-w-0 flex-1 overflow-y-auto p-4'
          } lg:pointer-events-auto lg:absolute lg:bottom-4 lg:left-4 lg:right-auto lg:top-4 lg:z-10 lg:w-[400px] lg:flex-none lg:overflow-y-auto lg:overscroll-contain lg:rounded-2xl lg:border lg:border-border-subtle lg:bg-bg-page lg:p-6 lg:shadow-overlay lg:contrast-more:border-border-input`}
        >
          {/* The page heading, set like a place label. Over the phone map
              there's no room for it, so there it's for screen readers only. */}
          <h1 className={`text-title text-text-primary ${floating ? 'max-lg:sr-only' : ''}`}>
            Caches near campus
          </h1>
          <SearchField value={search} onChange={setSearch} onPickAddress={pickAddress} />
          {/* Phones: the filters, then the List / Map button. (Desktop's
              filters are in the bar over the map.) */}
          {(signedIn || mapReady) && (
            <div className="flex items-center gap-2 lg:hidden">
              {signedIn && !isDesktop && <FilterChips value={activeFilter} onChange={setFilter} />}
              {/* Phones with a map: swap between the map and the list. */}
              {mapReady && (
                <button
                  type="button"
                  onClick={() => {
                    setSwapped(true)
                    setPhoneView(phoneList ? 'map' : 'list')
                  }}
                  // With the filter chips beside it, under 400px wide it's
                  // just the icon (named for screen readers), so all four
                  // chips fit. Signed out there are no chips, so it keeps
                  // its word.
                  aria-label={phoneList ? 'Show the map' : 'Show the list'}
                  className={`${chipClass(false)} ml-auto lg:hidden`}
                >
                  {phoneList ? <MapIcon aria-hidden="true" size={16} /> : <List aria-hidden="true" size={16} />}
                  <span aria-hidden="true" className={signedIn ? 'max-[25rem]:hidden' : ''}>
                    {phoneList ? 'Map' : 'List'}
                  </span>
                </button>
              )}
            </div>
          )}

          {near && <NearLine place={near} compact={floating} onClear={clearNear} />}
          {/* How the list is sorted by your position. Over the phone map
              there's no list to sort, so it waits for the list. */}
          {!near && position && (
            <YouLine
              nearestToYou={sortedBy === 'you'}
              onToggle={() => setNearestToYou((value) => !value)}
              className={floating ? 'max-lg:hidden' : ''}
            />
          )}

          {dataError && (
            <Notice role="alert">
              {dataError}{' '}
              <button
                type="button"
                onClick={retry}
                className={`cursor-pointer rounded-sm font-bold text-text-primary underline underline-offset-4 ${FOCUS_RING}`}
              >
                Try again
              </button>
            </Notice>
          )}
          {!mapReady && (
            <p className="text-balance text-small text-text-secondary lg:hidden">
              The map couldn’t load, so here’s the list instead. <InlineButton onClick={retryMap}>Try again</InlineButton>
            </p>
          )}
          {emptyNotice && <Notice>{emptyNotice}</Notice>}

          {/* The list: always on desktop, and on phones when it's showing. */}
          <div className={`flex-col gap-3 ${phoneList ? 'flex' : 'hidden lg:flex'} ${swapFade}`}>
            {visibleCaches.length > 0 && (
              <p className="text-label text-text-secondary">
                {countText(visibleCaches.length, activeFilter, Boolean(search.trim()))}
              </p>
            )}
            {authError && (
              <p className="text-small text-text-secondary">
                We couldn’t check whether you’re logged in, so your finds aren’t shown.
              </p>
            )}
            {/* data-map-results: Enter in the header search moves to the first card. */}
            <ol data-map-results className="flex flex-col gap-3">
              {visibleCaches.map((cache) => {
                const found = foundIds.includes(cache.id)
                // A card selects its pin on the desktop map. Everywhere else
                // (the phone list, no map, no coordinates) it opens the cache.
                const selects = mapReady && isDesktop && Boolean(cacheCoordinates(cache))
                return (
                  <li key={cache.id} id={`map-card-${cache.id}`}>
                    <CacheCard
                      title={cache.title}
                      location={placeName(cache.location_name)}
                      difficulty={cache.difficulty}
                      image={cachePhotoUrl(cache.image, { thumb: true })}
                      rating={ratingFor(cache.id)}
                      distance={distanceFor(cache)}
                      corner={favoriteButtonFor(cache)}
                      found={found}
                      selected={selects && cache.id === selectedCache?.id}
                      {...(selects ? { onClick: () => selectFromList(cache) } : { to: `/caches/${cache.id}` })}
                    />
                  </li>
                )
              })}
            </ol>
          </div>
        </div>

        {/* The map, with the phone card under it. On phones showing the
            list, this is left out; on desktop it fills the whole area under
            the panel and the filter bar, and without a map it says why. */}
        <section
          aria-label="Map of caches"
          className={`min-w-0 flex-1 flex-col bg-bg-subtle ${phoneList ? 'hidden lg:flex' : 'flex'} ${swapFade} lg:absolute lg:inset-0`}
        >
          <div className="relative min-h-0 flex-1">
            {mapReady ? (
              // One finger drags and the scroll wheel zooms (the map is the
              // whole page here, so it can have every gesture).
              <BaseMap
                key={mapAttempt}
                ref={mapRef}
                initialViewState={{
                  longitude: near?.lng ?? CAMPUS_CENTER.lng,
                  latitude: near?.lat ?? CAMPUS_CENTER.lat,
                  zoom: near ? CLOSE_ZOOM : CAMPUS_ZOOM,
                  // Desktop starts with campus in the middle of the part
                  // beside the panel.
                  padding: isDesktop ? PANEL_PADDING : NO_PADDING,
                }}
                minZoom={MIN_ZOOM}
                maxZoom={MAX_ZOOM}
                // Phones and tablets: the credits go bottom-left, away from
                // the map buttons on the right (index.css keeps them clear).
                attributionPosition={isDesktop ? 'bottom-right' : 'bottom-left'}
                onLoad={() => setMapLoaded(true)}
                onClick={closeFromMap}
                onFail={() => {
                  setMapLoaded(false)
                  setMapFailed(true)
                }}
              >
                {near && <PlaceMarker place={near} />}
                {visibleCaches.map((cache) => {
                  const position = cacheCoordinates(cache)
                  if (!position) return null
                  const found = foundIds.includes(cache.id)
                  return (
                    <CachePinMarker
                      key={cache.id}
                      cache={cache}
                      position={position}
                      found={found}
                      selected={cache.id === selectedCache?.id}
                      signedIn={signedIn}
                      inTabOrder={!isDesktop}
                      onSelect={() => selectFromPin(cache)}
                    />
                  )
                })}
                {myLocation.position && <PositionMarker position={myLocation.position} />}
                {selectedCache && selectedPosition && (
                  <PinPopup
                    key={selectedCache.id}
                    cache={selectedCache}
                    rating={ratingFor(selectedCache.id)}
                    save={favoriteButtonFor(selectedCache)}
                    position={selectedPosition}
                    distance={distanceFor(selectedCache)}
                    found={foundIds.includes(selectedCache.id)}
                    signedIn={signedIn}
                    topInset={filterBarBottom}
                    onClose={closeSelection}
                  />
                )}
              </BaseMap>
            ) : (
              // Desktop: centred in the part beside the panel.
              <div className="flex size-full items-center justify-center p-6 lg:pl-110">
                <div className="max-w-sm text-center">
                  <p className="text-body-strong text-text-primary">The map couldn’t load</p>
                  <p className="mt-1 text-balance text-small text-text-secondary">
                    Check your connection, then <InlineButton onClick={retryMap}>try again</InlineButton>. You can
                    still pick a cache from the list.
                  </p>
                </div>
              </div>
            )}

            {mapReady && (
              <MapControls
                locationStatus={myLocation.status}
                onLocate={showMyLocation}
                onCampus={backToCampus}
                onZoom={zoom}
              />
            )}
          </div>

          {/* Phones, nothing picked: the bar that opens the list. */}
          {mapReady && !selectedCache && !isDesktop && visibleCaches.length > 0 && (
            <ListBar
              count={visibleCaches.length}
              filter={activeFilter}
              searching={Boolean(search.trim())}
              sortedBy={sortedBy}
              onOpen={() => {
                setSwapped(true)
                setPhoneView('list')
              }}
            />
          )}
          {mapReady && selectedCache && (
            <SelectedCacheCard
              cache={selectedCache}
              rating={ratingFor(selectedCache.id)}
              save={favoriteButtonFor(selectedCache)}
              found={foundIds.includes(selectedCache.id)}
              signedIn={signedIn}
              distance={distanceFor(selectedCache)}
              onClose={closeSelection}
            />
          )}
        </section>
      </main>

      {/* Read out to screen readers: only when something stops working. */}
      <span className="sr-only" aria-live="polite">
        {liveMessage}
      </span>
      {/* How many caches match a search, read out once typing pauses. */}
      <span className="sr-only" aria-live="polite">
        {searchAnnouncement}
      </span>
    </div>
  )
}

export default MapPage

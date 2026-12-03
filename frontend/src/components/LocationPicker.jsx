import { Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Marker } from 'react-map-gl/maplibre'
import { moveTo, zoomStep } from '../lib/mapMotion.js'
import BaseMap from './BaseMap.jsx'
import { FOCUS_RING } from './focusRing.js'
import { ZOOM_BUTTON, ZOOM_GROUP } from './mapButton.js'
import MapPin from './MapPin.jsx'

// "Where is it?" on Hide a cache and Edit cache: a map with the cache's pin.
// Drag the pin, tap the map, or focus the pin and use the arrow keys to move
// it; onChange gets the new { lat, lng }. The location only lives in the
// form until it's saved. The same map as the map page (BaseMap.jsx).
//
// Keyboard: with no pin yet, the first Tab stop is "Put the pin in the
// middle of the map" (hidden until it's focused, like a skip link), which
// places the pin where the map is centred and moves focus to it; then the
// arrow keys move it. A screen reader hears each step ("Pin placed…",
// "Moved north") from a polite live region.
//
// It sits in the middle of a page that scrolls, so on a phone one finger
// scrolls the page and two fingers move the map, and on a computer the
// scroll wheel only zooms with Ctrl (or ⌘) held ("cooperative gestures";
// the map says so when someone tries). A tap or click still places the pin.
//
// onFail runs if the map can't load, so the form can show its no-map frame.
// className sets the size and corners, e.g. "h-[180px] lg:h-[360px]".

const CAMPUS_CENTER = { lat: 42.3398, lng: -71.0892 }
const START_ZOOM = 17
const MIN_ZOOM = 12
const MAX_ZOOM = 19
// How far one arrow key press moves the pin, in screen pixels (with Shift
// held, further).
const KEY_STEP_PX = 8
const KEY_BIG_STEP_PX = 40
const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }
// What screen readers hear for each arrow (the map is always north-up).
const DIRECTIONS = { ArrowUp: 'north', ArrowDown: 'south', ArrowLeft: 'west', ArrowRight: 'east' }

function LocationPicker({ position, onChange, onFail, className = '' }) {
  const mapRef = useRef(null)
  const hintId = useId()
  const hasPin = Number.isFinite(position?.lat) && Number.isFinite(position?.lng)
  // The latest pin and onChange, for the arrow keys (set up once below).
  const latest = useRef({ position, onChange })
  useEffect(() => {
    latest.current = { position, onChange }
  })
  // What the live region says. The same words twice in a row (two presses
  // of the same arrow) aren't read again, so every other message ends in
  // an invisible no-break space to make it new.
  const [announcement, setAnnouncement] = useState('')
  const announceCount = useRef(0)
  const announce = useCallback((text) => {
    announceCount.current += 1
    setAnnouncement(announceCount.current % 2 ? text : `${text}\u00a0`)
  }, [])
  // Set when the pin was placed from the keyboard, so it takes focus as it
  // appears.
  const focusPinNext = useRef(false)

  // Arrow keys on the focused pin move it. The map also listens for arrow
  // keys (to pan) with a plain browser listener, so this one is plain too
  // and stops the key before the map sees it. (A ref callback: it runs when
  // the pin appears, which is after the map has loaded.)
  const pinRef = useCallback((pin) => {
    if (!pin) return
    if (focusPinNext.current) {
      focusPinNext.current = false
      pin.focus({ preventScroll: true })
    }
    const onKeyDown = (event) => {
      const direction = ARROWS[event.key]
      const map = mapRef.current
      const { position: current, onChange: change } = latest.current
      if (!direction || !map || !current) return
      event.preventDefault()
      event.stopPropagation()
      const step = event.shiftKey ? KEY_BIG_STEP_PX : KEY_STEP_PX
      const point = map.project([current.lng, current.lat])
      const next = map.unproject([point.x + direction[0] * step, point.y + direction[1] * step])
      change({ lat: next.lat, lng: next.lng })
      announce(`Moved ${DIRECTIONS[event.key]}`)
    }
    pin.addEventListener('keydown', onKeyDown)
    return () => pin.removeEventListener('keydown', onKeyDown)
  }, [announce])

  // "Put the pin in the middle of the map": the keyboard's way to place the
  // first pin.
  function placeInMiddle() {
    const map = mapRef.current
    if (!map) return
    const center = map.getCenter()
    focusPinNext.current = true
    onChange({ lat: center.lat, lng: center.lng })
    announce('Pin placed. Use the arrow keys to move it.')
  }

  // When the pin moves somewhere off the map (e.g. "Use my current
  // location"), bring the map to it, easing like the map page's camera
  // (lib/mapMotion.js). Moving the pin by hand never moves the map.
  const lat = hasPin ? position.lat : null
  const lng = hasPin ? position.lng : null
  useEffect(() => {
    const map = mapRef.current
    if (!map || lat === null || map.getBounds().contains([lng, lat])) return
    moveTo(map, { lat, lng })
  }, [lat, lng])

  function zoom(step) {
    if (mapRef.current) zoomStep(mapRef.current, step, MIN_ZOOM, MAX_ZOOM)
  }

  return (
    <div className={`relative bg-bg-subtle ${className}`}>
      {/* Keyboard only: hidden until Tab reaches it, then shown in the top
          corner as a white button. Only while there's no pin yet. It comes
          before the map, so it's the first thing Tab reaches. */}
      {!hasPin && (
        <button
          type="button"
          onClick={placeInMiddle}
          className={`absolute left-2 top-2 z-10 flex min-h-12 max-w-[calc(100%-4.5rem)] cursor-pointer items-center rounded-lg bg-bg-surface px-3 py-2 text-left text-label text-text-primary not-focus:sr-only lg:min-h-10 ${FOCUS_RING}`}
        >
          Put the pin in the middle of the map
        </button>
      )}

      <BaseMap
        ref={mapRef}
        // The starting view only, so the map doesn't jump each time the pin
        // moves.
        initialViewState={{
          longitude: hasPin ? position.lng : CAMPUS_CENTER.lng,
          latitude: hasPin ? position.lat : CAMPUS_CENTER.lat,
          zoom: START_ZOOM,
        }}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        cooperativeGestures
        // The picker is small, so the credits start folded into the (i).
        foldCredits
        onFail={onFail}
        onClick={(event) => {
          // A click on the pin itself (or the end of dragging it) isn't a
          // new spot.
          if (event.originalEvent.target?.closest?.('[data-picker-pin]')) return
          onChange({ lat: event.lngLat.lat, lng: event.lngLat.lng })
        }}
      >
        {hasPin && (
          <Marker
            longitude={position.lng}
            latitude={position.lat}
            anchor="center"
            draggable
            onDragEnd={(event) => onChange({ lat: event.lngLat.lat, lng: event.lngLat.lng })}
          >
            {/* A 48px handle around the 28px pin, so it's easy to grab. */}
            <button
              ref={pinRef}
              type="button"
              data-picker-pin
              aria-label="Cache pin"
              aria-describedby={hintId}
              className={`flex size-12 cursor-grab items-center justify-center rounded-full active:cursor-grabbing ${FOCUS_RING}`}
            >
              <MapPin hoverable />
            </button>
          </Marker>
        )}
      </BaseMap>

      <div className={`${ZOOM_GROUP} absolute right-2 top-2`}>
        <button type="button" aria-label="Zoom in" onClick={() => zoom(1)} className={ZOOM_BUTTON}>
          <Plus aria-hidden="true" size={18} />
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => zoom(-1)} className={ZOOM_BUTTON}>
          <Minus aria-hidden="true" size={18} />
        </button>
      </div>

      {/* What to do, on the map ("Tap" on touch screens, "Click" with a
          mouse or trackpad), in the bottom-left corner, clear of the zoom
          buttons at the top and the credits' (i) at the bottom right (10px
          in, 28px wide). Screen readers get the keyboard version. */}
      <p
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2 left-2 max-w-[calc(100%-3.5rem)] rounded-lg bg-bg-surface px-2 py-1 text-small text-text-primary"
      >
        {hasPin ? 'Drag the pin, or ' : ''}
        <span className="pointer-fine:hidden">{hasPin ? 'tap' : 'Tap'}</span>
        <span className="hidden pointer-fine:inline">{hasPin ? 'click' : 'Click'}</span>
        {hasPin ? ' the map to move it' : ' the map to place the pin'}
      </p>
      <p id={hintId} className="sr-only">
        Use the arrow keys to move the pin. Hold Shift to move it further.
      </p>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  )
}

export default LocationPicker

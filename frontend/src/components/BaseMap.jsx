import 'maplibre-gl/dist/maplibre-gl.css'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { useEffect, useRef, useState } from 'react'
import { AttributionControl, Map as MapLibreMap } from 'react-map-gl/maplibre'
import { loadMapStyle } from '../lib/mapStyle.js'

// The map every page uses: MapLibre (a free, open-source map library) drawing
// OpenFreeMap's street map in HuskyCache's colours (lib/mapStyle.js). The
// map page, the cache page's mini map and the Hide a cache / Edit cache pin
// picker all use this, so they look the same and fail the same way.
//
// It uses react-map-gl's MapLibre version, so the map is a React component
// and pins are its children (<Marker>). ref gives the page the map itself,
// for moving it from buttons (mapRef.current.easeTo(…)).
//
// Every map stays north-up and flat (no rotating or tilting), like the old
// Google maps, so "up" on the screen is always north.
//
// The credits (OpenFreeMap, OpenMapTiles, OpenStreetMap) are required and
// stay visible: as a small (i) button on narrow maps that opens them, or
// written out (compact={false}, e.g. on the mini map, which can't be
// pressed).
//
// onFail runs once if the map can't be shown: the style couldn't be
// fetched, the browser can't draw maps (no WebGL), or the map tiles all fail
// (offline, say). The page then shows its "the map couldn't load" state.
//
// Every other prop goes to react-map-gl's <Map> (initialViewState,
// interactive, cooperativeGestures, onClick, …).

// MapLibre itself, loaded the first time a page shows a map (it's big, so
// pages without one don't wait for it). It draws the map in a background
// "worker" script; Vite's ?url import gives that file's address, since
// MapLibre can't find it by itself once Vite has bundled the app. Like the
// style, it's loaded once per visit and shared by every map; a failed load
// (offline, say) is forgotten, so "Try again" loads it again.
let mapLibPromise = null
function loadMapLib() {
  if (!mapLibPromise) {
    mapLibPromise = import('maplibre-gl').then((maplibre) => {
      maplibre.setWorkerUrl(maplibreWorkerUrl)
      return maplibre
    })
    mapLibPromise.catch(() => {
      mapLibPromise = null
    })
  }
  return mapLibPromise
}

// Tile errors before any tile has loaded means the map data isn't reaching
// us. A few are allowed, so one bad tile doesn't hide a working map.
const TILE_ERRORS_BEFORE_FAILING = 3

function BaseMap({ ref, onFail, onLoad, compact, children, ...mapProps }) {
  const [style, setStyle] = useState(null)
  const tilesLoaded = useRef(false)
  const tileErrors = useRef(0)
  const failedRef = useRef(false)
  // The latest onFail, so the effects below don't re-run when it changes.
  const onFailRef = useRef(onFail)
  useEffect(() => {
    onFailRef.current = onFail
  })

  function fail() {
    if (failedRef.current) return
    failedRef.current = true
    onFailRef.current?.()
  }

  // Fetch the style and MapLibre at the same time (both once per visit;
  // later maps reuse them). They used to load one after the other, which
  // made the first map wait for both in turn. The map is drawn once both
  // have arrived.
  useEffect(() => {
    let active = true
    const lib = loadMapLib()
    loadMapStyle()
      .then((loaded) => {
        if (active) setStyle(loaded)
      })
      .catch(() => {
        if (active) fail()
      })
    lib.catch(() => {
      if (active) fail()
    })
    return () => {
      active = false
    }
  }, [])

  // Until the style arrives, the map's space just shows its background.
  if (!style) return null

  return (
    <MapLibreMap
      ref={ref}
      mapLib={loadMapLib()}
      mapStyle={style}
      attributionControl={false}
      dragRotate={false}
      pitchWithRotate={false}
      touchPitch={false}
      maxPitch={0}
      onLoad={(event) => {
        // Two-finger twists and Shift + arrow keys would rotate the map.
        event.target.touchZoomRotate.disableRotation()
        event.target.keyboard.disableRotation()
        onLoad?.(event)
      }}
      onSourceData={(event) => {
        if (event.tile) tilesLoaded.current = true
      }}
      onError={(event) => {
        // No map at all (e.g. the browser can't draw it).
        if (!event.target) fail()
        // The map data isn't loading.
        else if (event.sourceId && !tilesLoaded.current && ++tileErrors.current >= TILE_ERRORS_BEFORE_FAILING) fail()
      }}
      {...mapProps}
    >
      <AttributionControl position="bottom-right" compact={compact} />
      {children}
    </MapLibreMap>
  )
}

export default BaseMap

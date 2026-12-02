import { useState } from 'react'
import BaseMap from '../../components/BaseMap.jsx'
import MapPin from '../../components/MapPin.jsx'
import { cacheCoordinates } from './coords.js'

// A small, still map of where the cache is, shown in the photo's place when
// the cache has no photo. The same map as the map page (components/BaseMap).
// It's a picture, not a control: it can't be dragged, zoomed or tabbed into
// (interactive off, and inert), and screen readers skip it, since the
// location is written just below and "Get directions" is the thing to press.
// The map's credits are written out in its corner (they must stay visible,
// and the (i) button that would show them can't be pressed here).
//
// While the map loads (usually under a second, longer on a slow
// connection), the frame shows its plain Subtle fill with the cache's pin
// already in the middle, so it never looks empty or broken. The map then
// fades in under the pin (200ms, the shared ease-out). The map can't move,
// so the cache's spot is always the middle of the frame, and the pin is
// simply drawn there rather than placed on the map.
//
// The page only shows this when the cache has coordinates; if the map
// can't load (offline, say), onFail lets the page fall back to the empty
// photo frame.

function CacheMiniMap({ cache, found, onFail }) {
  const [drawn, setDrawn] = useState(false)
  const position = cacheCoordinates(cache)
  if (!position) return null

  return (
    <div
      aria-hidden="true"
      inert
      className="relative h-[180px] w-full overflow-hidden rounded-2xl bg-bg-subtle lg:h-[400px]"
    >
      <div className={`size-full transition-opacity duration-200 ease-out ${drawn ? 'opacity-100' : 'opacity-0'}`}>
        <BaseMap
          initialViewState={{ longitude: position.lng, latitude: position.lat, zoom: 17 }}
          interactive={false}
          compact={false}
          onLoad={() => setDrawn(true)}
          onFail={onFail}
        />
      </div>
      <MapPin found={found} className="absolute left-1/2 top-1/2 -translate-1/2" />
    </div>
  )
}

export default CacheMiniMap

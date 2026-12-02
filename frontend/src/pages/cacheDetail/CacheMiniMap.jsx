import { Marker } from 'react-map-gl/maplibre'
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
// The page only shows this when the cache has coordinates; if the map
// can't load (offline, say), onFail lets the page fall back to the empty
// photo frame.

function CacheMiniMap({ cache, found, onFail }) {
  const position = cacheCoordinates(cache)
  if (!position) return null

  return (
    <div aria-hidden="true" inert className="h-[180px] w-full overflow-hidden rounded-2xl bg-bg-subtle lg:h-[400px]">
      <BaseMap
        initialViewState={{ longitude: position.lng, latitude: position.lat, zoom: 17 }}
        interactive={false}
        compact={false}
        onFail={onFail}
      >
        <Marker longitude={position.lng} latitude={position.lat} anchor="center">
          <MapPin found={found} />
        </Marker>
      </BaseMap>
    </div>
  )
}

export default CacheMiniMap

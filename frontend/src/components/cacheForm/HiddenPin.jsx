import { contourRing } from '../../pages/cacheDetail/contours.js'
import MapPin from '../MapPin.jsx'

// Rings for the success screen's pin, worked out once: the cache page's
// contour backdrop, so the new cache looks like a fresh spot on the map.
const SUCCESS_RINGS = Array.from({ length: 12 }, (_, i) => contourRing(0, 0, 34 + i * 30, 2.2 + i * 0.13))

// The new cache's red pin ("still out there to find") at the top of
// contour rings, like the found pin on "Find logged!", for "Cache hidden!"
// once a cache is placed (Place your cache). The rings are decoration:
// still, faded out just below the pin so no line runs behind the text, and
// gone with Increase Contrast. The pin grows in from 90% (250ms); with
// reduced motion it only fades.
function HiddenPin() {
  return (
    <span aria-hidden="true" className="relative isolate flex size-24 items-center justify-center">
      <svg
        viewBox="-600 -400 1200 800"
        className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[800px] w-[1200px] -translate-x-1/2 -translate-y-1/2 text-border-subtle [mask-composite:intersect] [mask-image:radial-gradient(closest-side,black_25%,transparent_75%),linear-gradient(to_bottom,black_38%,transparent_56%)] contrast-more:hidden"
      >
        {SUCCESS_RINGS.map((d) => (
          <path key={d} d={d} fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <span className="block transition-[opacity,scale] duration-250 ease-out starting:scale-90 starting:opacity-0 motion-reduce:starting:scale-100">
        <span className="block scale-200">
          <MapPin />
        </span>
      </span>
    </span>
  )
}

export default HiddenPin

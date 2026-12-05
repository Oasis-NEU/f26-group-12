import { Link } from 'react-router'
import CacheCard from '../../components/CacheCard.jsx'
import { FOCUS_RING } from '../../components/focusRing.js'
import { cachePhotoUrl } from '../../lib/cachePhoto.js'
import { hiddenByParts } from '../../lib/cacheExtras.js'
import { placeName } from '../../lib/cacheSearch.js'
import { personPath } from '../../lib/person.js'

// The two extras under a cache's description (data from useCacheExtras):
//   HiddenBy      "Hidden by husky_hunter on Nov 30." in Small, the name in
//                 bold ink, so you know a real student put it there. The
//                 name is an underlined link to their profile, to see what
//                 else they've hidden.
//   NearbyCaches  "Nearby caches": up to 3 cards, nearest first, each with
//                 how far it is from this one ("350 m · 4 min walk"), so
//                 one find leads to the next. Only once they've loaded, and
//                 only if there are any (so nothing pops in empty).

// Arrives a moment after the page, so it fades in once (150ms, opacity
// only, so reduced motion keeps it).
const FADE_IN = 'transition-opacity duration-150 ease-out starting:opacity-0'

export function HiddenBy({ name, placedAt }) {
  const parts = hiddenByParts(name, placedAt)
  if (!parts) return null
  return (
    <p className={`text-small text-text-secondary ${FADE_IN}`}>
      {parts.before}
      {parts.name && (
        <Link
          to={personPath(parts.name)}
          className={`-my-1 wrap-anywhere rounded-sm py-1 font-bold text-text-primary underline underline-offset-4 hover:decoration-2 ${FOCUS_RING}`}
        >
          {parts.name}
        </Link>
      )}
      {parts.after}
    </p>
  )
}

export function NearbyCaches({ caches, headingId = 'nearby-heading', className = '' }) {
  if (!caches.length) return null
  return (
    <section aria-labelledby={headingId} className={`flex-col gap-3 pt-4 lg:max-w-[640px] lg:pt-6 ${FADE_IN} ${className || 'flex'}`}>
      <h2 id={headingId} className="text-heading text-text-primary">
        Nearby caches
      </h2>
      <ul role="list" className="flex flex-col gap-3">
        {caches.map((cache) => (
          <li key={cache.id}>
            <CacheCard
              to={`/caches/${cache.id}`}
              title={cache.title}
              location={placeName(cache.location_name)}
              difficulty={cache.difficulty}
              image={cachePhotoUrl(cache.image, { thumb: true })}
              rating={cache.rating}
              distance={cache.distanceText}
              found={cache.found}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}

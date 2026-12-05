import { Link, useParams } from 'react-router'
import Button from '../components/Button.jsx'
import CacheCard from '../components/CacheCard.jsx'
import { FOCUS_RING } from '../components/focusRing.js'
import ProfileAvatar from '../components/ProfileAvatar.jsx'
import SiteHeader from '../components/SiteHeader.jsx'
import { cachePhotoUrl } from '../lib/cachePhoto.js'
import { placeName } from '../lib/cacheSearch.js'
import { placesText } from '../lib/person.js'
import { isPlaceholderUsername, joinedText } from '../lib/profile.js'
import { usePerson } from '../lib/usePerson.js'

// Someone's public profile: /people/:username. It opens from a name or
// circle on the Leaderboard and from "Hidden by …" on a cache's page.
//
// What it shows is what the site already shows about them elsewhere, in one
// place: their circle (profile icon or initials), username and when they
// joined; their points, finds and caches hidden; and the caches they've
// hidden that are on the map, as the map's cards. Never which caches they've
// found or when (that's where someone was, and stays private, like the
// Journal), never their email. Data: usePerson (src/lib).
//
// Every circle here is ink on Subtle, as on the Leaderboard, yours too:
// on your own a line says this is how others see it, with "Edit your
// profile", so it shows what they see. Their caches say "Found by you" on
// the ones you've found, as on the map.
//
// Layout: the Profile page's: one column, 16px margins on phones, a centred
// 768px column on desktop, 40px below the header. Their caches are one
// column of cards on phones and two on desktop, so a card (and its photo)
// stays about as wide as on the map.
//
// Motion (DESIGN.md): the profile loads a moment after the page, so when it
// (or the error) arrives it fades in once, all together (200ms), replacing
// the loading notice. Opacity only, so reduced motion keeps it. The cards
// press and fill on hover as everywhere.

const CARD = 'rounded-2xl border border-border-subtle bg-bg-surface contrast-more:border-border-input'
const ARRIVE = 'transition-opacity duration-200 ease-out starting:opacity-0'
const TEXT_LINK = `-my-1 cursor-pointer rounded-sm py-1 font-bold text-text-primary underline underline-offset-4 hover:decoration-2 ${FOCUS_RING}`

function Notice({ children, role = 'status' }) {
  return (
    <div role={role} className={`${CARD} p-4 text-body text-text-secondary`}>
      {children}
    </div>
  )
}

// The three numbers, side by side in one white card: the number (Title)
// over what it counts (Small). Caches hidden comes first: it's usually why
// someone's here (from "Hidden by …" on a cache). A 0 steps back to Text
// Secondary, so an active hider never reads as two big zeros. All ink: on
// this page green only marks the cards of caches you've found, so someone
// else's count isn't green too. Points and finds show a dash while the
// board loads, or when their place isn't known (further down than the
// board reaches), instead of a wrong 0.
function Numbers({ standing, hidden }) {
  const known = standing !== null && standing !== undefined && standing !== 'loading'
  const cells = [
    { label: hidden === 1 ? 'cache hidden' : 'caches hidden', value: hidden },
    { label: known && standing.finds === 1 ? 'cache found' : 'caches found', value: known ? standing.finds : null },
    { label: known && standing.points === 1 ? 'point' : 'points', value: known ? standing.points : null },
  ]
  return (
    <dl className={`${CARD} grid grid-cols-3 divide-x divide-border-subtle contrast-more:divide-border-input`}>
      {cells.map((cell) => (
        // flex-col-reverse: the number shows first, while the label still
        // comes first for screen readers (<dt> before <dd>). justify-end
        // packs them to the top, so the numbers line up even when one
        // label wraps onto two lines on a narrow phone.
        <div key={cell.label} className="flex min-w-0 flex-col-reverse justify-end gap-0.5 px-3 py-3 lg:px-6 lg:py-4">
          <dt className="text-small text-text-secondary">{cell.label}</dt>
          <dd className={`text-title tabular-nums ${cell.value ? 'text-text-primary' : 'text-text-secondary'}`}>
            {cell.value ?? (
              <>
                <span aria-hidden="true">–</span>
                <span className="sr-only">{standing === 'loading' ? 'Loading' : 'Not known'}</span>
              </>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

// The line under the numbers: where they stand on the board ("#4 on the
// leaderboard.", "Not on the leaderboard yet." with no finds, or "Further
// down the leaderboard." past where it reaches), with "leaderboard" as an
// inline link there, then what points are for, so "4 caches hidden, 0
// points" doesn't read as broken. Only the second sentence while the board
// loads or when it couldn't.
function RankLine({ standing }) {
  let where = null
  if (standing !== 'loading' && standing !== undefined) {
    let before = 'Further down the '
    let after = '. '
    if (standing?.rank) before = `#${standing.rank} on the `
    else if (standing) {
      before = 'Not on the '
      after = ' yet. '
    }
    where = (
      <>
        {before}
        <Link to="/leaderboard" className={TEXT_LINK}>
          leaderboard
        </Link>
        {after}
      </>
    )
  }
  return (
    <p className="text-small text-text-secondary">
      {where}
      Points come from finds; hiding a cache doesn’t earn any.
    </p>
  )
}

function Profile({ result, standing, foundIds, isYou }) {
  const { person, caches } = result
  const places = placesText(caches, isYou)
  const joined = joinedText(person.joinedAt)
  const placeholder = isPlaceholderUsername(person.username, person.id)
  return (
    <div className={`flex flex-col gap-8 lg:gap-10 ${ARRIVE}`}>
      <section aria-labelledby="person-name" className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <ProfileAvatar
            username={person.username}
            icon={person.icon}
            placeholder={placeholder}
            iconSize={28}
            // Ink on Subtle for everyone, yours too: this is how others see
            // it (the header and your Profile page keep yours red).
            className="size-16 bg-bg-subtle text-heading text-text-primary contrast-more:inset-ring-1 contrast-more:inset-ring-border-input"
          />
          <div className="flex min-w-0 flex-col">
            <h1 id="person-name" className="wrap-anywhere text-title text-text-primary lg:text-display">
              {person.username}
            </h1>
            {joined && <p className="text-small text-text-secondary">{joined}</p>}
          </div>
        </div>
        {isYou && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-small text-text-secondary">This is how others see your profile.</p>
            <Button to="/profile" variant="secondary" icon="edit" className="max-sm:w-full">
              Edit your profile
            </Button>
          </div>
        )}
        <div className="flex flex-col gap-2">
          <Numbers standing={standing} hidden={caches.length} />
          <RankLine standing={standing} />
        </div>
      </section>

      <section aria-labelledby="person-caches" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="person-caches" className="text-heading text-text-primary">
            {isYou ? 'Caches you’ve hidden' : 'Caches they’ve hidden'}
          </h2>
          {/* Where on campus they've sent people, before the cards. */}
          {places && <p className="text-small text-text-secondary lg:text-body">{places}</p>}
        </div>
        {caches.length ? (
          <ul role="list" className="grid gap-3 lg:grid-cols-2">
            {caches.map((cache) => (
              <li key={cache.id}>
                <CacheCard
                  title={cache.title}
                  location={placeName(cache.location_name)}
                  difficulty={cache.difficulty}
                  image={cachePhotoUrl(cache.image, { thumb: true })}
                  rating={cache.rating}
                  found={foundIds.includes(cache.id)}
                  to={`/caches/${cache.id}`}
                  // Fills its grid cell, so two cards side by side (one
                  // with a photo, one without) end level.
                  className="h-full"
                />
              </li>
            ))}
          </ul>
        ) : (
          <Notice>
            {isYou ? 'You haven’t hidden any caches on the map yet.' : `${person.username} hasn’t hidden any caches on the map yet.`}
          </Notice>
        )}
      </section>
    </div>
  )
}

function PersonPage() {
  const { username = '' } = useParams()
  const page = usePerson(username)

  let title = username
  let content
  if (page.loading) {
    content = (
      <>
        <h1 className="sr-only">{username}</h1>
        <Notice>Loading the profile…</Notice>
      </>
    )
  } else if (page.error) {
    content = (
      <div className={`flex flex-col gap-4 ${ARRIVE}`}>
        <h1 className="wrap-anywhere text-title text-text-primary lg:text-display">{username}</h1>
        <Notice role="alert">
          This profile couldn’t load. Check your connection and{' '}
          <button type="button" onClick={page.retry} className={TEXT_LINK}>
            try again
          </button>
          .
        </Notice>
      </div>
    )
  } else if (!page.result) {
    title = 'Profile not found'
    content = (
      <div className={`flex flex-col items-start gap-4 ${ARRIVE}`}>
        <h1 className="text-title text-text-primary lg:text-display">No one by that name</h1>
        <p className="text-body text-text-secondary">
          The link might be old, or they’ve changed their username. A cache’s page always shows its hider’s current name, and everyone with a find is on the leaderboard.
        </p>
        <Button to="/leaderboard" variant="secondary" className="max-lg:w-full">
          See the leaderboard
        </Button>
      </div>
    )
  } else {
    title = page.result.person.username
    content = <Profile result={page.result} standing={page.standing} foundIds={page.foundIds} isYou={page.isYou} />
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg-page text-text-primary">
      <title>{`${title} · HuskyCache`}</title>
      {/* Hidden until someone presses Tab, so keyboard users can jump past the header. */}
      <a
        href="#main-content"
        className={`sr-only rounded-lg bg-bg-surface px-4 py-2 text-label text-text-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 ${FOCUS_RING}`}
      >
        Skip to content
      </a>
      <SiteHeader />
      {/* The page's own <main> (Layout leaves it out here), with the header outside it. */}
      <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        <div className="flex w-full flex-col gap-4 p-4 pb-10 lg:mx-auto lg:max-w-3xl lg:px-0 lg:pb-12 lg:pt-10">
          {content}
        </div>
      </main>
    </div>
  )
}

export default PersonPage

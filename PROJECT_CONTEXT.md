# Husky Geocaching — Project Context

Shared context for our Oasis Project Series team. Upload this to the shared Claude Project (and keep a copy in the repo) so anyone can pick up where we left off. **If you change something important, update this file.**

## What we're building

A geocaching web app for Northeastern students, starting on campus and scaling up to Boston. Students hide small items in real locations and log them on our site. Other Huskies search for them using a map and hints, log their finds, and earn points. The goal is to get students (especially people new to campus or Boston) out exploring.

We're building this through the Oasis Project Series. Most of the team is new to web development, so explanations should be step by step.

## Features (roughly in priority order)

Core:
- Add a cache with a difficulty rating (1–5)
- Map of campus/Boston showing existing caches
- Find a cache and log it (confirmed with a secret code, see Decisions)
- Cache page extras (2026-12-04): "Hidden by <username> on <date>" under the description (just "Hidden on <date>." when the hider still has the database's stand-in "user_…" name), and "Nearby caches" (the 3 nearest, with distances) after "Get directions" (on phones, after the hints instead, so the hunt comes first). No public find count (see the cache_ratings decision).
- Hints per cache (up to 3, revealed in order)
- Journal of each user's finds with difficulty and star rating, plus their points and caches found. Ratings ("Rate it" / "Change rating") and journal notes ("Add a note" / "Edit note") can be added or changed in place in the journal; only that one column is saved.
- Rate caches after finding them
- Log in and sign up with email (log in with a password, or with a 6-digit code emailed to you), on the Log in page or in a login dialog over the page you're on
- Forgot password (reset by an emailed link)
- Account menu, and people need a way to log out.
- Automatic secret codes for every cache before it's saved.
- Success screen where person hiding the cache has to see code so they can put it on the slip.
- Hiding a cache takes two steps (2026-12-03), because the printer is at home and the hiding spot isn't. Step 1, Hide a cache (`/caches/new`): name, description, difficulty, hints and the secret code (on wide screens a live preview of the slip sits beside the form), then "Get your slip" saves it off the map ("Your slip is ready": the code with a copy button, "Print the slip", "I’m at the spot now" and "Start another cache"). Step 2, Place your cache (`/caches/:cacheId/place`): the pin or "Use my current location", the place name and an optional photo, then "Put it on the map" ("Cache hidden!"). In between it waits in My caches under "Ready to place" (with "Place it", "Print slip" and "Remove from list"), and Hide a cache offers to place it ("Place it" for one, "See caches to place" for several). Edit cache can change an unplaced cache's name, description, difficulty and hints (not its spot or photo) and links to "Place it"; the cache page says it isn't on the map yet.
- Print a slip: the cache's name, its code and one line telling finders what to do (no QR code until the site is deployed)
- Page not found for unfindable pages
- My caches page (`/my-caches`): the caches you've hidden in groups: "Ready to place" (a slip but no spot yet, with "Place it" and "Print slip"; only when there are some), "On the map" and "Taken down", each cache with its place, the day it was hidden, how many people found it and its average rating. On the map: "Edit" and "Print slip", which prints the same slip as "Cache hidden!" (the code is loaded from `cache_secrets` only when it's pressed; the list never selects it). Taken down: "Edit" (where it goes back on the map) and "Remove from list", which clears it off the page with an "Undo" (it sets `caches.archived`; nothing is deleted). Removed caches sit behind a "Removed caches" toggle, each with "Put back in list".
- Profile page (`/profile`): your own account. Your profile icon (or initials), username and when you joined. Pressing your circle opens a "Profile icon" dialog: your initials or one of eight outdoor icons, shown in the header, on Profile and on the leaderboard (no photo uploads, so nothing on the public leaderboard needs checking). At the end, an Account card (like a phone's settings) with rows for your username ("Edit", in place; same rules as sign-up, and a taken name says so). An account still on the database's stand-in name (`user_` and the start of its id) is asked to choose one. Then your points (with your leaderboard place), caches found and caches hidden, each a row that opens the Leaderboard, the Journal or My caches; your last find (the cache's name links to it); with no finds yet, "Find a cache" to the map. The Account card's other rows: the email you log in with ("Change": Supabase emails a confirmation link to the new address, and with secure email change to the current one too; it changes only once confirmed, and the row shows the address it's waiting on; coming back from a link that expired or failed, the row says so in red and offers to change it again, and after the first of the two secure-change links it says to open the other one: `lib/emailLink.js`), your password ("Change", in place: your current password, checked first by logging in with it again, then the new one, at least 8 characters; saving logs out your other devices; "Forgot it? Email me a reset link" sends the usual reset email to your address), and "Log out". It opens from "Profile" in the account menu and the phone menu, and a new username or icon shows in the header straight away.
- Public profiles (`/people/:username`, 2026-12-05): tap someone on the Leaderboard, or the hider's name on a cache's page, to see their circle, username, when they joined, their points, finds and caches hidden, and the caches they've hidden that are on the map. Only what's already public elsewhere: never which caches they found or when (that's where they were), never their email. No database change (`lib/person.js`).
- Edit cache (`/caches/:cacheId/edit`), using the same form pieces as Hide a cache (`components/cacheForm/`). The secret code is shown locked, with "Print slip" (the shared slip). "Take down cache" asks first, in the page ("Take it down?"), then sets `is_active = false`; a taken-down cache has "Put it back on the map" (`is_active = true`). Caches are never deleted. With unsaved changes, closing the tab and "Cancel" ask first (header links don't yet; see decisions).
- Favorites: an ink heart on each cache card, the map's popup and phone card, and a labelled "Favorite" button on the cache page; a "Favorites" map filter. Found caches stay favorites. Stored in `saved_caches`. (A Favorites tab in the Journal comes with the Journal rebuild.)
- Landing page (`/`, the home page): a "Hide and find caches around campus" kicker, the headline and student-written intro with "Find a cache" and "Hide a cache", the Snell Library photo, "How it works" in three steps (a trail down the page on phones, across it on desktop), and a small footer for this page only (what HuskyCache is, links to Map, Hide a cache, Journal and Leaderboard, and the GitHub repo). It loads no data. No made-up stats, sample caches or cache row; no About or Contact links until those pages exist. Under the steps (2026-12-04), "Caches to find": the three newest caches on the map, with "See all N on the map"; then a dark "Hide one of your own" band with an example slip over the West Village photo.
- Street addresses and named places in the header search and the phone/tablet map's own search box (2026-12-02): picking one opens the map there (`/map?near=lat,lng&label=…`) with the nearest caches first; picking a cache still opens its page. They come from Photon, Komoot's free OpenStreetMap geocoder (see decisions for what that sends); wherever they're suggested, the box says "Addresses are looked up with Photon by Komoot · © OpenStreetMap". The phone box still filters the list as you type.
- Distances on the map (2026-12-02): with an address picked (`?near=`), or after "Show my location", every cache's list card, the desktop popup and the phone card say how far it is ("350 m · 4 min walk"), measured from the address if there is one, or else from the person. With only the person's position, the list is nearest to them first ("Nearest to you first"), with "Show newest first" to go back. The position stays in the browser (see decisions).
- Cache photos (2026-12-03): an optional photo on Hide a cache and Edit cache ("Photo (optional)", with "Add a photo", then "Change photo" and "Remove photo"). Any photo the browser can open works (JPEG, PNG, WebP, GIF; HEIC on Safari). It's shrunk on the device and saved again as two JPEGs (1600px for the cache page, 800px for cards and the Journal), which drops the photo's location data. Saving uploads it to the public `cache-photos` bucket first ("Uploading the photo…"), into the hider's own folder. Photos aren't checked or reviewed, and there's no report button (decided 2026-12-03, see decisions). Replacing or removing a photo on Edit cache deletes the old files, and "Put the old photo back" undoes a change before saving.
- Score and leaderboard: each find earns its cache's difficulty at the moment it's logged, stored on the find (`finds.points`); your points are those added up. The account menu, the Journal, "Find logged!" and the leaderboard all add up the same column, so they agree, and a hider changing the difficulty later doesn't change anyone's points. `/leaderboard` ranks everyone with a find (from the `leaderboard` database function; anyone can see it, logged in or not), highlights your own row, and says where you are ("You're #23 with 9 points.") with a button that jumps to your row. "Find logged!" (redesigned 2026-12-03) shows the points with the difficulty that earned them, then the three leaderboard rows around you (in one card), with how far you climbed ("Up from 6th", worked out from the board after the find, no new SQL) and the people you just passed. The leaderboard page (2026-12-04) opens on a top-3 podium (open places shown as open) with "How points work" beside it.

Next (as of 2026-12-03), in order. Each is its own `feature/` branch:
1. **Profile page:** done (PR #29); built on `feature/rebuild-profile-page` (no Figma sketch; it follows the cache page's look), with "Profile" in the account menu and phone menu on the same branch (the user's call, 2026-12-03).
2. **Split Hide a cache in two:** done (PR #31).
3. **"Find logged!" points redesign:** done (PR #32); built on `feature/find-logged-points` (the leaderboard slice, picked from three mockups on 2026-12-03; see Features).

Site quality (last, one or two branches):
- About us and Contact pages, linked from the landing footer (needs a contact email or form decided).
- The page title (still "f26-group-12"), a meta description and link previews (Open Graph tags).
- Splitting the code by page (one large bundle slows the landing page's first load).
- `role="list"` on styled lists (Safari stops announcing them as lists), "Forgot password?" and "Log in instead" as quiet buttons (the Links Go Places Rule), and `scrollbar-gutter: stable` site-wide.
- Edit cache keeping typed changes if the login runs out mid-edit; long place names running under the heart on cards without a photo; the List button's corner peeking past the phone search box on tablets.
- Turning on the `no-undef` lint rule, which would have caught a crash on the login code screen.

Nice-to-have:
- Log in with Google, plus "Choose a username"
- AI-generated hints from images
- Walking routes through several caches (toggle to hide found caches, or search within a radius)
- Location check as a second layer when logging finds
- Warning when someone adds a cache within ~10 m of an existing one
- Messaging between geocachers (about finds or hints)
- The QR code on a slip

Frontend goals: great design, clean and easy UI, fast.

## Tech stack

- **Frontend:** React + Vite + Tailwind
- **Database:** Supabase (Postgres), accessed from React with `@supabase/supabase-js`
- **Server-side:** Supabase Edge Functions in supabase/functions/ (Deno). No separate backend folder. None are deployed yet.
- Supabase URL and public key live in `frontend/.env.local` (copied from `frontend/.env.example`), which must stay in `.gitignore`. Share keys privately, never in the repo.
- **Routing:** React Router (`react-router` package, not `react-router-dom`)
- **Maps:** MapLibre (`maplibre-gl`, drawn through `react-map-gl/maplibre`) with OpenFreeMap's free vector street map, restyled in `frontend/src/lib/mapStyle.js`. No API key, account or card; the map's credits (OpenFreeMap, OpenMapTiles, OpenStreetMap) must stay visible. All three maps go through `components/BaseMap.jsx`.
- **Address search:** Photon (`photon.komoot.io`), a free OpenStreetMap geocoder with no key, used within its fair-use terms (`frontend/src/lib/addressSearch.js`).
- **Icons:** Lucide (`lucide-react`), matching the Lucide icons in Figma
- **Design:** Figma file "Husky Design" (ask a teammate for access). Gray layouts for every page are on the Sketches page.

## Routes

Defined in `frontend/src/App.jsx`. Every route sits inside `Layout` (`frontend/src/components/Layout.jsx`), which shows the nav bar. Page components live in `frontend/src/pages/`.

| path | page component | notes |
|---|---|---|
| `/` | `LandingPage` | home page |
| `/map` | `MapPage` | the map of caches |
| `/caches/new` | `AddCachePage` | step 1 of hiding a cache; shows "Your slip is ready" after saving |
| `/caches/:cacheId` | `CacheDetailPage` | |
| `/caches/:cacheId/log` | `LogFindPage` | shows the "Find logged!" success state after saving |
| `/caches/:cacheId/edit` | `EditCachePage` | |
| `/caches/:cacheId/place` | `PlaceCachePage` | step 2: puts a ready-to-place cache on the map; shows "Cache hidden!" after |
| `/journal` | `JournalPage` | tabs: Finds, and Favorites (`?tab=favorites`) |
| `/login` | `LoginPage` | the header's "Log in" and every emailed link (confirm, reset) come here; elsewhere, logging in opens the login dialog over the page |
| `/leaderboard` | `LeaderboardPage` | |
| `/my-caches` | `MyCachesPage` | |
| `/profile` | `ProfilePage` | your own account; signed out, the login dialog opens over it |
| `/people/:username` | `PersonPage` | someone's public profile: circle, username, joined, points, finds, caches hidden and their caches on the map (never what they found or when); from the Leaderboard and "Hidden by …" |
| `/welcome` | (redirect) | old landing page address; sends people to `/` |
| `*` | `NotFoundPage` | any URL not listed above |

There is no Messages page; messaging is on hold. Link between pages with `<Link>` / `<NavLink>` from `react-router`, not `<a>`.

## Database schema

Every table has `id` (primary key) and `created_at` (`timestamptz`, default `now()`). `caches`, `hints`, and `profiles` use `uuid` ids; `finds` and `messages` currently use `int8` ids, which works fine.

The SQL copy of the schema lives at `supabase/schema.sql`. Update it whenever a table changes.

### `profiles` (one row per user)
| column | type | notes |
|---|---|---|
| id | uuid | PK, FK → `auth.users.id` (on delete cascade), no default |
| username | text | unique, required, not blank, at most 30 characters (`username_length` check) |
| avatar_url | text | optional; not used, and the site can't change it |
| avatar_icon | text | optional: the profile icon picked on Profile, one of `paw`, `compass`, `tree`, `tent`, `mountain`, `leaf`, `bird`, `binoculars` (`avatar_icon_choice` check; must match `PROFILE_ICON_IDS` in `frontend/src/lib/profileIcon.js`); null means initials. Added by `supabase/changes/2026-12-04_profile-icons.sql` (applied 2026-12-04) |

A profile is created automatically on signup by the `on_auth_user_created` trigger (function `handle_new_user`). It uses the `username` passed in `signUp({ options: { data: { username } } })`, or a placeholder like `user_1a2b3c4d`. The frontend never inserts profiles itself.

### `caches`
| column | type | notes |
|---|---|---|
| title | text | required, 1–80 characters |
| description | text | optional, up to 500 characters |
| latitude / longitude | float8 | must be real coordinates (−90 to 90, −180 to 180). Empty only while the cache isn't placed (`placed_has_spot` CHECK) |
| location_name | text | optional, e.g. "near Snell Library", up to 80 characters |
| difficulty | int2 | required, default 1, check 1–5 |
| image | text | optional. A photo's path in the `cache-photos` bucket, `<user id>/<photo id>.jpg` (its small copy is `<photo id>-thumb.jpg` beside it), or a photo that ships with the site (`/assets/krentzman-quad.jpeg`). Never a link: a CHECK allows only those two shapes, and a trigger (`caches_image_check`) only allows a new photo that's in the hider's own folder and really in the bucket. `frontend/src/lib/cachePhoto.js` turns it into a link (`cachePhotoUrl`). |
| is_active | bool | default true; set false instead of deleting |
| archived | bool | default false. True = its hider removed it from their My caches list. Only for taken-down caches: a trigger (`caches_keep_active_listed`) sets it back to false whenever `is_active` is true, so putting a cache back on the map also puts it back in the list. Nothing else reads it. Added by `supabase/changes/2026-12-03_my-caches-remove-from-list.sql`. |
| placed_at | timestamptz | when it was put on the map; default `now()`. Null = "Ready to place": saved by `start_cache` with its slip but no spot. A cache that isn't placed can never be on the map (`unplaced_not_on_map` CHECK: `is_active` must be false). Added by `supabase/changes/2026-12-03_split-hide-cache.sql`, which set it to `created_at` for every cache that existed. |
| created_by | uuid | FK → `profiles.id`, nullable, default `auth.uid()`, on delete **set null** |

New caches are created only through the `start_cache` (the site uses this) or `create_cache` database functions (see "Database functions" below), never with a direct insert. The length and coordinate limits are database CHECKs added `NOT VALID` (2026-12-02): every new or changed row must follow them; rows saved before then weren't checked.

### `cache_secrets` (creator-only)
| column | type | notes |
|---|---|---|
| cache_id | uuid | FK → `caches.id`, unique, on delete cascade |
| secret_code | text | required; check: 6 characters from `A–Z` and `2–9`, never 0, O, 1, I, or L |

The code hidden inside the physical cache. Only the cache's creator can read it. Finders never see it: `log_find` checks it inside the database.

### `hints`
| column | type | notes |
|---|---|---|
| cache_id | uuid | FK → `caches.id`, on delete cascade |
| hint_order | int2 | 1–3, no default |
| hint_text | text | required, 1–200 characters |
| is_ai_generated | bool | default false |

Unique constraint `one_hint_per_order` on (`cache_id`, `hint_order`): each cache has at most one hint 1, one hint 2, and one hint 3.

### `finds` (journal, ratings, and scoring)
| column | type | notes |
|---|---|---|
| cache_id | uuid | FK → `caches.id`, on delete cascade |
| finder_id | uuid | FK → `profiles.id`, on delete cascade |
| points | int2 | required, 1–5: the cache's difficulty when it was logged (set by `log_find`; finders can't change it) |
| rating | int2 | optional, 1–5 |
| journal_note | text | optional, up to 500 characters |
| photo | text | optional |

Unique constraint `one_find_per_person` on (`cache_id`, `finder_id`): a person can only log each cache once, but many people can find the same cache.

### `find_attempts` (locked)
| column | type | notes |
|---|---|---|
| finder_id | uuid | FK → `profiles.id`, on delete cascade |
| cache_id | uuid | FK → `caches.id`, on delete cascade |

One row per wrong code, so `log_find` can allow only 10 per person per cache per hour. Nobody can read or change it (RLS on, no policies, no grants); only `log_find` uses it, and it forgets rows after a day.

### Storage: `cache-photos` bucket
Public (anyone can view the photos), JPEG only, at most 2 MB a file. Logged-in people can upload only into their own folder, only with the site's file names (`<photo id>.jpg`, `<photo id>-thumb.jpg`), and never over an existing file. They can see and delete the files in their own folder (Edit cache deletes a photo it replaced). Set up by `supabase/changes/2026-12-03_cache-photos.sql` and `2026-12-03_cache-photos-no-check.sql`.

### `saved_caches` (favourites)
| column | type | notes |
|---|---|---|
| user_id | uuid | FK → `profiles.id`, on delete cascade, default `auth.uid()` (the app never sends it) |
| cache_id | uuid | FK → `caches.id`, on delete cascade |

Unique constraint `one_save_per_person` on (`user_id`, `cache_id`). Each person sees, adds and removes only their own saves, and can only save caches they can see. Unsaving deletes the row.

### `messages`
| column | type | notes |
|---|---|---|
| sender_id | uuid | FK → `profiles.id`, on delete cascade |
| receiver_id | uuid | FK → `profiles.id`, on delete cascade |
| cache_id | uuid | FK → `caches.id`, nullable, on delete set null |
| content | text | required |

Realtime is enabled on `messages` only.

### Database functions (call with `supabase.rpc(...)`)
All of them except `cache_ratings` and `leaderboard` need a logged-in user; those two work for everyone. The changes from 2026-12-02 (`finds.points`, `my_cache_stats`, `update_cache`, the new `log_find` answer, the limits) are in `supabase/changes/2026-12-02_data-fixes.sql`.

| function | what it does | returns |
|---|---|---|
| `generate_secret_code()` | a fresh random code, for the "New code" button | `'K7MQ2X'` |
| `create_cache(p_title, p_latitude, p_longitude, p_difficulty, p_description, p_location_name, p_image, p_hints, p_secret_code)` | saves the cache, up to 3 hints (array of text, blanks skipped), and its code in one step. `p_secret_code` is optional (random if left out). At most 10 new caches per person per day ("You can hide up to 10 caches a day. Try again tomorrow."). `p_image`: an uploaded photo's path (`uploadPhoto` in `lib/cachePhoto.js`), or left out. | `{ cache_id, secret_code }` |
| `start_cache(p_title, p_difficulty, p_description, p_hints, p_secret_code)` | step 1 of hiding a cache: saves it with its hints and code, with no spot and off the map (`placed_at` null, `is_active` false). Shares `create_cache`'s 10-a-day limit. | `{ cache_id, secret_code }` |
| `place_cache(p_cache_id, p_latitude, p_longitude, p_location_name, p_image)` | step 2: gives one of your own unplaced caches its spot (and place name and photo) and puts it on the map. Works once per cache ("Nothing was placed." otherwise); moving it later is Edit cache's job. | nothing |
| `log_find(p_cache_id, p_secret_code, p_rating, p_journal_note, p_photo)` | checks the code, then saves the find with its points. Codes are case-insensitive. 10 wrong codes per person per cache per hour, then it's locked until the oldest is an hour old. | `{ status: 'found', find_id, points }`, `{ status: 'wrong-code', tries_left }` or `{ status: 'too-many-tries', retry_at }` |
| `my_cache_stats()` | for each of your own caches (taken-down ones too): how many people found it and its average rating. Totals only, never who. For My caches. | rows of `{ cache_id, find_count, average_rating, rating_count }` |
| `update_cache(p_cache_id, p_title, p_latitude, p_longitude, p_difficulty, p_description, p_location_name, p_hints, p_change_image, p_image)` | Edit cache's save: the cache's details, photo and hints (replaced; up to 3, blanks skipped) all or nothing. The photo only changes when `p_change_image` is true (to `p_image`, an uploaded photo's path; null removes it). Runs with your own permissions, so only on your own cache; raises "Nothing was saved." otherwise. Doesn't touch the code or `is_active`. Photo arguments added in `supabase/changes/2026-12-03_cache-photos.sql`. | nothing |
| `cache_ratings(p_cache_ids)` | each active cache's average rating (one decimal, `null` if unrated) and number of ratings. Totals only, never who rated what or how many found it. Leave `p_cache_ids` out for every cache. | rows of `{ cache_id, average_rating, rating_count }` |
| `leaderboard(p_limit)` | everyone with at least one find, ranked by points (their finds' `points` added up; taken-down caches still count). Ties share a rank (1, 2, 2, 4). The top `p_limit` people (default 50, at most 100; on equal points, whoever reached that score first makes the list, then username), with `in_top` true, plus your own row last (`in_top` false) if you're logged in and outside the top. No user ids: `is_me` marks your row. Never says which caches anyone found, or when. Added in `supabase/changes/2026-11-27_leaderboard.sql`; adds up `finds.points` since 2026-12-02; returns each person's `avatar_icon` too since `2026-12-04_profile-icons.sql` (applied 2026-12-04). | rows of `{ rank, username, points, finds, is_me, in_top, avatar_icon }` |

`log_find` errors have friendly messages you can show directly with `error.message`: already logged ("You've already logged this cache!"), inactive cache, or trying to log a cache you hid yourself. A wrong code isn't an error (an error would undo saving the wrong try); it comes back as a status, and `lib/logFind.js` turns it into one for the page.

### Calculated, not stored
- **Number of caches:** count rows in `caches`
- **A user's journal / found list:** rows in `finds` for that user
- **Score / leaderboard:** sum of `finds.points` for a user's finds (each find stores the points it earned; the `leaderboard` function adds them up for everyone)

## Key decisions

- **Finds are confirmed with a secret code.** Whoever hides a cache puts a code (or QR code) inside it. The finder enters or scans it to log the find. This proves they actually opened the cache. A GPS location check may be added later as a second layer.
- **Finders leave the item in place** for the next person. A cache isn't "used up" when found; "found" is tracked per user in `finds`.
- **Caches are never deleted.** If a creator deletes their account, their caches stay up (`created_by` becomes null). To take a cache down, set `is_active = false`.
- **We don't store users' locations.** If we add a location check, it runs in the browser only and nothing gets saved (the "collect less" rule from the data ethics session).
- **No real personal data until security is in place.** Use fake test accounts and test caches for now.
- **The landing page is the home page** ("/"). The map is at /map, and the old /welcome address redirects to "/".
- **Secret codes are generated automatically:** 6 characters, uppercase, never
  0, O, 1, I, or L. The hider can swap it with "New code" before saving;
  after saving it's locked.
- **Wrong codes show an inline error** under the code box, not a new screen.
- **Difficulty is always bars + "Difficulty N"; ratings are always stars.**
- **Map filters (All / To find / My finds) are about the logged-in user's finds.**
  Hidden when logged out. Found caches show a checkmark.
- **Each page loads its own code (2026-12-05).** `App.jsx` loads the landing
  page with the app and every other page with `lazyPage` (`lib/lazyPage.js`,
  React's `lazy`), so the first visit downloads about a third less (574 KB
  instead of 841 KB, before gzip). Once the first page is up, the rest are
  fetched quietly while the browser is idle, so moving between pages stays
  instant. While a page's code arrives, `components/PageLoading.jsx` shows
  the header over an empty page. If a deploy has replaced the page files an
  open tab asks for, it reloads once to get the new version.
- **Success screens ("Cache hidden!", "Find logged!") are page states, not routes.**
- **Search lives in the header** (desktop) and in the address bar as
  `/map?q=…`, so it's shared with the map's own search box (phones), survives
  a reload, and carries over from other pages. As you type, the header
  suggests matching caches (open their page), places hiders named (show
  them on the map) and street addresses (open the map there, nearest caches
  first; see below). The logo is a red map pin with
  a cache box (not the old red "N" square).
- **Logging in happens in a dialog on the page you're on** (2026-11-27). The
  heart when logged out (then that cache is favorited once they've logged
  in), the in-page "Log in" buttons ("Log in to log your find", "Log in to
  see where you rank", "Log in again") and the pages that need an account
  (Hide a cache, Log a find, Journal) open one login dialog
  (`components/login/LoginDialogProvider.jsx`, mounted once in `App.jsx`)
  instead of sending people to `/login`. Those pages show a calm signed-out
  message with the dialog open over it, and carry on once they've logged in.
  The dialog and the Log in page share the same screens
  (`components/login/LoginScreens.jsx`). `/login` stays a full page: the
  header's "Log in" goes there, and the emailed links (confirm, reset, the
  code email's link) land there, then go back to the page they started on
  (`?next=`). Setting a new password is only on the page. After sign-up,
  confirming the email in another tab of the same browser logs the dialog's
  tab in too (Supabase tells every tab), so it finishes what they were doing.
- **Secret codes on My caches are loaded one at a time, on demand**
  (2026-11-28). The list query never selects `secret_code`; "Print slip"
  reads that one cache's code from `cache_secrets` (creator-only by RLS)
  when it's pressed, and prints the shared slip (`components/CacheSlip.jsx`).
- **Edit cache saves in one go with `update_cache`** (2026-12-02; it used
  to save in separate steps). It's SECURITY INVOKER, so it can only do
  what the hider could already do directly, and it raises "Nothing was
  saved." when RLS lets nothing through (RLS blocks updates silently).
- **Cache photos aren't checked or reviewed** (2026-12-03). An automatic
  check with Claude needed paid API credits, and a review queue with a
  report button was too much to build before Demo Day, so hiders' photos
  go up as they are. Anyone logged in can post a photo that everyone can
  see, so the team removes anything inappropriate by hand (Supabase →
  Storage → cache-photos, or set the cache's `image` to null). What's
  still enforced: photos are shrunk and saved again on the device (so
  their location data is dropped), they can only go in the uploader's own
  folder as JPEGs of at most 2 MB, and a cache can only use a photo from
  its own hider's folder, never a link. A check or reports can be added
  later without changing how photos are stored.
- **My caches shows find counts and average ratings from
  `my_cache_stats`** (2026-12-02). The `finds` SELECT policy is own-rows
  only, so the page can't count other people's finds itself. If the totals
  don't load, the list still shows, without them.
- **Points are stored on each find** (2026-12-02), copied from the cache's
  difficulty when it's logged, instead of read from the cache each time.
  So they don't change when a hider edits the difficulty, and finds of
  taken-down caches count everywhere (finders can't read those caches).
- **Limits against cheating and flooding** (2026-12-02): 10 wrong codes
  per person per cache per hour (codes have about 887 million
  possibilities, so this makes guessing hopeless), 10 new caches per person
  per day, and text lengths matching the forms. Sign-up stays open to any
  email (the team decided not to require a Northeastern address), so
  someone can still farm points with a second account, just slowly.
- **Leaving Edit cache with unsaved changes** (2026-11-28) asks first on
  close/reload (`beforeunload`) and on "Cancel" (in the page). In-app
  navigation (header links, Back) isn't blocked: React Router's
  `useBlocker` needs a data router (`createBrowserRouter`), and the app
  uses `<BrowserRouter>`; switching is a site-wide change for its own
  branch.
- **Taking a cache down asks first, in the page,** not with a browser
  pop-up, and can be undone: "Put it back on the map" sets `is_active`
  back to true (owners can already update `is_active`; no database change).
- **Hiding a cache is two steps, and an unplaced cache has no spot**
  (2026-12-03). Hiders fill in the details and print the slip at home,
  then drop the pin standing at the spot, so a pin isn't guessed from a
  desk. Until it's placed, the cache's latitude and longitude are empty
  and the database keeps it off the map (two CHECKs on `placed_at`), so no
  page can show it to finders by mistake. `create_cache` (one step) still
  works but the site no longer uses it. Unplaced caches show in My caches
  under "Ready to place", and one that won't be placed can be removed from
  the list there (`archived`, like taken-down ones).
- **"Remove from list" on My caches hides, never deletes** (2026-12-03).
  Old taken-down caches piled up on My caches, but caches are never
  deleted (their finds stay in journals and points), so removing one only
  sets `caches.archived`, which only My caches reads. It's for taken-down
  caches only (the database keeps any cache on the map listed), has an
  "Undo" in its place, and the "Removed caches" toggle brings any of them back.
  The Profile page still counts removed caches among the caches you've
  hidden.
- **Maps are MapLibre + OpenFreeMap, not Google Maps** (2026-12-02, team
  sign-off). Google needed an API key tied to a billing card; MapLibre is
  free and open source, and OpenFreeMap serves the map data (from
  OpenStreetMap) with no key or account. The style starts from OpenFreeMap's
  "bright" style and is toned down in code (`lib/mapStyle.js`: page-coloured
  land, white roads, sage parks, no shop or transit icons; colours in
  DESIGN.md → Map Style). `@vis.gl/react-google-maps` and the
  `VITE_GOOGLE_MAPS_API_KEY` variable are gone; delete it from your
  `.env.local` if you had it. With no key to set up, the "no map" states now
  only mean the map couldn't load (offline, or the service is down).
  "Get directions" on a cache page is still a plain Google Maps link, which
  needs no key.
- **Street addresses come from Photon, and what's typed goes to Komoot**
  (2026-12-02). The header search sends the typed text (only from 3
  characters, once typing pauses for 300ms, cancelling older requests) to
  `photon.komoot.io`, run by Komoot, within its fair-use terms. It never
  sends the person's location: results are biased toward a fixed point on
  campus and a Boston-area box. Nothing is saved. A picked address is kept
  in the map's address (`/map?near=lat,lng&label=…`), so it's the searched
  spot, never where the person is. The phone and tablet map's own search
  box sends the same, the same way. Wherever addresses are suggested (and
  while they're being looked up), a line says "Addresses are looked up with
  Photon by Komoot · © OpenStreetMap", linking to OpenStreetMap's copyright
  page. The request sends no referrer (Komoot isn't told which page it came
  from), and each search is remembered in memory for the visit (up to 50),
  so retyping it doesn't send it again.
- **The person's position never leaves the browser** (2026-12-02). "Show
  my location" gets it from the browser (`useMyLocation`) only after the
  person presses it; the map uses it for the position dot, the distances
  ("350 m · 4 min walk") and "Nearest to you first", all worked out in the
  page (`lib/distance.js`). It's never saved, sent to Supabase or anyone
  else (it's never part of the Photon search), or put in the address bar,
  so the sort order by position isn't kept on reload either. A searched
  address (`?near=`) wins over the position when both exist, since it's what
  the person asked about.
- **On desktop the map fills the page and the list floats over it**
  (2026-12-02), like AllTrails: a 400px panel 16px in from the left with its
  own scroll, and the filters in a small bar along the map's top (DESIGN.md
  → Map Page). The map's camera is told the panel covers its left side, so
  moving to a cache puts it beside the panel, not behind it. A click or tap
  on the map closes the open popup or phone card; dragging doesn't. Phones
  keep the full-screen map with the List button.
- **The maps load MapLibre and the style at the same time** (2026-12-02).
  They used to load one after the other. Measured in headless Firefox on a
  production build (cold cache, median of 5): the style and MapLibre are
  both ready about 100 to 125ms sooner, and the first map tiles arrive about
  90 to 130ms sooner. The style isn't also kept in `sessionStorage`: the
  browser already caches it for a day and it's remembered in memory between
  pages, and toning it down takes about 0.1ms. The map page doesn't re-render
  while the map is dragged (it keeps no view state), so the pins and the
  list aren't redrawn on every move. `npm run dev` is slower than the
  real site (unminified MapLibre and its worker, about 4.4MB each), so judge
  speed with `npm run build` and `npm run preview`.
- **Links go places; buttons do things.** Underlined links only inside a
  sentence, to another page. Actions, and anything on its own line, are
  buttons: Primary (one per page), Secondary, then a quiet button with no
  outline. See "The Links Go Places Rule" in DESIGN.md.

## Security

**Row Level Security (RLS) is ON for every table.** RLS means the database checks a rule ("policy") before letting the frontend read or change a row. As of 12/02 (once `2026-12-02_data-fixes.sql` is run):

| table | who can read | who can change |
|---|---|---|
| `profiles` | anyone | users change only their own username and profile icon (the only columns they can update); created only by the signup trigger |
| `caches` | anyone sees active caches; creators also see their own inactive ones (and unplaced ones) | add via `start_cache` / `create_cache` only, place via `place_cache`; creators edit their own; **nobody can delete** |
| `cache_secrets` | only the cache's creator | written only by `start_cache` / `create_cache`; locked after saving |
| `hints` | anyone who can see the cache | the cache's creator can add, edit, remove |
| `finds` | users see only their own | add via `log_find` only; users can edit rating / note / photo on their own (not `points`) |
| `find_attempts` | nobody | only `log_find` |
| storage `cache-photos` | anyone (public photos) | logged-in people upload to and delete from their own folder only; no check or review |
| `messages` | nobody yet (locked) | nobody yet |

Still to do:
- Messages policies, once messaging is built.
- Sign-up is open to any email (decided 2026-12-02), so someone can still farm points with a second account; the daily and wrong-code limits only slow it down.

Profiles: `supabase/changes/2026-12-03_profiles-grants.sql` is applied (2026-12-03). The live database had lost SELECT and UPDATE on `profiles` (not from any change file), so the Profile page couldn't load and the account menu showed no name; it restores them, with UPDATE on `username` only. `2026-12-04_profile-icons.sql` (applied 2026-12-04) adds `avatar_icon` to that UPDATE.

My caches: `supabase/changes/2026-12-03_my-caches-remove-from-list.sql` is applied (2026-12-03): `caches.archived`, its trigger and the owners' UPDATE on it.

Split Hide a cache: `supabase/changes/2026-12-03_split-hide-cache.sql` is **not applied yet**. Run it before testing `feature/split-hide-cache` for real or merging it: the site asks for `caches.placed_at` and calls `start_cache` and `place_cache`.

Cache photos: both `supabase/changes/2026-12-03_cache-photos.sql` and `2026-12-03_cache-photos-no-check.sql` are applied (2026-12-03).

Before Demo Day (Supabase dashboard and hosting):
- Authentication → Email Templates → Magic Link: include `{{ .Token }}`, so "Email me a code instead" sends a code (otherwise it sends a link).
- Custom SMTP: the built-in email only reaches team members and is heavily rate-limited.
- Redirect URLs: a wildcard such as `http://localhost:5173/**`, plus the live site's address once it's deployed.
- Deploy the site (e.g. Vercel or Netlify): add the two `VITE_` variables in the host's dashboard, and a rewrite so every path serves `index.html` (otherwise reloading `/map` gives the host's 404).
- Remove the test caches from `supabase/seed.sql` (their codes are public in this repo): `supabase/changes/2026-12-05_remove-test-caches.sql` deleted the seven of them, with their hints, codes, finds and favorites. **Applied 2026-12-05.** A one-time exception to "caches are never deleted", agreed 2026-12-05 because they're test data. Tidy up other test data like "Test Cache" too.
- Ask Northeastern about hiding containers on campus.
- Done 2026-12-02: email code length 6, minimum password length 8, `2026-12-02_data-fixes.sql` run. Leaked-password protection needs the Pro plan.

## Timeline (subject to change)

| date | goal |
|---|---|
| 10/11 | Repo set up: React, Tailwind, venv (backend) ✅ |
| 10/18 | Basic backend done (Supabase tables set up) |
| 10/25 | Improve backend, start frontend (basic UI and design) |
| 11/01 | Frontend done (polished design, easy navigation) |
| 11/08 | Test all features, place caches, make improvements |
| 11/15 | Finished; practice presentation |

Club sessions for reference: HS 4 AI Implementation (10/18), HS 5 API Development (10/25), HS 7 Auth and HS 8 Deployment (dates TBD), then Demo Day.

## Team conventions

- Track work in GitHub Projects; plan at the start of each hack session.
- When you change the Supabase schema, update `supabase/schema.sql` and this file.
- Never commit `.env`.

## Design
- Each page has a phone frame (393 wide) and a desktop frame (1440 wide) in Figma.
  Phone is the base Tailwind styles; desktop uses lg: classes.
- Notes beside frames describe states and what changes on desktop. They are
  instructions, not page content. Frames and their notes are grouped in sections;
  link the section, not just the frame.
- Colors, fonts, text styles and corners come from the Figma Foundations page and
  live as Tailwind tokens in `frontend/src/index.css` (`@theme`). Use the token
  classes (`bg-accent`, `text-text-secondary`, `text-title`), never raw hex or
  pixel font sizes. Husky red accent on soft greens and grays, green for found,
  gold for the selected pin, pink for favorited hearts, blue for keyboard focus
  (ratings are ink stars); Bricolage
  Grotesque for headings, Atkinson Hyperlegible Next for body text, JetBrains
  Mono for secret codes; 8px corners on controls, 16px on cards
  (`rounded-full` only for pins, avatars, pill tags and the header's search
  and page pills).

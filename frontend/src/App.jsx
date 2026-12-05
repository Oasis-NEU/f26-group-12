import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import Layout from './components/Layout.jsx'
import LoginDialogProvider from './components/login/LoginDialogProvider.jsx'
import PageLoading from './components/PageLoading.jsx'
import { lazyPage, preloadPages } from './lib/lazyPage.js'
import LandingPage from './pages/LandingPage.jsx'

// The landing page (the home page, the first thing most people open) loads
// with the app; every other page loads its code when it's first opened
// (lib/lazyPage.js), and the rest download quietly once the first page is up.
const MapPage = lazyPage(() => import('./pages/MapPage.jsx'))
const AddCachePage = lazyPage(() => import('./pages/AddCachePage.jsx'))
const CacheDetailPage = lazyPage(() => import('./pages/CacheDetailPage.jsx'))
const LogFindPage = lazyPage(() => import('./pages/LogFindPage.jsx'))
const EditCachePage = lazyPage(() => import('./pages/EditCachePage.jsx'))
const PlaceCachePage = lazyPage(() => import('./pages/PlaceCachePage.jsx'))
const JournalPage = lazyPage(() => import('./pages/JournalPage.jsx'))
const LoginPage = lazyPage(() => import('./pages/LoginPage.jsx'))
const LeaderboardPage = lazyPage(() => import('./pages/LeaderboardPage.jsx'))
const MyCachesPage = lazyPage(() => import('./pages/MyCachesPage.jsx'))
const ProfilePage = lazyPage(() => import('./pages/ProfilePage.jsx'))
const PersonPage = lazyPage(() => import('./pages/PersonPage.jsx'))
const NotFoundPage = lazyPage(() => import('./pages/NotFoundPage.jsx'))
// Development only: import.meta.env.DEV is false in the real build, so
// this page isn't even built for the real site.
const DevComponentsPage = import.meta.env.DEV ? lazy(() => import('./pages/DevComponentsPage.jsx')) : null

// Every page in the app and the URL it lives at.
// Most routes sit inside <Layout>, which supplies the nav bar.
// ":cacheId" is a URL parameter: in /caches/abc123, cacheId is "abc123".
// "Cache hidden!" and "Find logged!" are states inside AddCachePage and
// LogFindPage, not routes of their own.
//
// LoginDialogProvider wraps every route (including the ones outside
// Layout), so any page can open the login dialog with useLoginDialog().
function App() {
  useEffect(() => {
    preloadPages()
  }, [])

  return (
    <LoginDialogProvider>
      {/* While a page's code is still arriving: the header and an empty
          page (PageLoading), not a blank screen. */}
      <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route element={<Layout />}>
            {/* The landing page is the home page; the map lives at /map. */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/caches/new" element={<AddCachePage />} />
            <Route path="/caches/:cacheId" element={<CacheDetailPage />} />
            <Route path="/caches/:cacheId/log" element={<LogFindPage />} />
            <Route path="/caches/:cacheId/edit" element={<EditCachePage />} />
            <Route path="/caches/:cacheId/place" element={<PlaceCachePage />} />
            <Route path="/journal" element={<JournalPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/leaderboard" element={<LeaderboardPage />} />
            <Route path="/my-caches" element={<MyCachesPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            {/* Someone's public profile, by username (from the Leaderboard
                and "Hidden by …" on a cache's page). */}
            <Route path="/people/:username" element={<PersonPage />} />
            {/* The landing page used to live here; old links still work. */}
            <Route path="/welcome" element={<Navigate to="/" replace />} />
          </Route>
          {/* TEMPORARY: component check page. import.meta.env.DEV is true only
              under `npm run dev`, so this route never ships to the real site. */}
          {import.meta.env.DEV && <Route path="/dev/components" element={<DevComponentsPage />} />}
          {/* "*" matches any URL not listed above. It sits outside <Layout>
              because the page draws its own SiteHeader. */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </LoginDialogProvider>
  )
}

export default App

import { lazy } from 'react'

// Pages load their code only when someone first opens them, so the first
// visit downloads one page, not the whole site (App.jsx). Then, once the
// browser is idle, the rest are fetched quietly in the background, so
// moving to another page is still instant.
//
// After a new version of the site goes live, an open tab may ask for a
// page file that no longer exists. Then it reloads once to get the new
// version (remembered for the tab, so it can't loop).

const RELOADED_KEY = 'huskycache-reloaded-for-new-version'
const loaders = []

export function lazyPage(load) {
  loaders.push(load)
  return lazy(() =>
    load().then(
      (page) => {
        sessionStorage.removeItem(RELOADED_KEY)
        return page
      },
      (error) => {
        if (!sessionStorage.getItem(RELOADED_KEY)) {
          sessionStorage.setItem(RELOADED_KEY, '1')
          window.location.reload()
          // Wait for the reload instead of showing an error first.
          return new Promise(() => {})
        }
        throw error
      },
    ),
  )
}

// Fetches every page's code while the browser has nothing else to do (or
// after 2s where it can't say). Failures are ignored here: the page tries
// again when it's opened.
export function preloadPages() {
  const run = () => loaders.forEach((load) => load().catch(() => {}))
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 4000 })
  else setTimeout(run, 2000)
}

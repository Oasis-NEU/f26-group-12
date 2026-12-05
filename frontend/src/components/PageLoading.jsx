import SiteHeader from './SiteHeader.jsx'

// What shows for the moment a page's code is still downloading (App.jsx):
// the header, so the top of the screen doesn't flash, over the empty page
// colour. No spinner: it's usually gone before one would be noticed, and
// each page shows its own "Loading…" for its data once it's there.
function PageLoading() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg-page">
      <SiteHeader />
    </div>
  )
}

export default PageLoading

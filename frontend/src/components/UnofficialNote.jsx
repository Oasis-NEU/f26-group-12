// "An unofficial student project. Not affiliated with Northeastern." A
// quiet line (Small, Text Secondary) where people decide to trust the site
// with an account (the Log in page and dialog) and in the phone menu, so
// nobody mistakes HuskyCache for a university service. The landing page's
// footer says the same at more length.
function UnofficialNote({ className = '' }) {
  return (
    <p className={`text-small text-text-secondary ${className}`}>
      An unofficial student project. Not affiliated with Northeastern.
    </p>
  )
}

export default UnofficialNote

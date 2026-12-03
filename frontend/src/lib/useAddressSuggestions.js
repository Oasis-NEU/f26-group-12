import { useEffect, useState } from 'react'
import { rememberedAddresses, searchAddresses, wantsAddressSearch } from './addressSearch.js'

// The address suggestions as you type (addressSearch.js), for the header
// search and the phone map's search box. To stay within Photon's fair use,
// it waits until typing pauses (300ms), only asks for 3 or more characters,
// and cancels a search that's still running when a newer one starts, so an
// old answer never replaces a newer one. Text already looked up in this
// visit is answered from memory straight away, without asking again. What's
// typed goes to Komoot; see addressSearch.js.
//
// wanted: whether the suggestions box is open (nothing is sent otherwise).
// Returns { addresses, searching, failed } for the text given.

const PAUSE_MS = 300

export function useAddressSuggestions(text, wanted) {
  const query = text.trim()
  const asks = wanted && wantsAddressSearch(query)
  // Already looked up in this visit: no need to wait or ask.
  const known = asks ? rememberedAddresses(query) : undefined
  // The last answer: { query, addresses } or { query, error }.
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (!asks || known) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      searchAddresses(query, { signal: controller.signal })
        .then((addresses) => setResult({ query, addresses }))
        .catch((error) => {
          if (error.name !== 'AbortError') setResult({ query, error })
        })
    }, PAUSE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [asks, known, query])

  // Only an answer for exactly what's typed now counts.
  const current = known ? { query, addresses: known } : asks && result?.query === query ? result : null
  return {
    addresses: current?.addresses ?? [],
    searching: asks && !current,
    failed: Boolean(current?.error),
  }
}

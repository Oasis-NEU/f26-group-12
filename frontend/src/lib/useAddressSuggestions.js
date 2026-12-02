import { useEffect, useState } from 'react'
import { searchAddresses, wantsAddressSearch } from './addressSearch.js'

// The address suggestions for the header search (addressSearch.js), as you
// type. To stay within Photon's fair use, it waits until typing pauses
// (300ms), only asks for 3 or more characters, and cancels a search that's
// still running when a newer one starts, so an old answer never replaces a
// newer one. What's typed goes to Komoot; see addressSearch.js.
//
// wanted: whether the suggestions box is open (nothing is sent otherwise).
// Returns { addresses, searching, failed } for the text given.

const PAUSE_MS = 300

export function useAddressSuggestions(text, wanted) {
  const query = text.trim()
  const asks = wanted && wantsAddressSearch(query)
  // The last answer: { query, addresses } or { query, error }.
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (!asks) return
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
  }, [asks, query])

  // Only an answer for exactly what's typed now counts.
  const current = asks && result?.query === query ? result : null
  return {
    addresses: current?.addresses ?? [],
    searching: asks && !current,
    failed: Boolean(current?.error),
  }
}

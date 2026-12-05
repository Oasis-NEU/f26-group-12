// What an emailed link left in the address when it brought someone back
// to the site. Supabase reports a bad or expired link there (for example
// #error_code=otp_expired), and, when changing email with both addresses
// asked to confirm, a message after the first of the two links.
//
// hash and search: window.location.hash and .search.

// The link's error code ('otp_expired', 'access_denied', ...), or ''.
export function readLinkError(hash, search) {
  const fromHash = new URLSearchParams(String(hash ?? '').replace(/^#/, ''))
  const fromSearch = new URLSearchParams(String(search ?? ''))
  return fromHash.get('error_code') || fromSearch.get('error_code') || fromHash.get('error') || fromSearch.get('error') || ''
}

// For the Profile page, where the email-change links come back:
//   'expired'  the link was too old or already used
//   'failed'   any other bad link
//   'half'     one of the two links opened; the other address still has to confirm
//   ''         nothing to say
export function readEmailChangeLink(hash, search) {
  const error = readLinkError(hash, search)
  if (error === 'otp_expired') return 'expired'
  if (error) return 'failed'
  const fromHash = new URLSearchParams(String(hash ?? '').replace(/^#/, ''))
  const message = fromHash.get('message') || new URLSearchParams(String(search ?? '')).get('message') || ''
  return /other email/i.test(message) ? 'half' : ''
}

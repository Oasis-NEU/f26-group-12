import { profileIconId, selectProfileRow } from '../lib/profileIcon.js'

// Data helpers for the account menu in SiteHeader.

// Tells the header when someone changes their username (on the Profile
// page), so the account menu shows the new name straight away instead of
// after its next reload. detail: { userId, username }.
export const accountChanges = new EventTarget()

export function announceUsername(userId, username) {
  accountChanges.dispatchEvent(new CustomEvent('username', { detail: { userId, username } }))
}

// The same for a new profile icon (one of lib/profileIcon.js's names, or
// null for initials). detail: { userId, icon }.
export function announceProfileIcon(userId, icon) {
  accountChanges.dispatchEvent(new CustomEvent('icon', { detail: { userId, icon } }))
}

// Loads what the menu shows about the logged-in person: their username,
// profile icon (null: initials) and points. Points = the sum of
// finds.points, which each find stores when it's logged (its cache's
// difficulty then; see PROJECT_CONTEXT.md). The
// leaderboard, the Journal and "Find logged!" add up the same column, so
// they always agree, even for caches taken down since.
export async function loadAccountSummary(supabase, userId) {
  const [profileResult, findsResult] = await Promise.all([
    selectProfileRow(supabase, userId, 'username'),
    supabase.from('finds').select('points').eq('finder_id', userId),
  ])

  if (profileResult.error) throw profileResult.error
  if (findsResult.error) throw findsResult.error

  const points = (findsResult.data ?? []).reduce((total, find) => total + (Number(find.points) || 0), 0)

  return { username: profileResult.data?.username ?? '', icon: profileIconId(profileResult.data?.avatar_icon), points }
}

// The avatar shows the first two letters of the username, as in the design:
// "the_real_husky_hunter" -> "TH", "maya.chen" -> "MA".
// Leading symbols are skipped so "_x_ninja" still gets letters.
export function getInitials(username) {
  const letters = (username ?? '').replace(/[^a-zA-Z0-9]/g, '')
  return letters ? letters.slice(0, 2).toUpperCase() : '?'
}

export function formatPoints(points) {
  return points === 1 ? '1 point' : `${points} points`
}

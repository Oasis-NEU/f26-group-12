// Profile icons: instead of their initials, people can pick one of a few
// outdoor icons for their circle (in the header, on Profile and on the
// leaderboard). No photo uploads: a picture anyone can put on the public
// leaderboard would need checking, and an icon from a short list doesn't.
//
// The choice is saved in profiles.avatar_icon as one of these names, or
// null for initials (supabase/changes/2026-12-04_profile-icons.sql; the
// database refuses any other value). The pictures for each name are in
// components/profileIcons.js.
export const PROFILE_ICON_IDS = ['paw', 'compass', 'tree', 'tent', 'mountain', 'leaf', 'bird', 'binoculars']

// A saved value as one of the names above, or null (initials) for anything
// else, so an unknown value never breaks a page.
export function profileIconId(value) {
  return PROFILE_ICON_IDS.includes(value) ? value : null
}

// True when the database doesn't have the avatar_icon column yet (the SQL
// above hasn't been run): Postgres says 42703 "column … does not exist",
// and Supabase's API PGRST204 "Could not find the 'avatar_icon' column".
export function isMissingIconColumn(error) {
  const code = String(error?.code ?? '')
  return code === '42703' || code === 'PGRST204' || /avatar_icon/.test(String(error?.message ?? ''))
}

// Reads your profile row with columns plus avatar_icon. If the database
// doesn't have avatar_icon yet, it reads columns alone, so the page still
// loads (with initials). Resolves { data, error } like a Supabase query.
export async function selectProfileRow(supabase, userId, columns) {
  const withIcon = await supabase.from('profiles').select(`${columns}, avatar_icon`).eq('id', userId).maybeSingle()
  if (!withIcon.error || !isMissingIconColumn(withIcon.error)) return withIcon
  return supabase.from('profiles').select(columns).eq('id', userId).maybeSingle()
}

const ICON_ERRORS = {
  network: 'HuskyCache couldn’t be reached. Check your connection and try again.',
  other: 'Your icon couldn’t be saved. Try again in a moment.',
}

// Saves your profile icon (one of PROFILE_ICON_IDS, or null for initials).
// Returns the saved value, or throws an Error whose message is what to show.
export async function saveProfileIcon(supabase, userId, icon) {
  const value = icon === null ? null : profileIconId(icon)
  if (icon !== null && value === null) throw new Error(ICON_ERRORS.other)
  let result
  try {
    result = await supabase.from('profiles').update({ avatar_icon: value }).eq('id', userId).select('avatar_icon')
  } catch {
    throw new Error(ICON_ERRORS.network)
  }
  const { data, error } = result
  if (error) {
    const message = String(error.message ?? '')
    throw new Error(error.name === 'TypeError' || /failed to fetch|network/i.test(message) ? ICON_ERRORS.network : ICON_ERRORS.other)
  }
  // No row came back: the save didn't reach this account's profile.
  if (!data?.length) throw new Error(ICON_ERRORS.other)
  return profileIconId(data[0].avatar_icon)
}

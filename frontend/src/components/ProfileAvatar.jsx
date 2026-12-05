import { UserRound } from 'lucide-react'
import { getInitials } from './accountData.js'
import { profileIconFor } from './profileIcons.js'

// Someone's circle: the profile icon they picked, else their initials
// ("TH"). placeholder: the database's stand-in name ("user_…"), which gets a
// plain person icon instead of "US". Each place sets its own size and
// colours with className (the header's is 40px Husky Red on Husky Red Soft,
// for example), and iconSize to match. Decoration, as the name is always
// right beside it, so screen readers skip it.
function ProfileAvatar({ username, icon = null, placeholder = false, iconSize = 20, className = '' }) {
  const picked = profileIconFor(icon)
  let inside = username ? getInitials(username) : ''
  if (picked) inside = <picked.Icon size={iconSize} strokeWidth={2} />
  else if (placeholder) inside = <UserRound size={iconSize} strokeWidth={2} />
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full ${className}`}>
      {inside}
    </span>
  )
}

export default ProfileAvatar

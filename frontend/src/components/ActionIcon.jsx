import { ACTION_ICONS } from './actionIcons.js'

// 18px, the label's stroke, hidden from screen readers (the words name the
// button).
function ActionIcon({ action, size = 18, className = '' }) {
  const Icon = ACTION_ICONS[action]
  if (!Icon) return null
  const spin = action === 'loading' ? 'motion-safe:animate-spin' : ''
  return <Icon aria-hidden="true" size={size} strokeWidth={2.25} className={`shrink-0 ${spin} ${className}`} />
}

export default ActionIcon

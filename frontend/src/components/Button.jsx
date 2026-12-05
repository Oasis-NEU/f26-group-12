import { Link } from 'react-router'
import ActionIcon from './ActionIcon.jsx'
import { FOCUS_RING } from './focusRing.js'

// The app's button, from the Figma "Button" component.
//
// Figma variants -> props:
//   Type: Primary | Secondary  -> variant="primary" | "secondary"
//   State: Disabled            -> disabled
//   State: Hover / Focus       -> hover: and focus-visible: classes (automatic)
//
// Use Primary (Husky red) for the one main action on a page; everything else
// is Secondary.
// Width hugs the label; pass fullWidth for full-width phone buttons.
// icon="edit" (see actionIcons.jsx) puts that action's icon before the
// words, 8px apart, the same everywhere.
// 48px tall; size="small" makes it 40px, for the header, where it sits in
// line with the 40px page pills.
//
// It renders the right element for the job:
//   <Button onClick={...}>       -> <button>   (does something on this page)
//   <Button to="/caches/new">    -> <Link>, an <a> (goes to another page)
//   <Button href="https://...">  -> <a>        (goes to another site)
// Links can't be disabled, so `disabled` only works on real buttons.

const BASE = `inline-flex items-center justify-center whitespace-nowrap rounded-lg text-label ${FOCUS_RING}`
const SIZES = { regular: 'h-12 px-5', small: 'h-10 px-4' }

// Pressing shrinks an enabled button to 97% (160ms, the theme's strong
// ease-out) so a tap feels heard, which matters outdoors on a phone. The
// shrink is tiny, so it stays with reduced motion on; only its animation is
// dropped.
const PRESS = 'active:scale-97 motion-safe:transition-transform motion-safe:duration-160 motion-safe:ease-out'

const VARIANTS = {
  primary: {
    enabled: `bg-accent text-text-on-accent hover:bg-accent-pressed ${PRESS}`,
    disabled: 'cursor-not-allowed bg-bg-subtle text-text-secondary',
  },
  secondary: {
    enabled: `border border-border-strong bg-bg-surface text-text-primary hover:bg-bg-subtle ${PRESS}`,
    disabled: 'cursor-not-allowed border border-border-subtle bg-bg-surface text-text-secondary',
  },
}

function Button({
  variant = 'primary',
  to,
  href,
  disabled = false,
  fullWidth = false,
  size = 'regular',
  type = 'button',
  icon,
  className = '',
  children,
  ...rest
}) {
  const colors = VARIANTS[variant] ?? VARIANTS.primary
  const isLink = Boolean(to || href)
  // A className with its own side padding (px-4, say) replaces the size's,
  // since two px- classes would fight in the CSS and the size's would win.
  const sizeClasses = SIZES[size] ?? SIZES.regular
  const ownPadding = /(^|\s)px-/.test(className)
  const classes = [
    BASE,
    ownPadding ? sizeClasses.replace(/\bpx-\S+/, '') : sizeClasses,
    disabled && !isLink ? colors.disabled : colors.enabled,
    fullWidth ? 'w-full' : '',
    icon ? 'gap-2' : '',
    className,
  ].join(' ')

  if (to) {
    return (
      <Link to={to} className={classes} {...rest}>
        {icon && <ActionIcon action={icon} />}
        {children}
      </Link>
    )
  }

  if (href) {
    return (
      <a href={href} className={classes} {...rest}>
        {icon && <ActionIcon action={icon} />}
        {children}
      </a>
    )
  }

  return (
    <button type={type} disabled={disabled} className={classes} {...rest}>
      {icon && <ActionIcon action={icon} />}
      {children}
    </button>
  )
}

export default Button

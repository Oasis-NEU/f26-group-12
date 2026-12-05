import { FADE_IN } from '../../components/cacheForm/formStyles.js'

// An error line that isn't under a field (a whole form's, or the reset
// email's), drawn like TextField's: the red "!" and the message. It fades
// in (150ms), so the change reads.
function ErrorLine({ children }) {
  return (
    <div className={`flex items-start gap-2 ${FADE_IN}`}>
      <span
        aria-hidden="true"
        className="flex size-[18px] shrink-0 items-center justify-center rounded-full bg-error font-display text-[12px]/[14px] font-bold text-text-on-accent"
      >
        !
      </span>
      <p className="text-small text-error">{children}</p>
    </div>
  )
}

export default ErrorLine

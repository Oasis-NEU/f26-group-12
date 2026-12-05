import { SLIP_NOTE } from '../CacheSlip.jsx'

// "Your slip": a preview of the slip that "Get your slip" prints, filling
// in as the hider types the name and changing when they make a new code,
// so they can see what goes in the container before saving. On wide
// screens (xl:, 1280px and up) it sits beside the Hide a cache form, using
// the empty half of the screen; on narrower ones (phones, tablets, small
// laptops) it comes at the end of the form, right after the secret code,
// just before "Get your slip". headingId: each copy needs its own.
//
// Drawn like the printed slip (CacheSlip): white paper inside a dashed ink
// cut line, the name in the display face, "SECRET CODE" and the code in
// JetBrains Mono, and the slip's own line at the bottom. Before a name is
// typed, "Your cache name" stands in, in Text Secondary. Under it, a line
// says what isn't printed. Beside the form it stays in view while the
// form scrolls. No
// shadow: it lies flat on the page beside the form (the Flat Field Rule);
// only the landing page's example slip, laid over a photo, floats.
//
// Screen readers already have the fields themselves, so the paper is one
// labelled picture, not a copy of the form read out again.
//
// Motion: none of its own. It arrives with the form (the form's fade), and
// the name and code change as they're typed, which mustn't animate.

function SlipPreview({ title, code, headingId = 'slip-preview-heading', className = '' }) {
  const name = title.trim()
  return (
    <aside aria-labelledby={headingId} className={`flex-col gap-3 ${className || 'flex'}`}>
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="text-heading text-text-primary">
          Your slip
        </h2>
        <p className="text-small text-text-secondary">What you’ll print and put inside the container.</p>
      </div>
      <div
        role="img"
        aria-label={`Preview of the printed slip${name ? ` for “${name}”` : ''}`}
        className="flex flex-col items-center gap-2 rounded-sm border-2 border-dashed border-text-primary bg-bg-surface px-6 py-7 text-center"
      >
        <p className={`wrap-break-word font-display text-title ${name ? 'text-text-primary' : 'text-text-secondary'}`}>
          {name || 'Your cache name'}
        </p>
        <p className="text-tag uppercase tracking-[2px] text-text-primary">Secret code</p>
        <p className="text-code-large text-text-primary">{code}</p>
        <p className="text-small text-text-secondary">{SLIP_NOTE}</p>
      </div>
      <p className="text-small text-text-secondary">
        The description, difficulty and hints aren’t printed. Finders see them on the map.
      </p>
    </aside>
  )
}

export default SlipPreview

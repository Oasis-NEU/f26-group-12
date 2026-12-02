import { FOCUS_RING } from './focusRing.js'

// Every control on a map (the map page's "Show my location", "Back to
// campus" and zoom, and the pin picker's zoom): white, a dark edge, 8px
// corners, 48px to tap on phones and 40px on desktop.
export const MAP_BUTTON = `flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border-strong bg-bg-surface text-text-primary hover:bg-bg-subtle lg:size-10 ${FOCUS_RING}`

// The zoom pair: two buttons sharing one outline, with a thin line between
// them. Each button rounds its own outer corners (rather than the group
// clipping them), so the focus ring isn't cut off.
export const ZOOM_GROUP = 'flex flex-col divide-y divide-border-subtle rounded-lg border border-border-strong bg-bg-surface'
export const ZOOM_BUTTON = `flex size-12 cursor-pointer items-center justify-center text-text-primary first:rounded-t-lg last:rounded-b-lg hover:bg-bg-subtle lg:size-10 ${FOCUS_RING}`

import {
  ChevronLeft,
  Copy,
  EyeOff,
  ListMinus,
  ListPlus,
  LoaderCircle,
  LocateFixed,
  LogOut,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
} from 'lucide-react'

// One icon per action, everywhere on the site (decided 2026-12-04), so an
// icon always means the same thing: the pencil is always "edit", the
// printer always "print". Use it through Button's icon prop
// (<Button icon="print">) or <ActionIcon action="print" /> (ActionIcon.jsx)
// in a hand-made button. Menus and links inside sentences stay words only.
//
// Which buttons get one: "tool" actions, the things you do to a cache or
// your account (edit, print, place, directions, add, take down, log out…),
// whatever the button's style. Not the page's goal (Find a cache, Get your
// slip, Save…, Log in, Cancel, Done), not wordy buttons ("See all 7 on the
// map"), and not the Profile Account card's "Edit" / "Change", whose rows
// already say what changes.
export const ACTION_ICONS = {
  edit: Pencil,
  print: Printer,
  // Placing a cache on the map, or putting one back on it.
  place: MapPin,
  directions: Navigation,
  // Making something new: a cache, a hint, a note.
  add: Plus,
  takeDown: EyeOff,
  removeFromList: ListMinus,
  putBackInList: ListPlus,
  locate: LocateFixed,
  copy: Copy,
  newCode: RefreshCw,
  logOut: LogOut,
  back: ChevronLeft,
  // Shown in place of the action's icon while it works (spins, unless
  // reduced motion is on).
  loading: LoaderCircle,
}

import { Binoculars, Bird, Compass, Leaf, Mountain, PawPrint, Tent, TreePine } from 'lucide-react'

// The pictures and names for the profile icons (lib/profileIcon.js has the
// list the database accepts; the order here is the picker's order). Outdoor
// things, like the game: a paw (Paws the husky), a compass, a tree, a tent,
// a mountain, a leaf, a bird and binoculars.
export const PROFILE_ICONS = [
  { id: 'paw', name: 'Paw print', Icon: PawPrint },
  { id: 'compass', name: 'Compass', Icon: Compass },
  { id: 'tree', name: 'Tree', Icon: TreePine },
  { id: 'tent', name: 'Tent', Icon: Tent },
  { id: 'mountain', name: 'Mountain', Icon: Mountain },
  { id: 'leaf', name: 'Leaf', Icon: Leaf },
  { id: 'bird', name: 'Bird', Icon: Bird },
  { id: 'binoculars', name: 'Binoculars', Icon: Binoculars },
]

// The entry for a saved name, or null (initials).
export function profileIconFor(id) {
  return PROFILE_ICONS.find((icon) => icon.id === id) ?? null
}

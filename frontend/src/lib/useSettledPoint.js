import { useState } from 'react'
import { distanceMeters } from './distance.js'

// point ({ lat, lng } or null), but only updated once it has moved more than
// minMeters from the last one returned. The map sorts its list by this, so
// someone walking with "Show my location" on doesn't see the list reshuffle
// every few steps. It's only kept in this page's memory.
//
// (It adjusts its state while rendering, which React allows for a
// component's own state: it saves drawing the page twice.)
export function useSettledPoint(point, minMeters) {
  const [settled, setSettled] = useState(point)
  if (!point && settled) setSettled(null)
  else if (point && (!settled || distanceMeters(settled, point) > minMeters)) setSettled(point)
  return point ? settled : null
}

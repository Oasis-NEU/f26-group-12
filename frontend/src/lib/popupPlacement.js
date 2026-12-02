// Which way the desktop map's popup opens from its pin (MapPage.jsx), so it
// stays inside the part of the map people can see.
//
// It opens up and to the right of the pin (as in Figma) unless there isn't
// room: then it opens to the left when the pin is near the right edge, and
// below when the pin is near the top (or under the filter bar floating
// there). It only flips when the other side has more room, so a popup on a
// small map still picks the better side.
//
// Everything is in pixels inside the map:
//   x, y: the pin's spot (map.project);
//   mapWidth, mapHeight: the map's size;
//   padding: the parts covered by something floating over the map
//     (map.getPadding(): the list panel on the left);
//   topInset: how far down the map the filter bar reaches (0 without one);
//   popupWidth, popupHeight: the popup's size, including its gap from the pin.
// Returns 'above-right', 'above-left', 'below-right' or 'below-left'.

// Room kept between the popup and the edge of the visible map.
export const EDGE_GAP = 16

export function popupPlacement({ x, y, mapWidth, mapHeight, padding, topInset = 0, popupWidth, popupHeight }) {
  const roomRight = mapWidth - padding.right - x
  const roomLeft = x - padding.left
  const roomAbove = y - Math.max(padding.top, topInset)
  const roomBelow = mapHeight - padding.bottom - y
  const opensLeft = roomRight < popupWidth + EDGE_GAP && roomLeft > roomRight
  const opensBelow = roomAbove < popupHeight + EDGE_GAP && roomBelow > roomAbove
  return `${opensBelow ? 'below' : 'above'}-${opensLeft ? 'left' : 'right'}`
}

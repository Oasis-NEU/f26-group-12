// HuskyCache's map style: OpenFreeMap's free "bright" street map, toned down
// so it looks like the rest of the app (a calm, sage-grey field guide) and
// our red and green pins are the strongest things on it.
//
// How it works: the first map on a page fetches OpenFreeMap's bright style
// (a JSON file describing every layer: water, parks, roads, labels…), then
// huskyStyle() below changes a few colours and removes a few busy layers. The
// result is remembered, so later maps (the mini map, the picker) don't fetch
// it again. OpenFreeMap needs no API key or account. Its map data comes from
// OpenStreetMap through OpenMapTiles; the map's attribution (bottom corner)
// credits all three, and must stay visible.
//
// We fetch the style rather than keeping a copy in the repo so we get
// OpenFreeMap's fixes and new tile versions for free; the overrides here are
// short and named, so they're easy to change. If the fetch fails (offline,
// say), the maps show their "the map couldn't load" states.

export const BRIGHT_STYLE_URL = 'https://tiles.openfreemap.org/styles/bright'

// The colours. Where one matches a DESIGN.md token, the comment names it.
export const MAP_COLORS = {
  // The land: our Page colour (bg-page), so the map and page are one paper.
  background: '#f3f4f1',
  // Neighbourhoods, schools, hospitals and so on: one flat, slightly darker
  // grey, instead of bright's pinks, purples and yellows.
  landuse: '#eceee9',
  // Parks and grass: a soft sage green (paler than Found Green, so a park
  // never reads as "found").
  park: '#d9e6d0',
  // Woods: a touch darker than parks.
  wood: '#d3e2c9',
  // Water: a quiet grey-blue (not Focus Blue, which only means focus).
  water: '#c9d9e3',
  // Buildings: a light grey-green with a slightly darker edge.
  building: '#e0e3dc',
  buildingOutline: '#cdd1c9',
  // Road edges: close to Border Subtle (#d6dad3), so roads are drawn like
  // the app's thin card outlines.
  roadCasing: '#d2d6cf',
  // Roads: white, our Surface colour (bg-surface). No yellow main roads.
  road: '#ffffff',
  // Footpaths: a mid grey-green dash, visible but quiet.
  path: '#c3c8bf',
}

// Layers we leave out: shop, café and transit icons (they compete with the
// cache pins) and the one-way arrows on roads (noise when walking).
export const REMOVED_LAYERS = ['poi_transit', 'poi_r20', 'poi_r7', 'road_oneway', 'road_oneway_opposite']

const PARK_LAYERS = ['park', 'landcover-grass', 'landcover-grass-park']
const WATER_FILL_LAYERS = ['water', 'water-intermittent']
const BUILDING_LAYERS = ['building', 'building-top']
// Road layers in bright are named like "highway-primary", "bridge-minor-casing"
// or "tunnel-link". Railways, names, shields and pedestrian areas share the
// prefixes but aren't roads, and tunnels' own footpath keeps bright's look.
const ROAD_PREFIX = /^(highway|bridge|tunnel)-/
const NOT_ROADS = /railway|name|shield|area|^tunnel-path$/

// The paint changes for one layer, or null to leave it as it is.
function overridesFor(layer) {
  const { id, type } = layer
  if (type === 'background') return { 'background-color': MAP_COLORS.background }
  if (type === 'fill' && id.startsWith('landuse-')) return { 'fill-color': MAP_COLORS.landuse, 'fill-opacity': 1 }
  if (PARK_LAYERS.includes(id)) return { 'fill-color': MAP_COLORS.park, 'fill-opacity': 1 }
  if (id === 'landcover-wood') return { 'fill-color': MAP_COLORS.wood, 'fill-opacity': 1 }
  if (WATER_FILL_LAYERS.includes(id)) return { 'fill-color': MAP_COLORS.water }
  if (type === 'line' && layer['source-layer'] === 'waterway') return { 'line-color': MAP_COLORS.water }
  if (BUILDING_LAYERS.includes(id)) {
    return { 'fill-color': MAP_COLORS.building, 'fill-outline-color': MAP_COLORS.buildingOutline }
  }
  if (type === 'line' && ROAD_PREFIX.test(id) && !NOT_ROADS.test(id)) {
    if (id.endsWith('-casing')) return { 'line-color': MAP_COLORS.roadCasing }
    if (id.endsWith('-path')) return { 'line-color': MAP_COLORS.path }
    return { 'line-color': MAP_COLORS.road }
  }
  return null
}

// A copy of OpenFreeMap's bright style with HuskyCache's changes. It doesn't
// change the style it's given.
export function huskyStyle(brightStyle) {
  const layers = brightStyle.layers
    .filter((layer) => !REMOVED_LAYERS.includes(layer.id))
    .map((layer) => {
      const paint = overridesFor(layer)
      return paint ? { ...layer, paint: { ...layer.paint, ...paint } } : layer
    })
  return { ...brightStyle, layers }
}

// The style, fetched once per visit and shared by every map. A failed fetch
// is forgotten, so "Try again" (or the next map) fetches again.
let stylePromise = null

export function loadMapStyle(fetchStyle = fetch) {
  if (!stylePromise) {
    stylePromise = fetchStyle(BRIGHT_STYLE_URL)
      .then((response) => {
        if (!response.ok) throw new Error(`The map style didn’t load (${response.status}).`)
        return response.json()
      })
      .then(huskyStyle)
      .catch((error) => {
        stylePromise = null
        throw error
      })
  }
  return stylePromise
}

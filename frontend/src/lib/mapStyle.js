// HuskyCache's map style: OpenFreeMap's free "bright" street map, reworked
// so it looks like the rest of the app: a light paper field with a little
// real colour (leafy parks, blue water, brick-beige buildings and a warm
// tint over campus), so the map feels like the city outside, while our red
// and green pins stay the strongest things on it. (Recoloured 2026-12-04:
// the first, sage-grey version made the whole site feel colourless.)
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
  // University and college grounds (Northeastern, Wentworth, Berklee…): a
  // pale brick tint, so campus shows as one warm patch. bright has no layer
  // for them, so CAMPUS_LAYER adds one.
  campus: '#f4e6dc',
  // Parks and grass: a fresh leaf green, light enough that the dark Found
  // Green pin still stands out on it, and never a "found" colour itself.
  park: '#c6e1b1',
  // Woods: a touch darker than parks.
  wood: '#b4d69c',
  // Water: a clear light blue (much paler than Focus Blue, which only means
  // focus).
  water: '#a6cfe9',
  // Buildings: a light brick-beige, like Boston's brownstones, with a
  // slightly darker edge.
  building: '#e6ddd2',
  buildingOutline: '#d2c5b6',
  // Road edges: a warm light grey, close to Border Subtle, so roads are
  // drawn like the app's thin card outlines.
  roadCasing: '#d6d1c9',
  // Roads: white, our Surface colour (bg-surface). No yellow main roads.
  road: '#ffffff',
  // Footpaths: a mid grey-green dash, visible but quiet.
  path: '#bfc5bb',
}

// Layers we leave out: shop and café icons (they compete with the cache
// pins) and the one-way arrows on roads (noise when walking). bright's
// transit-stop layer (poi_transit) is swapped for plain station names; see
// STATION_LAYER below.
export const REMOVED_LAYERS = ['poi_transit', 'poi_r20', 'poi_r7', 'road_oneway', 'road_oneway_opposite']

// Kinds of place ("class" in the map data) whose icons we hide from the
// landmark icons that are left (bright's poi_r1, which only picks places by
// how important they are): bus stops with long names ("Ruggles - Berth A1"),
// train stops and subway entrances (blue squares), airports, and medical
// places (a red cross reads like a red cache pin). The map data calls train
// stops "railway"; bright's own transit layer asks for "rail", so both are
// listed.
export const HIDDEN_POI_CLASSES = [
  'bus',
  'railway',
  'rail',
  'entrance',
  'airport',
  'hospital',
  'clinic',
  'doctors',
  'dentist',
  'pharmacy',
]

// T and train stations (Ruggles, Northeastern, Symphony…) are real
// landmarks for someone new to campus, so they come back as plain text in
// our ink (Text Primary, #171b18) with a white edge: no blue icon. Only
// stations, never bus stops.
export const STATION_LABEL_COLOR = '#171b18'
export const STATION_LAYER_ID = 'husky-stations'

// The campus tint, drawn just after bright's school grounds (so under parks,
// buildings and roads), from the same map data.
export const CAMPUS_LAYER_ID = 'husky-campus'
const CAMPUS_CLASSES = ['university', 'college']
function campusLayer(school) {
  return {
    id: CAMPUS_LAYER_ID,
    type: 'fill',
    source: school.source,
    'source-layer': 'landuse',
    filter: ['match', ['get', 'class'], CAMPUS_CLASSES, true, false],
    paint: { 'fill-color': MAP_COLORS.campus, 'fill-opacity': 1 },
  }
}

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

// Whether a layer draws place icons and names (shops, libraries, parks…).
function isPoiSymbols(layer) {
  return layer.type === 'symbol' && layer['source-layer'] === 'poi'
}

// layer with HIDDEN_POI_CLASSES left out of whatever it already shows.
function withoutHiddenClasses(layer) {
  const notHidden = ['match', ['get', 'class'], HIDDEN_POI_CLASSES, false, true]
  return { ...layer, filter: layer.filter ? ['all', layer.filter, notHidden] : notHidden }
}

// The station names, made from bright's transit layer (so they use its
// source and its name in the local language and English).
function stationLayer(transit) {
  return {
    id: STATION_LAYER_ID,
    type: 'symbol',
    source: transit.source,
    'source-layer': 'poi',
    minzoom: 14,
    filter: [
      'all',
      ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
      ['==', ['get', 'class'], 'railway'],
      ['match', ['get', 'subclass'], ['station', 'halt', 'subway'], true, false],
    ],
    layout: {
      'text-field': transit.layout?.['text-field'] ?? ['coalesce', ['get', 'name_en'], ['get', 'name']],
      'text-font': ['Noto Sans Regular'],
      'text-size': 12,
      'text-max-width': 9,
    },
    paint: {
      'text-color': STATION_LABEL_COLOR,
      'text-halo-color': '#ffffff',
      'text-halo-width': 1.5,
    },
  }
}

// A copy of OpenFreeMap's bright style with HuskyCache's changes. It doesn't
// change the style it's given.
export function huskyStyle(brightStyle) {
  const layers = brightStyle.layers.flatMap((layer) => {
    // The transit icons become plain station names, in the same place in
    // the drawing order.
    if (layer.id === 'poi_transit') return [stationLayer(layer)]
    if (REMOVED_LAYERS.includes(layer.id)) return []
    const kept = isPoiSymbols(layer) ? withoutHiddenClasses(layer) : layer
    const paint = overridesFor(kept)
    const changed = paint ? { ...kept, paint: { ...kept.paint, ...paint } } : kept
    // Campus goes in right after the school grounds.
    return layer.id === 'landuse-school' ? [changed, campusLayer(layer)] : [changed]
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

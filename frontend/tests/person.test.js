import assert from 'node:assert/strict'
import test from 'node:test'
import { loadPerson, loadStanding, personPath, placesText, standingFor } from '../src/lib/person.js'

test("someone's standing: on the board, not on it yet, or further down", () => {
  const rows = [
    { rank: 1, username: 'maya', points: 9, finds: 4 },
    { rank: 2, username: 'husky_hunter', points: 5, finds: 3 },
  ]
  assert.deepEqual(standingFor(rows, 'husky_hunter'), { rank: 2, points: 5, finds: 3 })
  assert.deepEqual(standingFor(rows, 'newcomer'), { rank: null, points: 0, finds: 0 })
  assert.equal(standingFor(rows, 'newcomer', 2), null)
})

test('profile addresses are encoded', () => {
  assert.equal(personPath('husky_hunter'), '/people/husky_hunter')
  assert.equal(personPath('a b/c'), '/people/a%20b%2Fc')
})

// A pretend Supabase: profiles (exact and ignoring capitals), caches, the
// leaderboard and ratings.
function fakeSupabase({ profiles = [], caches = [], board = [], calls = [] }) {
  function table(name) {
    const filters = []
    let rows = name === 'profiles' ? profiles : caches
    const query = {
      select: () => query,
      eq: (column, value) => {
        filters.push(['eq', column, value])
        if (name === 'profiles') rows = rows.filter((row) => row[column] === value)
        return query
      },
      ilike: (column, pattern) => {
        filters.push(['ilike', column, pattern])
        const wanted = pattern.replace(/\\(.)/g, '$1').toLowerCase()
        rows = rows.filter((row) => row[column].toLowerCase() === wanted)
        return query
      },
      not: (column, op, value) => {
        filters.push(['not', column, op, value])
        return query
      },
      limit: async (n) => {
        calls.push([name, filters])
        return { data: rows.slice(0, n), error: null }
      },
      order: async () => {
        calls.push([name, filters])
        return { data: rows, error: null }
      },
    }
    return query
  }
  return {
    from: table,
    rpc: async (fn) => {
      if (fn === 'leaderboard') return { data: board, error: null }
      if (fn === 'cache_ratings') return { data: [{ cache_id: 'c1', average_rating: 4, rating_count: 2 }], error: null }
      return { data: null, error: { message: 'unknown' } }
    },
  }
}

const hunter = { id: 'u1', username: 'Husky_Hunter', created_at: '2026-09-10T00:00:00Z', avatar_icon: 'tent' }

test('loads a profile with their placed caches', async () => {
  const calls = []
  const supabase = fakeSupabase({
    calls,
    profiles: [hunter],
    caches: [{ id: 'c1', title: 'Husky Hideout', location_name: 'near Snell', difficulty: 2, image: null }],
  })
  const result = await loadPerson(supabase, 'Husky_Hunter')
  assert.deepEqual(result.person, { id: 'u1', username: 'Husky_Hunter', icon: 'tent', joinedAt: '2026-09-10T00:00:00Z' })
  assert.deepEqual(result.caches[0].rating, { average: 4, count: 2 })
  // Only their caches that are on the map.
  const cacheFilters = calls.find(([name]) => name === 'caches')[1]
  assert.deepEqual(cacheFilters, [
    ['eq', 'created_by', 'u1'],
    ['eq', 'is_active', true],
    ['not', 'placed_at', 'is', null],
  ])
})

test('finds a profile whatever the capitals, with _ matching only itself', async () => {
  const calls = []
  const result = await loadPerson(fakeSupabase({ calls, profiles: [hunter] }), 'husky_hunter')
  assert.equal(result.person.username, 'Husky_Hunter')
  assert.deepEqual(calls[1][1], [['ilike', 'username', 'husky\\_hunter']])
})

test('nobody by that name, or no name, is null', async () => {
  assert.equal(await loadPerson(fakeSupabase({ profiles: [hunter] }), 'nobody'), null)
  assert.equal(await loadPerson(fakeSupabase({}), '  '), null)
})

test('standing comes from the leaderboard, and is undefined if it fails', async () => {
  const board = [{ rank: 1, username: 'Husky_Hunter', points: 5, finds: 3, in_top: true, is_me: false }]
  assert.deepEqual(await loadStanding(fakeSupabase({ board }), 'Husky_Hunter'), { rank: 1, points: 5, finds: 3 })
  const broken = { rpc: async () => ({ data: null, error: { message: 'down' } }) }
  assert.equal(await loadStanding(broken, 'Husky_Hunter'), undefined)
})

test('the places line names up to three places, each once', () => {
  const at = (...names) => names.map((location_name) => ({ location_name }))
  assert.equal(placesText(at('bunny Statue')), 'Their caches are at Bunny Statue.')
  assert.equal(placesText(at('Snell', 'Quad'), true), 'Your caches are at Snell and Quad.')
  assert.equal(placesText(at('Snell', 'snell', 'Quad', 'Curry')), 'Their caches are at Snell, Quad and Curry.')
  assert.equal(placesText(at('A', 'B', 'C', 'D', 'E')), 'Their caches are at A, B, C and 2 more places.')
  assert.equal(placesText(at('', null)), '')
})

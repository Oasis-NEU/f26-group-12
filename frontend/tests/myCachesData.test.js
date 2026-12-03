import assert from 'node:assert/strict'
import test from 'node:test'
import {
  cacheFigures,
  describeCachePlace,
  groupMyCaches,
  listErrorKind,
  loadMyCaches,
  loadSecretCode,
  setCacheArchived,
} from '../src/pages/myCachesData.js'

// stats: what my_cache_stats sends back (by default it fails, so the list
// shows without totals).
function createSupabaseStub(result, stats = { data: null, error: { message: 'not there' } }) {
  const calls = []
  const query = {
    select(columns) {
      calls.push(['select', columns])
      return this
    },
    eq(column, value) {
      calls.push(['eq', column, value])
      return this
    },
    order(column, options) {
      calls.push(['order', column, options])
      return this
    },
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject)
    },
  }

  return {
    calls,
    client: {
      from(table) {
        calls.push(['from', table])
        return query
      },
      rpc: async (name) => {
        calls.push(['rpc', name])
        return stats
      },
    },
  }
}

test('loadMyCaches asks only for the signed-in user’s caches and never the secret code', async () => {
  const { calls, client } = createSupabaseStub({ data: [], error: null })

  await loadMyCaches(client, 'user-1')

  assert.deepEqual(calls[0], ['from', 'caches'])
  assert.ok(!calls[1][1].includes('secret_code'))
  // finds are own-rows only (RLS), so the embed always came back empty.
  assert.ok(!calls[1][1].includes('finds'))
  assert.deepEqual(calls[2], ['eq', 'created_by', 'user-1'])
})

test('loadMyCaches returns nothing without a user and skips the query', async () => {
  const { calls, client } = createSupabaseStub({ data: [{ id: 'x' }], error: null })

  assert.deepEqual(await loadMyCaches(client, null), [])
  assert.equal(calls.length, 0)
})

test('loadMyCaches puts active caches before taken-down ones, keeping newest first', async () => {
  const { client } = createSupabaseStub({
    data: [
      { id: 'new-down', is_active: false },
      { id: 'new-active', is_active: true },
      { id: 'old-active', is_active: true },
    ],
    error: null,
  })

  const caches = await loadMyCaches(client, 'user-1')

  assert.deepEqual(caches.map(({ id }) => id), ['new-active', 'old-active', 'new-down'])
})

test('loadMyCaches throws Supabase errors so the page can show them', async () => {
  const { client } = createSupabaseStub({ data: null, error: new Error('nope') })

  await assert.rejects(loadMyCaches(client, 'user-1'), /nope/)
})

test('describeCachePlace shows the place and the day it was added', () => {
  const now = new Date('2026-12-03T12:00:00')
  assert.equal(
    describeCachePlace({ location_name: 'Back Bay Fens', created_at: '2026-11-12T15:00:00' }, now),
    'Back Bay Fens · Added Nov 12',
  )
  assert.equal(describeCachePlace({ location_name: '   ', created_at: '2025-11-12T15:00:00' }, now), 'Added Nov 12, 2025')
  assert.equal(describeCachePlace({ location_name: 'Back Bay Fens', created_at: null }, now), 'Back Bay Fens')
})

test('cacheFigures gives the find count and the rating in RatingSummary’s shape, or nothing when the totals didn’t load', () => {
  assert.deepEqual(cacheFigures({ stats: { finds: 3, averageRating: 4.25, ratingCount: 2 } }), {
    finds: { count: 3, label: 'finds' },
    rating: { average: 4.25, count: 2 },
  })
  assert.deepEqual(cacheFigures({ stats: { finds: 1, averageRating: null, ratingCount: 0 } }), {
    finds: { count: 1, label: 'find' },
    rating: { average: null, count: 0 },
  })
  assert.equal(cacheFigures({ stats: null }), null)
})

test('listErrorKind tells a lost connection from a refused save', () => {
  assert.equal(listErrorKind(new TypeError('Failed to fetch')), 'network')
  assert.equal(listErrorKind({ message: 'TypeError: NetworkError when attempting to fetch resource.' }), 'network')
  assert.equal(listErrorKind(new Error('Nothing was saved.')), 'refused')
  assert.equal(listErrorKind({ code: '42501', message: 'permission denied' }), 'refused')
})

test('groupMyCaches splits ready to place, on the map, taken down and removed, keeping the order', () => {
  const placed = '2026-12-01T00:00:00Z'
  const caches = [
    { id: 'a', is_active: true, archived: false, placed_at: placed },
    { id: 'b', is_active: false, archived: true, placed_at: placed },
    { id: 'c', is_active: false, archived: false, placed_at: placed },
    { id: 'f', is_active: false, archived: false, placed_at: null },
    { id: 'd', is_active: true, archived: false, placed_at: placed },
    { id: 'e', is_active: false, archived: false, placed_at: placed },
    { id: 'g', is_active: false, archived: true, placed_at: null },
  ]
  const groups = groupMyCaches(caches)
  assert.deepEqual(groups.ready.map(({ id }) => id), ['f'])
  assert.deepEqual(groups.active.map(({ id }) => id), ['a', 'd'])
  assert.deepEqual(groups.down.map(({ id }) => id), ['c', 'e'])
  // Removed ones include a ready-to-place cache that won't be placed.
  assert.deepEqual(groups.removed.map(({ id }) => id), ['b', 'g'])
})

test('loadMyCaches asks for archived, so removed caches can be grouped', async () => {
  const { calls, client } = createSupabaseStub({ data: [], error: null })
  await loadMyCaches(client, 'user-1')
  assert.ok(calls[1][1].split(',').includes('archived'))
})

// A fake client for one archived update.
function createUpdateStub(result) {
  const calls = []
  const query = {
    update(values) {
      calls.push(['update', values])
      return this
    },
    eq(column, value) {
      calls.push(['eq', column, value])
      return this
    },
    select(columns) {
      calls.push(['select', columns])
      return Promise.resolve(typeof result === 'function' ? result() : result)
    },
  }
  return {
    calls,
    client: {
      from(table) {
        calls.push(['from', table])
        return query
      },
    },
  }
}

test('setCacheArchived only changes archived on that one cache, and never deletes', async () => {
  const { calls, client } = createUpdateStub({ data: [{ id: 'c1', archived: true }], error: null })
  assert.equal(await setCacheArchived(client, 'c1', true), true)
  assert.deepEqual(calls, [
    ['from', 'caches'],
    ['update', { archived: true }],
    ['eq', 'id', 'c1'],
    ['select', 'id,archived'],
  ])
})

test('setCacheArchived throws when nothing saved, the database kept it listed, or it failed', async () => {
  // Not yours (RLS): no row back.
  await assert.rejects(setCacheArchived(createUpdateStub({ data: [], error: null }).client, 'c1', true))
  // On the map: the database keeps it in the list.
  await assert.rejects(setCacheArchived(createUpdateStub({ data: [{ id: 'c1', archived: false }], error: null }).client, 'c1', true))
  await assert.rejects(setCacheArchived(createUpdateStub({ data: null, error: { code: '42501' } }).client, 'c1', false))
})

test('loadMyCaches adds each cache’s totals from my_cache_stats', async () => {
  const { calls, client } = createSupabaseStub(
    { data: [{ id: 'a', is_active: true }, { id: 'b', is_active: true }], error: null },
    { data: [{ cache_id: 'a', find_count: 2, average_rating: '4.5', rating_count: 2 }], error: null },
  )
  const caches = await loadMyCaches(client, 'user-1')
  assert.ok(calls.some((call) => call[0] === 'rpc' && call[1] === 'my_cache_stats'))
  assert.deepEqual(caches.find((cache) => cache.id === 'a').stats, { finds: 2, averageRating: 4.5, ratingCount: 2 })
  // Not in the totals: nobody has found it yet.
  assert.deepEqual(caches.find((cache) => cache.id === 'b').stats, { finds: 0, averageRating: null, ratingCount: 0 })
})

test('loadMyCaches still shows the list when the totals fail', async () => {
  const { client } = createSupabaseStub({ data: [{ id: 'a', is_active: true }], error: null })
  const caches = await loadMyCaches(client, 'user-1')
  assert.equal(caches.length, 1)
  assert.equal(caches[0].stats, null)
})

// A fake client for the one-row cache_secrets lookup.
function createSecretStub(result) {
  const calls = []
  const query = {
    select(columns) {
      calls.push(['select', columns])
      return this
    },
    eq(column, value) {
      calls.push(['eq', column, value])
      return this
    },
    maybeSingle() {
      calls.push(['maybeSingle'])
      return Promise.resolve(result)
    },
  }
  return {
    calls,
    client: {
      from(table) {
        calls.push(['from', table])
        return query
      },
    },
  }
}

test('loadSecretCode reads one cache’s code from cache_secrets, not from caches', async () => {
  const { calls, client } = createSecretStub({ data: { secret_code: 'FXHNT8' }, error: null })

  assert.equal(await loadSecretCode(client, 'c1'), 'FXHNT8')
  assert.deepEqual(calls[0], ['from', 'cache_secrets'])
  assert.deepEqual(calls[1], ['select', 'secret_code'])
  assert.deepEqual(calls[2], ['eq', 'cache_id', 'c1'])
})

test('loadSecretCode throws when RLS hides the code or the request fails', async () => {
  await assert.rejects(loadSecretCode(createSecretStub({ data: null, error: null }).client, 'c1'))
  await assert.rejects(loadSecretCode(createSecretStub({ data: null, error: new Error('nope') }).client, 'c1'), /nope/)
})

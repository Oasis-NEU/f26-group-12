import assert from 'node:assert/strict'
import test from 'node:test'
import { describeCacheStats, loadMyCaches, loadSecretCode } from '../src/pages/myCachesData.js'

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

test('describeCacheStats shows the place, finds and average rating', () => {
  const place = 'Back Bay Fens'
  assert.equal(
    describeCacheStats({ location_name: place, stats: { finds: 3, averageRating: 4.25 } }),
    'Back Bay Fens · 3 finds · Rated 4.3 on average',
  )
  assert.equal(describeCacheStats({ location_name: place, stats: { finds: 1, averageRating: null } }), 'Back Bay Fens · 1 find')
  assert.equal(describeCacheStats({ location_name: null, stats: { finds: 0, averageRating: null } }), 'No finds yet')
})

test('describeCacheStats shows just the place when the totals didn’t load, never a false "No finds yet"', () => {
  assert.equal(describeCacheStats({ location_name: 'Back Bay Fens', stats: null }), 'Back Bay Fens')
  assert.equal(describeCacheStats({ location_name: '   ', stats: null }), '')
})

test('loadMyCaches adds each cache’s totals from my_cache_stats', async () => {
  const { calls, client } = createSupabaseStub(
    { data: [{ id: 'a', is_active: true }, { id: 'b', is_active: true }], error: null },
    { data: [{ cache_id: 'a', find_count: 2, average_rating: '4.5', rating_count: 2 }], error: null },
  )
  const caches = await loadMyCaches(client, 'user-1')
  assert.ok(calls.some((call) => call[0] === 'rpc' && call[1] === 'my_cache_stats'))
  assert.deepEqual(caches.find((cache) => cache.id === 'a').stats, { finds: 2, averageRating: 4.5 })
  // Not in the totals: nobody has found it yet.
  assert.deepEqual(caches.find((cache) => cache.id === 'b').stats, { finds: 0, averageRating: null })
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

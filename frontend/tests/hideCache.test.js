import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CODE_ALPHABET,
  checkPlaceForm,
  checkSlipForm,
  describeCreateError,
  describePlaceError,
  generateSecretCode,
  loadCacheToPlace,
  loadWaitingCaches,
  placeCache,
  readDraft,
  readHidden,
  saveDraft,
  saveHidden,
  startCache,
} from '../src/lib/hideCache.js'

test('secret codes are 6 characters from the slip alphabet', () => {
  for (let i = 0; i < 200; i += 1) {
    const code = generateSecretCode()
    assert.equal(code.length, 6)
    assert.ok([...code].every((char) => CODE_ALPHABET.includes(char)), code)
    assert.doesNotMatch(code, /[0O1IL]/)
  }
  // The same random numbers always give the same code.
  assert.equal(generateSecretCode((array) => array.fill(0)), 'AAAAAA')
  assert.equal(generateSecretCode((array) => array.fill(30)), '999999')
})

test('step 1 needs a name and a difficulty; step 2 needs a spot', () => {
  assert.deepEqual(checkSlipForm({ title: ' ', difficulty: null }), {
    title: 'Give your cache a name.',
    difficulty: 'Pick a difficulty.',
  })
  assert.deepEqual(checkSlipForm({ title: 'Fens fox', difficulty: 3 }), {})
  assert.deepEqual(checkPlaceForm({ position: null }), {
    position: 'Place the pin on the map, or use your current location.',
  })
  assert.deepEqual(checkPlaceForm({ position: { lat: 1, lng: 2 } }), {})
})

test('startCache sends tidy values (no spot) and returns the id and code', async () => {
  const calls = []
  const fake = {
    rpc: async (name, args) => {
      calls.push([name, args])
      return { data: { cache_id: 'c1', secret_code: 'K7MQ2X' }, error: null }
    },
  }
  const saved = await startCache(fake, {
    title: ' Fens fox ',
    description: '  ',
    difficulty: 3,
    hints: ['Under the bridge', '  ', 'Look up'],
    secretCode: 'K7MQ2X',
  })
  assert.deepEqual(saved, { cacheId: 'c1', secretCode: 'K7MQ2X' })
  assert.deepEqual(calls, [
    [
      'start_cache',
      {
        p_title: 'Fens fox',
        p_difficulty: 3,
        p_description: null,
        p_hints: ['Under the bridge', 'Look up'],
        p_secret_code: 'K7MQ2X',
      },
    ],
  ])
})

test('placeCache sends the spot, a tidy place name and the photo', async () => {
  const calls = []
  const fake = {
    rpc: async (name, args) => {
      calls.push([name, args])
      return { data: null, error: null }
    },
  }
  const path = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.jpg'
  await placeCache(fake, { cacheId: 'c1', position: { lat: 42.34, lng: -71.09 }, locationName: '  ', image: path })
  await placeCache(fake, { cacheId: 'c1', position: { lat: 42.34, lng: -71.09 }, locationName: ' Back Bay Fens ' })
  assert.deepEqual(calls, [
    ['place_cache', { p_cache_id: 'c1', p_latitude: 42.34, p_longitude: -71.09, p_location_name: null, p_image: path }],
    [
      'place_cache',
      { p_cache_id: 'c1', p_latitude: 42.34, p_longitude: -71.09, p_location_name: 'Back Bay Fens', p_image: null },
    ],
  ])
  const failing = { rpc: async () => ({ data: null, error: { message: 'Nothing was placed.' } }) }
  await assert.rejects(placeCache(failing, { cacheId: 'c1', position: { lat: 1, lng: 2 }, locationName: '' }))
})

test('place_cache errors become what the page shows', () => {
  assert.equal(describePlaceError({ message: 'Nothing was placed.' }).kind, 'placed')
  const signedOut = describePlaceError({ message: 'You need to be logged in to place a cache.' })
  assert.equal(signedOut.kind, 'signed-out')
  assert.match(signedOut.message, /place this cache/)
  assert.equal(describePlaceError(Object.assign(new Error('aborted'), { name: 'AbortError' })).kind, 'timeout')
  assert.equal(describePlaceError(new TypeError('Failed to fetch')).kind, 'network')
})

// A stand-in for supabase.from(...): records each call and answers with result.
function fakeTable(result, calls) {
  const query = {
    select: (...args) => (calls.push(['select', ...args]), query),
    eq: (...args) => (calls.push(['eq', ...args]), query),
    is: (...args) => (calls.push(['is', ...args]), query),
    order: (...args) => (calls.push(['order', ...args]), query),
    limit: (...args) => (calls.push(['limit', ...args]), query),
    maybeSingle: () => (calls.push(['maybeSingle']), Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return { from: (table) => (calls.push(['from', table]), query) }
}

test('loadWaitingCaches counts your listed caches with no spot, with the newest, and is none on errors', async () => {
  const calls = []
  const result = { data: [{ id: 'c9', title: 'Husky Hideout', extra: 1 }], count: 2, error: null }
  assert.deepEqual(await loadWaitingCaches(fakeTable(result, calls), 'u1'), {
    count: 2,
    latest: { id: 'c9', title: 'Husky Hideout' },
  })
  assert.deepEqual(calls, [
    ['from', 'caches'],
    ['select', 'id,title', { count: 'exact' }],
    ['eq', 'created_by', 'u1'],
    ['is', 'placed_at', null],
    ['eq', 'archived', false],
    ['order', 'created_at', { ascending: false }],
    ['limit', 1],
  ])
  const none = { count: 0, latest: null }
  assert.deepEqual(await loadWaitingCaches(fakeTable({ data: [], count: 0, error: null }, []), 'u1'), none)
  assert.deepEqual(await loadWaitingCaches(fakeTable({ data: null, count: null, error: { message: 'no' } }, []), 'u1'), none)
})

test('loadCacheToPlace never asks for the secret code', async () => {
  const calls = []
  const cache = { id: 'c1', title: 'Fens fox', placed_at: null, created_by: 'u1' }
  assert.deepEqual(await loadCacheToPlace(fakeTable({ data: cache, error: null }, calls), 'c1'), cache)
  const columns = calls.find(([name]) => name === 'select')[1]
  assert.doesNotMatch(columns, /secret/)
  assert.match(columns, /placed_at/)
  assert.equal(await loadCacheToPlace(fakeTable({ data: null, error: null }, []), 'nope'), null)
  await assert.rejects(loadCacheToPlace(fakeTable({ data: null, error: { message: 'down' } }, []), 'c1'))
})

test('create_cache errors become what the page shows', () => {
  assert.equal(describeCreateError({ message: 'You need to be logged in to add a cache.' }).kind, 'signed-out')
  assert.equal(describeCreateError(Object.assign(new Error('aborted'), { name: 'AbortError' })).kind, 'timeout')
  assert.equal(describeCreateError({ message: 'You can hide up to 10 caches a day. Try again tomorrow.' }).kind, 'limit')
  assert.equal(describeCreateError(new TypeError('Failed to fetch')).kind, 'network')
  assert.equal(describeCreateError({ message: 'something else' }).kind, 'other')
})

test('a saved draft comes back cleaned up', () => {
  const store = new Map()
  globalThis.window = {
    sessionStorage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
      removeItem: (key) => store.delete(key),
    },
  }
  saveDraft({
    title: 'Fens fox',
    position: { lat: 42.3, lng: -71.1 },
    difficulty: 9,
    hints: ['a', 'b', 'c', 'd'],
    secretCode: 'OOPS10',
  })
  const draft = readDraft()
  assert.equal(draft.title, 'Fens fox')
  // The spot is step 2's, so a draft never keeps one.
  assert.equal(draft.position, undefined)
  assert.equal(draft.difficulty, null)
  assert.deepEqual(draft.hints, ['a', 'b', 'c'])
  assert.equal(draft.secretCode, null)
  delete globalThis.window
})

test('"Your slip is ready" comes back for the tab, and a broken one is ignored', () => {
  const store = new Map()
  globalThis.window = {
    sessionStorage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
      removeItem: (key) => store.delete(key),
    },
  }
  saveHidden({ cacheId: 'c1', secretCode: 'K7MQ2X', title: 'Fens fox' })
  assert.deepEqual(readHidden(), { cacheId: 'c1', secretCode: 'K7MQ2X', title: 'Fens fox' })
  saveHidden({ cacheId: 'c1', secretCode: 'K7', title: 'Fens fox' })
  assert.equal(readHidden(), null)
  delete globalThis.window
})

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  bringBackCache,
  describeSaveError,
  formSnapshot,
  loadCacheForEdit,
  NothingSavedError,
  photoSnapshot,
  prepareCacheEdits,
  saveCacheEdits,
  takeDownCache,
} from '../src/pages/editCacheData.js'

// A fake Supabase client. Every query records its calls and resolves to the
// next result in `results`, in order.
function createSupabaseStub(results) {
  const calls = []
  let next = 0

  function makeQuery() {
    const query = {}
    for (const method of ['select', 'eq', 'gt', 'order', 'update', 'upsert', 'insert', 'delete', 'maybeSingle', 'abortSignal']) {
      query[method] = (...args) => {
        calls.push([method, ...args])
        return query
      }
    }
    query.then = (resolve, reject) =>
      Promise.resolve(results[next++] ?? { data: null, error: null }).then(resolve, reject)
    return query
  }

  return {
    calls,
    client: {
      from(table) {
        calls.push(['from', table])
        return makeQuery()
      },
      rpc(name, args) {
        calls.push(['rpc', name, args])
        return makeQuery()
      },
    },
  }
}

// What a working update sends back: the changed row (asked for with .select).
const CHANGED = { data: [{ id: 'c1' }], error: null }
const NONE_CHANGED = { data: [], error: null }

const validForm = {
  title: '  fens fox ',
  description: '',
  locationName: 'Back Bay Fens',
  difficulty: 3,
  position: { lat: 42.34, lng: -71.09 },
  hints: ['Follow the path along the water.', '  ', 'Look low.'],
}

test('loadCacheForEdit returns the cache, its secret code, and its hint texts in order', async () => {
  const { calls, client } = createSupabaseStub([
    { data: { id: 'c1', title: 'fens fox' }, error: null },
    { data: [{ hint_order: 1, hint_text: 'A' }, { hint_order: 2, hint_text: 'B' }], error: null },
    { data: { secret_code: 'ABC234' }, error: null },
  ])

  const result = await loadCacheForEdit(client, 'c1')

  assert.deepEqual(result, {
    cache: { id: 'c1', title: 'fens fox', secret_code: 'ABC234' },
    hints: ['A', 'B'],
  })
  assert.deepEqual(calls[0], ['from', 'caches'])
  assert.ok(!calls[1][1].includes('secret_code'), 'caches no longer has a secret_code column')
  assert.ok(calls.some((call) => call[0] === 'from' && call[1] === 'cache_secrets'))
  assert.ok(calls.some((call) => call[0] === 'order' && call[1] === 'hint_order'))
})

test('loadCacheForEdit gives a null secret code when RLS hides it', async () => {
  const { client } = createSupabaseStub([
    { data: { id: 'c1', title: 'fens fox' }, error: null },
    { data: [], error: null },
    { data: null, error: null },
  ])

  const result = await loadCacheForEdit(client, 'c1')

  assert.equal(result.cache.secret_code, null)
})

test('loadCacheForEdit returns null for a cache that does not exist', async () => {
  const { client } = createSupabaseStub([{ data: null, error: null }])

  assert.equal(await loadCacheForEdit(client, 'missing'), null)
})

test('prepareCacheEdits trims text, nulls empty optional fields, and compacts hints', () => {
  const { values, hints, errors } = prepareCacheEdits(validForm)

  assert.equal(errors, undefined)
  assert.deepEqual(values, {
    title: 'fens fox',
    description: null,
    location_name: 'Back Bay Fens',
    difficulty: 3,
    latitude: 42.34,
    longitude: -71.09,
  })
  assert.deepEqual(hints, ['Follow the path along the water.', 'Look low.'])
})

test('prepareCacheEdits never includes secret_code or is_active in the update', () => {
  const { values } = prepareCacheEdits({ ...validForm, secret_code: 'HACKED', is_active: false })

  assert.ok(!('secret_code' in values))
  assert.ok(!('is_active' in values))
})

test('prepareCacheEdits reports missing name, bad difficulty, and missing pin', () => {
  const { errors } = prepareCacheEdits({
    ...validForm,
    title: '   ',
    difficulty: 7,
    position: null,
  })

  assert.deepEqual(Object.keys(errors).sort(), ['difficulty', 'position', 'title'])
})

test('prepareCacheEdits for a cache not placed yet needs no pin and saves no spot', () => {
  const { values, errors } = prepareCacheEdits({ ...validForm, position: null }, { placed: false })

  assert.equal(errors, undefined)
  assert.equal(values.latitude, null)
  assert.equal(values.longitude, null)
  // Even if a position were in the form, an unplaced cache's spot stays empty.
  assert.equal(prepareCacheEdits(validForm, { placed: false }).values.latitude, null)
})

test('saveCacheEdits saves the details and hints together with update_cache', async () => {
  const { calls, client } = createSupabaseStub([{ data: null, error: null }])
  const { values, hints } = prepareCacheEdits(validForm)

  await saveCacheEdits(client, 'c1', values, hints)

  assert.equal(calls.length, 1, 'one request, so it all saves or none of it does')
  const [method, name, args] = calls[0]
  assert.equal(method, 'rpc')
  assert.equal(name, 'update_cache')
  assert.deepEqual(args, {
    p_cache_id: 'c1',
    p_title: 'fens fox',
    p_latitude: 42.34,
    p_longitude: -71.09,
    p_difficulty: 3,
    p_description: null,
    p_location_name: 'Back Bay Fens',
    p_hints: ['Follow the path along the water.', 'Look low.'],
    // The photo is left as it is unless the page says it changed.
    p_change_image: false,
    p_image: null,
  })
  assert.ok(!('p_secret_code' in args) && !('p_is_active' in args))
})

test('saveCacheEdits changes or removes the photo only when asked', async () => {
  const path = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.jpg'
  const { calls, client } = createSupabaseStub([
    { data: null, error: null },
    { data: null, error: null },
    { data: null, error: null },
  ])
  const { values, hints } = prepareCacheEdits(validForm)
  await saveCacheEdits(client, 'c1', { ...values, change_image: true, image: path }, hints)
  await saveCacheEdits(client, 'c1', { ...values, change_image: true, image: null }, hints)
  await saveCacheEdits(client, 'c1', { ...values, change_image: false, image: path }, hints)
  assert.deepEqual(
    calls.map(([, , args]) => [args.p_change_image, args.p_image]),
    [
      [true, path],
      [true, null],
      [false, null],
    ],
  )
})

test('photoSnapshot tells whether the photo changed', () => {
  assert.equal(photoSnapshot(null), null)
  assert.equal(photoSnapshot({ kind: 'saved', path: 'a/b.jpg' }), 'a/b.jpg')
  assert.equal(photoSnapshot({ kind: 'uploaded', path: 'a/c.jpg' }), 'a/c.jpg')
  assert.equal(photoSnapshot({ kind: 'new' }), 'new')
})

test('saveCacheEdits sends no hints as an empty list', async () => {
  const { calls, client } = createSupabaseStub([{ data: null, error: null }])
  const { values } = prepareCacheEdits({ ...validForm, hints: [''] })
  await saveCacheEdits(client, 'c1', values, [])
  assert.deepEqual(calls[0][2].p_hints, [])
})

test('saveCacheEdits throws the database error', async () => {
  const { client } = createSupabaseStub([{ data: null, error: { message: 'boom' } }])
  const { values, hints } = prepareCacheEdits(validForm)
  await assert.rejects(saveCacheEdits(client, 'c1', values, hints), { message: 'boom' })
})

test('saveCacheEdits turns "Nothing was saved." (not their cache) into NothingSavedError', async () => {
  const { client } = createSupabaseStub([{ data: null, error: { message: 'Nothing was saved.' } }])
  const { values, hints } = prepareCacheEdits(validForm)
  await assert.rejects(saveCacheEdits(client, 'c1', values, hints), NothingSavedError)
})

test('saveCacheEdits passes the time limit signal on', async () => {
  const { calls, client } = createSupabaseStub([{ data: null, error: null }])
  const { values, hints } = prepareCacheEdits(validForm)
  const signal = new AbortController().signal
  await saveCacheEdits(client, 'c1', values, hints, signal)
  assert.ok(calls.some((call) => call[0] === 'abortSignal' && call[1] === signal))
})

test('describeSaveError tells expired logins, time-outs and blocked saves apart', () => {
  assert.equal(describeSaveError({ code: 'PGRST301', message: 'JWT expired' }).kind, 'signed-out')
  assert.equal(describeSaveError({ status: 401 }).kind, 'signed-out')
  const timeout = describeSaveError(Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' }))
  assert.equal(timeout.kind, 'timeout')
  assert.match(timeout.message, /signal/)
  assert.equal(describeSaveError(new NothingSavedError()).kind, 'not-saved')
  assert.equal(describeSaveError(new Error('boom')).kind, 'other')
})

test('formSnapshot ignores extra spaces and blank hint boxes, but notices real changes', () => {
  const loaded = { ...validForm, hints: ['Follow the path along the water.'] }

  assert.equal(formSnapshot(loaded), formSnapshot({ ...loaded, title: 'fens fox', hints: [...loaded.hints, ' '] }))
  assert.notEqual(formSnapshot(loaded), formSnapshot({ ...loaded, title: 'fens fox 2' }))
  assert.notEqual(formSnapshot(loaded), formSnapshot({ ...loaded, position: { lat: 42.35, lng: -71.09 } }))
  assert.notEqual(formSnapshot(loaded), formSnapshot({ ...loaded, hints: ['Look low.'] }))
})

test('takeDownCache sets is_active to false instead of deleting, and checks a row changed', async () => {
  const { calls, client } = createSupabaseStub([CHANGED])

  await takeDownCache(client, 'c1')

  assert.ok(calls.some((call) => call[0] === 'update' && call[1].is_active === false))
  assert.ok(calls.some((call) => call[0] === 'select' && call[1] === 'id'))
  assert.ok(!calls.some((call) => call[0] === 'delete'))
})

test('takeDownCache fails when no row changed (RLS blocked it without an error)', async () => {
  const { client } = createSupabaseStub([NONE_CHANGED])

  await assert.rejects(takeDownCache(client, 'c1'), NothingSavedError)
})

test('bringBackCache sets is_active back to true on that cache only', async () => {
  const { calls, client } = createSupabaseStub([CHANGED])

  await bringBackCache(client, 'c1')

  assert.deepEqual(calls[0], ['from', 'caches'])
  const update = calls.find((call) => call[0] === 'update')
  assert.deepEqual(update[1], { is_active: true })
  assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'id' && call[2] === 'c1'))
  assert.ok(calls.some((call) => call[0] === 'select' && call[1] === 'id'))
  assert.ok(!calls.some((call) => call[0] === 'delete'))
})

test('bringBackCache throws if the update fails', async () => {
  const { client } = createSupabaseStub([{ data: null, error: new Error('denied') }])

  await assert.rejects(bringBackCache(client, 'c1'), /denied/)
})

test('bringBackCache fails when no row changed', async () => {
  const { client } = createSupabaseStub([NONE_CHANGED])

  await assert.rejects(bringBackCache(client, 'c1'), NothingSavedError)
})

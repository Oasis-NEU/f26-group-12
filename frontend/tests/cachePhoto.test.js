import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PhotoCheckError,
  PhotoError,
  cachePhotoUrl,
  checkChosenFile,
  checkPhoto,
  describePhotoError,
  fitSize,
  isStoragePhoto,
  removeCachePhoto,
  thumbPath,
} from '../src/lib/cachePhoto.js'

const BASE = 'https://example.supabase.co'
const PATH = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.jpg'

test('cachePhotoUrl links checked photos and their small copies', () => {
  assert.equal(cachePhotoUrl(PATH, { base: BASE }), `${BASE}/storage/v1/object/public/cache-photos/${PATH}`)
  assert.equal(
    cachePhotoUrl(PATH, { thumb: true, base: `${BASE}/` }),
    `${BASE}/storage/v1/object/public/cache-photos/${PATH.replace('.jpg', '-thumb.jpg')}`,
  )
})

test('cachePhotoUrl keeps the site’s own photos and ignores anything else', () => {
  assert.equal(cachePhotoUrl('/assets/krentzman-quad.jpeg', { base: BASE }), '/assets/krentzman-quad.jpeg')
  assert.equal(cachePhotoUrl('/assets/krentzman-quad.jpeg', { thumb: true, base: BASE }), '/assets/krentzman-quad.jpeg')
  for (const image of [
    null,
    undefined,
    '',
    'https://evil.example/x.jpg',
    '//evil.example/x.jpg',
    'javascript:alert(1)',
    `${PATH}?x=1`,
    '/assets/../secret.jpg',
    PATH.replace('.jpg', '-thumb.jpg'),
  ]) {
    assert.equal(cachePhotoUrl(image, { base: BASE }), null, String(image))
  }
  // No Supabase address: no link (rather than a broken one).
  assert.equal(cachePhotoUrl(PATH, { base: '' }), null)
})

test('isStoragePhoto and thumbPath', () => {
  assert.ok(isStoragePhoto(PATH))
  assert.ok(!isStoragePhoto('/assets/krentzman-quad.jpeg'))
  assert.equal(thumbPath(PATH), PATH.replace(/\.jpg$/, '-thumb.jpg'))
})

test('fitSize shrinks the longer side and never enlarges', () => {
  assert.deepEqual(fitSize(4032, 3024, 1600), { width: 1600, height: 1200 })
  assert.deepEqual(fitSize(3024, 4032, 800), { width: 600, height: 800 })
  assert.deepEqual(fitSize(640, 480, 1600), { width: 640, height: 480 })
  assert.deepEqual(fitSize(10000, 1, 800), { width: 800, height: 1 })
})

test('checkChosenFile refuses files that aren’t photos or are far too big', () => {
  assert.throws(() => checkChosenFile(null), { kind: 'not-image' })
  assert.throws(() => checkChosenFile({ type: 'application/pdf', size: 10 }), { kind: 'not-image' })
  assert.throws(() => checkChosenFile({ type: 'image/png', size: 31 * 1024 * 1024 }), { kind: 'too-big' })
  assert.doesNotThrow(() => checkChosenFile({ type: 'image/heic', size: 3_000_000 }))
  // Some phones send no type: it's tried.
  assert.doesNotThrow(() => checkChosenFile({ type: '', size: 3_000_000 }))
})

// A stand-in for supabase.functions.invoke, answering with `answer`.
function fakeFunctions(answer) {
  const calls = []
  return {
    calls,
    client: {
      functions: {
        invoke: async (name, options) => {
          calls.push([name, options])
          return answer
        },
      },
    },
  }
}

const prepared = { full: new Blob(['f'], { type: 'image/jpeg' }), thumb: new Blob(['t'], { type: 'image/jpeg' }) }

test('checkPhoto sends both copies and returns the saved path', async () => {
  const { calls, client } = fakeFunctions({ data: { status: 'ok', path: PATH }, error: null })
  const signal = new AbortController().signal
  assert.equal(await checkPhoto(client, prepared, signal), PATH)
  const [name, options] = calls[0]
  assert.equal(name, 'check-cache-photo')
  assert.equal(options.signal, signal)
  assert.ok(options.body instanceof FormData)
  assert.equal(options.body.get('photo').size, 1)
  assert.equal(options.body.get('thumb').size, 1)
})

test('checkPhoto: a refused photo, and an answer that isn’t a checked path', async () => {
  await assert.rejects(
    checkPhoto(fakeFunctions({ data: { status: 'refused', reason: 'sexual' }, error: null }).client, prepared),
    (error) => error instanceof PhotoCheckError && error.kind === 'refused' && error.reason === 'sexual',
  )
  await assert.rejects(
    checkPhoto(fakeFunctions({ data: { status: 'ok', path: 'https://evil.example/x.jpg' }, error: null }).client, prepared),
    { kind: 'unavailable' },
  )
})

test('checkPhoto reads the function’s reason from an error answer', async () => {
  const httpError = (status, body) => ({
    name: 'FunctionsHttpError',
    context: { status, json: async () => body },
  })
  for (const [status, reason, kind] of [
    [429, 'daily-limit', 'daily-limit'],
    [401, 'signed-out', 'signed-out'],
    [413, 'too-big', 'too-big'],
    [503, 'unavailable', 'unavailable'],
    [500, 'anything', 'unavailable'],
  ]) {
    const { client } = fakeFunctions({ data: null, error: httpError(status, { status: 'error', reason }) })
    await assert.rejects(checkPhoto(client, prepared), { kind }, reason)
  }
  // The gateway's own 401 (not JSON).
  const gateway = { name: 'FunctionsHttpError', context: { status: 401, json: async () => JSON.parse('<') } }
  await assert.rejects(checkPhoto(fakeFunctions({ data: null, error: gateway }).client, prepared), { kind: 'signed-out' })
})

test('checkPhoto: no connection, and running out of time', async () => {
  const offline = { name: 'FunctionsFetchError', context: new TypeError('Failed to fetch') }
  await assert.rejects(checkPhoto(fakeFunctions({ data: null, error: offline }).client, prepared), { kind: 'network' })
  const aborted = { name: 'FunctionsFetchError', context: Object.assign(new Error('aborted'), { name: 'AbortError' }) }
  await assert.rejects(checkPhoto(fakeFunctions({ data: null, error: aborted }).client, prepared), { kind: 'timeout' })
})

test('describePhotoError has a message for every kind', () => {
  const kinds = ['not-image', 'unreadable', 'too-big', 'refused', 'daily-limit', 'signed-out', 'timeout', 'network', 'unavailable']
  const messages = kinds.map((kind) => describePhotoError({ kind }))
  assert.equal(new Set(messages).size, kinds.length)
  assert.equal(describePhotoError(new PhotoError('too-big')), describePhotoError({ kind: 'too-big' }))
  assert.match(describePhotoError(new Error('?')), /can’t be checked right now/)
  // No word for what Claude saw: it only says the photo can't be used.
  assert.doesNotMatch(describePhotoError(new PhotoCheckError('refused', 'sexual')), /sexual/)
})

test('removeCachePhoto deletes the photo and its small copy, and never throws', async () => {
  const removed = []
  const client = {
    storage: {
      from: (bucket) => ({
        remove: async (paths) => {
          removed.push([bucket, paths])
          throw new Error('offline')
        },
      }),
    },
  }
  await removeCachePhoto(client, PATH)
  await removeCachePhoto(client, '/assets/krentzman-quad.jpeg')
  assert.deepEqual(removed, [['cache-photos', [PATH, thumbPath(PATH)]]])
})

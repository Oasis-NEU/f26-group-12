import assert from 'node:assert/strict'
import test from 'node:test'
import {
  SITE_PHOTO_CREDITS,
  PhotoError,
  PhotoUploadError,
  cachePhotoUrl,
  checkChosenFile,
  describePhotoError,
  fitSize,
  isStoragePhoto,
  removeCachePhoto,
  sitePhotoCredit,
  thumbPath,
  uploadPhoto,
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

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const PHOTO_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
const prepared = { full: new Blob(['f'], { type: 'image/jpeg' }), thumb: new Blob(['t'], { type: 'image/jpeg' }) }

// A stand-in for the Supabase client: a session (or none), and storage that
// answers each upload with the next of `answers` (or waits forever when the
// answer is 'hang').
function fakeClient({ userId = USER, answers = [] } = {}) {
  const calls = []
  return {
    calls,
    client: {
      auth: { getSession: async () => ({ data: { session: userId ? { user: { id: userId } } : null } }) },
      storage: {
        from: (bucket) => ({
          upload: (path, body, options) => {
            calls.push(['upload', bucket, path, body, options])
            const answer = answers.shift() ?? { data: { path }, error: null }
            return answer === 'hang' ? new Promise(() => {}) : Promise.resolve(answer)
          },
          remove: async (paths) => {
            calls.push(['remove', bucket, paths])
            return { data: [], error: null }
          },
        }),
      },
    },
  }
}

test('uploadPhoto puts both copies in the hider’s folder and returns the path', async () => {
  const { calls, client } = fakeClient()
  const path = await uploadPhoto(client, prepared, { makeId: () => PHOTO_ID })
  assert.equal(path, `${USER}/${PHOTO_ID}.jpg`)
  assert.ok(isStoragePhoto(path))
  assert.deepEqual(
    calls.map(([what, bucket, where, body]) => [what, bucket, where, body]),
    [
      ['upload', 'cache-photos', path, prepared.full],
      ['upload', 'cache-photos', thumbPath(path), prepared.thumb],
    ],
  )
  // JPEG, cached for a year, never replacing another file.
  assert.deepEqual(calls[0][4], { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false })
})

test('uploadPhoto needs someone logged in', async () => {
  const { calls, client } = fakeClient({ userId: null })
  await assert.rejects(uploadPhoto(client, prepared), { kind: 'signed-out' })
  assert.equal(calls.length, 0)
})

test('uploadPhoto: a failed small copy removes the photo too', async () => {
  const { calls, client } = fakeClient({ answers: [undefined, { data: null, error: { statusCode: '500', message: 'boom' } }] })
  await assert.rejects(uploadPhoto(client, prepared, { makeId: () => PHOTO_ID }), { kind: 'unavailable' })
  assert.deepEqual(calls.at(-1), ['remove', 'cache-photos', [`${USER}/${PHOTO_ID}.jpg`]])
})

test('uploadPhoto turns storage errors into what the page shows', async () => {
  for (const [error, kind] of [
    [{ statusCode: '413', message: 'The object exceeded the maximum allowed size' }, 'too-big'],
    [{ statusCode: '401', message: 'jwt expired' }, 'signed-out'],
    [{ name: 'StorageUnknownError', message: 'Failed to fetch' }, 'network'],
    [{ statusCode: '403', message: 'new row violates row-level security policy' }, 'unavailable'],
  ]) {
    const { client } = fakeClient({ answers: [{ data: null, error }] })
    await assert.rejects(uploadPhoto(client, prepared), { kind }, error.message)
  }
})

test('uploadPhoto gives up after the time limit', async () => {
  const { client } = fakeClient({ answers: ['hang'] })
  await assert.rejects(uploadPhoto(client, prepared, { timeoutMs: 10 }), (error) => error instanceof PhotoUploadError && error.kind === 'timeout')
})

test('describePhotoError has a message for every kind', () => {
  const kinds = ['not-image', 'unreadable', 'too-big', 'signed-out', 'timeout', 'network', 'unavailable']
  const messages = kinds.map((kind) => describePhotoError({ kind }))
  assert.equal(new Set(messages).size, kinds.length)
  assert.equal(describePhotoError(new PhotoError('too-big')), describePhotoError({ kind: 'too-big' }))
  assert.match(describePhotoError(new Error('?')), /couldn’t be uploaded/)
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

test('Commons site photos have a credit; uploads and team photos have none', () => {
  assert.deepEqual(sitePhotoCredit('/assets/isec-bridge.jpeg'), {
    author: 'Edward Orde',
    license: 'CC BY-SA 4.0',
    page: 'https://commons.wikimedia.org/wiki/File:Northeastern_ISEC_from_bridge.jpg',
  })
  assert.equal(sitePhotoCredit('/assets/snell-library.jpeg'), null)
  assert.equal(sitePhotoCredit('11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.jpg'), null)
  assert.equal(sitePhotoCredit(null), null)
  // Every credited photo is a path the site (and the database) accepts.
  for (const path of Object.keys(SITE_PHOTO_CREDITS)) assert.equal(cachePhotoUrl(path), path)
})

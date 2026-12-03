// The check-cache-photo Edge Function's rules (supabase/functions/
// check-cache-photo/rules.ts). Node runs the TypeScript file directly.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DAILY_CHECKS,
  MAX_PHOTO_BYTES,
  MAX_THUMB_BYTES,
  VERDICT_SCHEMA,
  checkFiles,
  isJpeg,
  photoPaths,
  readVerdict,
  toBase64,
} from '../../supabase/functions/check-cache-photo/rules.ts'

const jpeg = (size = 10) => {
  const bytes = new Uint8Array(size)
  bytes.set([0xff, 0xd8, 0xff])
  return bytes
}

test('checkFiles wants two JPEGs within the limits', () => {
  assert.equal(checkFiles(jpeg(), jpeg()), null)
  assert.equal(checkFiles(null, jpeg())?.reason, 'missing')
  assert.equal(checkFiles(jpeg(), null)?.reason, 'missing')
  assert.equal(checkFiles(jpeg(MAX_PHOTO_BYTES + 1), jpeg())?.reason, 'too-big')
  assert.equal(checkFiles(jpeg(), jpeg(MAX_THUMB_BYTES + 1))?.reason, 'too-big')
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0])
  assert.equal(checkFiles(png, jpeg())?.reason, 'not-jpeg')
  assert.ok(isJpeg(jpeg()) && !isJpeg(new Uint8Array([0xff, 0xd8])))
  assert.ok(DAILY_CHECKS > 0)
})

test('photoPaths puts both files in the user’s folder, matching the database rule', () => {
  const user = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  const id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
  const paths = photoPaths(user, id)
  assert.equal(paths.photo, `${user}/${id}.jpg`)
  assert.equal(paths.thumb, `${user}/${id}-thumb.jpg`)
  // The caches.image check in supabase/changes/2026-12-03_cache-photos.sql.
  assert.match(paths.photo, /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/)
})

const answer = (text, stop_reason = 'end_turn') => ({ stop_reason, content: [{ type: 'text', text }] })

test('readVerdict: only a clear yes is OK', () => {
  assert.deepEqual(readVerdict(answer('{"ok":true,"reason":"none"}')), { ok: true, reason: 'none' })
  assert.deepEqual(readVerdict(answer('{"ok":false,"reason":"violence"}')), { ok: false, reason: 'violence' })
  // Mixed signals count as not OK.
  assert.deepEqual(readVerdict(answer('{"ok":true,"reason":"sexual"}')), { ok: false, reason: 'sexual' })
  assert.deepEqual(readVerdict(answer('{"ok":false,"reason":"none"}')), { ok: false, reason: 'other' })
  // A refusal is a no; anything unreadable can't be trusted either way.
  assert.deepEqual(readVerdict({ stop_reason: 'refusal', content: [] }), { ok: false, reason: 'other' })
  for (const response of [
    answer('{"ok":true,"reason":"none"}', 'max_tokens'),
    answer('not json'),
    answer('{"ok":"yes","reason":"none"}'),
    answer('{"ok":true,"reason":"fine"}'),
    { stop_reason: 'end_turn', content: [] },
  ]) {
    assert.deepEqual(readVerdict(response), { ok: false, reason: 'unchecked' })
  }
  assert.equal(VERDICT_SCHEMA.additionalProperties, false)
})

test('toBase64 matches Node’s, even for big files', () => {
  const bytes = new Uint8Array(200_000).map((_, i) => (i * 31) % 256)
  assert.equal(toBase64(bytes), Buffer.from(bytes).toString('base64'))
})

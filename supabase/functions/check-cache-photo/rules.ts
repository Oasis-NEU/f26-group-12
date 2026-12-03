// The parts of check-cache-photo that don't need Deno, Supabase or the
// network, so they can be tested with Node (frontend/tests/
// checkCachePhoto.test.js). index.ts uses them.

// What the browser sends (frontend/src/lib/cachePhoto.js makes them): two
// JPEGs of the same photo, already shrunk and re-encoded (which drops the
// photo's location data).
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024 // the bucket's own limit too
export const MAX_THUMB_BYTES = 400 * 1024
// Checks per person per day. Each one is a Claude request, so this keeps
// anyone from running up the bill.
export const DAILY_CHECKS = 20

export type Problem = { status: number; reason: string; message: string }

// JPEG files start with the bytes FF D8 FF.
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
}

// null if the two files are fine to check, otherwise what's wrong.
export function checkFiles(photo: Uint8Array | null, thumb: Uint8Array | null): Problem | null {
  if (!photo || !thumb) {
    return { status: 400, reason: 'missing', message: 'Send the photo and its small copy.' }
  }
  if (photo.length > MAX_PHOTO_BYTES || thumb.length > MAX_THUMB_BYTES) {
    return { status: 413, reason: 'too-big', message: 'That photo is too big.' }
  }
  if (!isJpeg(photo) || !isJpeg(thumb)) {
    return { status: 415, reason: 'not-jpeg', message: 'Photos have to be JPEGs.' }
  }
  return null
}

// Where a checked photo is saved in the cache-photos bucket. The folder is
// the hider's user id (the database only lets a cache use photos from its
// own hider's folder); caches.image holds the first path.
export function photoPaths(userId: string, photoId: string) {
  return { photo: `${userId}/${photoId}.jpg`, thumb: `${userId}/${photoId}-thumb.jpg` }
}

export const SYSTEM_PROMPT = `You review photos that students attach to caches on HuskyCache, a website for hiding and finding small containers around a university campus. A cache photo normally shows a place: a building, a path, a bench, a tree, a statue, a room. Everyone can see these photos, including new students.

Decide whether the photo is OK to show publicly. It is NOT OK if it contains any of:
- sexual: nudity, sexual acts, or sexually suggestive content
- violence: graphic violence, gore, or serious injury
- hate: hateful symbols, slurs, or gestures aimed at a group
- other: anything else plainly inappropriate for a public campus website, such as obscene gestures or drug use as the subject

Ordinary photos are OK, including ones with people in the background, text on signs, food, pets, or messy rooms.

You are given two images. They should be the same photo at two sizes. If they clearly show different things, answer "mismatch", even if both are fine on their own.

Answer only with the JSON object asked for. "reason" is "none" when ok is true.`

// The answer Claude has to give (structured output), so it can be read
// without guessing.
export const VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    reason: { type: 'string', enum: ['none', 'sexual', 'violence', 'hate', 'mismatch', 'other'] },
  },
  required: ['ok', 'reason'],
  additionalProperties: false,
}

export type Verdict = { ok: boolean; reason: string }

type ResponseLike = {
  stop_reason?: string | null
  content?: Array<{ type: string; text?: string }>
}

// Claude's answer as { ok, reason }. Anything unexpected (a refusal, cut
// off, unreadable JSON) counts as not OK: a photo is only shown when the
// check clearly said yes.
export function readVerdict(response: ResponseLike): Verdict {
  if (response.stop_reason === 'refusal') return { ok: false, reason: 'other' }
  if (response.stop_reason !== 'end_turn') return { ok: false, reason: 'unchecked' }
  const text = (response.content ?? [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('')
  try {
    const answer = JSON.parse(text)
    const reasons = VERDICT_SCHEMA.properties.reason.enum
    if (typeof answer?.ok !== 'boolean' || !reasons.includes(answer.reason)) {
      return { ok: false, reason: 'unchecked' }
    }
    if (answer.ok && answer.reason !== 'none') return { ok: false, reason: answer.reason }
    return { ok: answer.ok, reason: answer.ok ? 'none' : answer.reason === 'none' ? 'other' : answer.reason }
  } catch {
    return { ok: false, reason: 'unchecked' }
  }
}

// Base64 for the Claude request, in chunks (spreading a large array into
// String.fromCharCode at once overflows the call stack).
export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

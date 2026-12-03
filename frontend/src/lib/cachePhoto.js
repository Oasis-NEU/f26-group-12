// Cache photos: getting a photo ready on the device, having it checked, and
// turning what's saved in caches.image into a link to show.
//
// How a photo gets onto a cache:
//   1. preparePhoto shrinks the chosen file on this device and saves it again
//      as two JPEGs (1600px for the cache page, 800px for cards). Saving it
//      again drops everything but the picture, including where it was taken.
//   2. checkPhoto sends both to the check-cache-photo Edge Function
//      (supabase/functions/check-cache-photo), which has Claude check the
//      photo is OK to show and only then saves it to the cache-photos
//      bucket. It answers with the photo's path, "<user id>/<photo id>.jpg".
//   3. That path goes in caches.image (create_cache or update_cache). The
//      database only accepts a path that's in the bucket, in the hider's own
//      folder (supabase/changes/2026-12-03_cache-photos.sql).
//
// caches.image is a path, not a link, so it can't point anywhere else:
// cachePhotoUrl turns it into one, and ignores anything it doesn't expect.

export const PHOTO_BUCKET = 'cache-photos'
// The check can take a while on a weak signal (it uploads the photo and
// waits for Claude), so it gets longer than a save.
export const PHOTO_TIMEOUT_MS = 45000
// Files bigger than this aren't opened at all (phone photos are 2–12 MB).
export const MAX_INPUT_BYTES = 30 * 1024 * 1024
// The two copies made, and the most each may weigh (the Edge Function's
// limits, in supabase/functions/check-cache-photo/rules.ts).
export const PHOTO_SIZES = {
  full: { maxSide: 1600, qualities: [0.82, 0.72, 0.6], maxBytes: 2 * 1024 * 1024 },
  thumb: { maxSide: 800, qualities: [0.78, 0.68, 0.55], maxBytes: 400 * 1024 },
}

// A checked photo in the bucket, and a photo that ships with the site.
const STORAGE_PHOTO = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/
const SITE_PHOTO = /^\/assets\/[a-z0-9-]+\.(jpe?g|png|webp)$/

export function isStoragePhoto(image) {
  return typeof image === 'string' && STORAGE_PHOTO.test(image)
}

// The small copy saved next to a checked photo.
export function thumbPath(path) {
  return path.replace(/\.jpg$/, '-thumb.jpg')
}

// The link to show for caches.image, or null for no photo. thumb: the small
// copy, for cards. base is only passed in by tests.
export function cachePhotoUrl(image, { thumb = false, base = import.meta.env?.VITE_SUPABASE_URL } = {}) {
  if (typeof image !== 'string') return null
  if (SITE_PHOTO.test(image)) return image
  if (!isStoragePhoto(image) || !base) return null
  const path = thumb ? thumbPath(image) : image
  return `${String(base).replace(/\/+$/, '')}/storage/v1/object/public/${PHOTO_BUCKET}/${path}`
}

// Something wrong with the chosen file, before it's sent anywhere.
// kind: not-image, too-big or unreadable.
export class PhotoError extends Error {
  constructor(kind) {
    super(`photo: ${kind}`)
    this.name = 'PhotoError'
    this.kind = kind
  }
}

// What the check said, when it didn't come back OK. kind: refused,
// daily-limit, signed-out, too-big, network, timeout or unavailable.
export class PhotoCheckError extends Error {
  constructor(kind, reason = null) {
    super(`photo check: ${kind}`)
    this.name = 'PhotoCheckError'
    this.kind = kind
    this.reason = reason
  }
}

// The width and height to draw at so the longer side is at most maxSide
// (never larger than the photo itself).
export function fitSize(width, height, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

// Throws a PhotoError if the file can't be a photo worth opening.
export function checkChosenFile(file) {
  if (!file || typeof file.size !== 'number') throw new PhotoError('not-image')
  // Some phones give no type for their own formats, so an empty type is let
  // through to try opening it.
  if (file.type && !file.type.startsWith('image/')) throw new PhotoError('not-image')
  if (file.size > MAX_INPUT_BYTES) throw new PhotoError('too-big')
}

function encode(canvas, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
}

// Draws the photo at one size and saves it as a JPEG, lowering the quality
// until it fits.
async function drawCopy(image, { maxSide, qualities, maxBytes }) {
  const { width, height } = fitSize(image.naturalWidth, image.naturalHeight, maxSide)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new PhotoError('unreadable')
  // White behind see-through PNGs, which would otherwise turn black.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, width, height)
  for (const quality of qualities) {
    const blob = await encode(canvas, quality)
    if (!blob) throw new PhotoError('unreadable')
    if (blob.size <= maxBytes) return blob
  }
  throw new PhotoError('too-big')
}

// Opens the chosen file and makes the two JPEGs. Returns { full, thumb }
// (Blobs). Phones' sideways photos come out the right way up: browsers turn
// the picture as the photo says before drawing it.
export async function preparePhoto(file) {
  checkChosenFile(file)
  const source = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = source
    try {
      await image.decode()
    } catch {
      // Not a format this browser can open (HEIC outside Safari, say).
      throw new PhotoError('unreadable')
    }
    if (!image.naturalWidth || !image.naturalHeight) throw new PhotoError('unreadable')
    const full = await drawCopy(image, PHOTO_SIZES.full)
    const thumb = await drawCopy(image, PHOTO_SIZES.thumb)
    return { full, thumb }
  } finally {
    URL.revokeObjectURL(source)
  }
}

// Sends the prepared photo to be checked. Returns the saved photo's path
// (for caches.image), or throws a PhotoCheckError. signal (from an
// AbortController) lets the page stop waiting after PHOTO_TIMEOUT_MS.
export async function checkPhoto(supabase, prepared, signal) {
  const body = new FormData()
  body.append('photo', prepared.full, 'photo.jpg')
  body.append('thumb', prepared.thumb, 'thumb.jpg')
  const { data, error } = await supabase.functions.invoke('check-cache-photo', { body, signal })
  if (error) {
    if (error.name === 'FunctionsFetchError') {
      const aborted = error.context?.name === 'AbortError' || signal?.aborted
      throw new PhotoCheckError(aborted ? 'timeout' : 'network')
    }
    let answer = null
    try {
      answer = await error.context?.json?.()
    } catch {
      // Not JSON (a gateway error, say).
    }
    const status = error.context?.status
    const kind = ['daily-limit', 'signed-out', 'too-big'].includes(answer?.reason)
      ? answer.reason
      : status === 401
        ? 'signed-out'
        : 'unavailable'
    throw new PhotoCheckError(kind)
  }
  if (data?.status === 'refused') throw new PhotoCheckError('refused', data.reason ?? null)
  if (data?.status !== 'ok' || !isStoragePhoto(data.path)) throw new PhotoCheckError('unavailable')
  return data.path
}

// The message to show under the photo for a PhotoError or PhotoCheckError.
export function describePhotoError(error) {
  switch (error?.kind) {
    case 'not-image':
      return 'That file isn’t a photo. Choose a JPEG, PNG or another photo.'
    case 'unreadable':
      return 'That photo couldn’t be opened in this browser. Try a JPEG or PNG.'
    case 'too-big':
      return 'That photo is too big. Choose one under 30 MB.'
    case 'refused':
      return 'This photo can’t be shown on HuskyCache. Nothing’s been saved yet: choose another photo, or remove this one.'
    case 'daily-limit':
      return 'You’ve used today’s 20 photo checks. Try again tomorrow, or remove the photo to save without it.'
    case 'signed-out':
      return 'Your login ran out. Log in again to add this photo.'
    case 'timeout':
      return 'Checking the photo is taking a while. Try again, or save without a photo.'
    case 'network':
      return 'HuskyCache couldn’t be reached. Check your connection and try again.'
    default:
      return 'Photos can’t be checked right now. Try again in a moment, or save without a photo.'
  }
}

// Deletes a checked photo and its small copy from the bucket, once no cache
// uses it (after Edit cache replaced or removed it). Best effort: if it
// fails, the files just stay unused.
export async function removeCachePhoto(supabase, path) {
  if (!isStoragePhoto(path)) return
  try {
    await supabase.storage.from(PHOTO_BUCKET).remove([path, thumbPath(path)])
  } catch {
    // Left in place.
  }
}

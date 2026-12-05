// Cache photos: getting a photo ready on the device, uploading it, and
// turning what's saved in caches.image into a link to show.
//
// How a photo gets onto a cache:
//   1. preparePhoto shrinks the chosen file on this device and saves it again
//      as two JPEGs (1600px for the cache page, 800px for cards). Saving it
//      again drops everything but the picture, including where it was taken.
//   2. uploadPhoto puts both in the public cache-photos bucket, in the
//      hider's own folder: "<user id>/<photo id>.jpg" and
//      "<user id>/<photo id>-thumb.jpg". Photos aren't checked or reviewed
//      (decided 2026-12-03, for Demo Day).
//   3. That path goes in caches.image (create_cache or update_cache). The
//      database only accepts a path that's in the bucket, in the hider's own
//      folder (supabase/changes/2026-12-03_cache-photos.sql and
//      2026-12-03_cache-photos-no-check.sql).
//
// caches.image is a path, not a link, so it can't point anywhere else:
// cachePhotoUrl turns it into one, and ignores anything it doesn't expect.

export const PHOTO_BUCKET = 'cache-photos'
// Uploading can take a while on a weak signal, so it gets longer than a save.
export const PHOTO_TIMEOUT_MS = 30000
// Files bigger than this aren't opened at all (phone photos are 2–12 MB).
export const MAX_INPUT_BYTES = 30 * 1024 * 1024
// The two copies made, and the most each may weigh (the bucket takes at
// most 2 MB a file).
export const PHOTO_SIZES = {
  full: { maxSide: 1600, qualities: [0.82, 0.72, 0.6], maxBytes: 2 * 1024 * 1024 },
  thumb: { maxSide: 800, qualities: [0.78, 0.68, 0.55], maxBytes: 400 * 1024 },
}

// A photo in the bucket, and a photo that ships with the site.
const STORAGE_PHOTO = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/
const SITE_PHOTO = /^\/assets\/[a-z0-9-]+\.(jpe?g|png|webp)$/

// Site photos from Wikimedia Commons, which their licences (CC BY-SA) ask
// us to credit wherever they're shown large: the cache page writes this
// under the photo. Photos the team took themselves aren't listed.
export const SITE_PHOTO_CREDITS = {
  '/assets/centennial-common.jpeg': {
    author: 'Piotrus',
    license: 'CC BY-SA 3.0',
    page: 'https://commons.wikimedia.org/wiki/File:Centennial_Common,_Northeastern_University.jpg',
  },
  '/assets/curry-student-center.jpeg': {
    author: 'Edward Orde',
    license: 'CC BY-SA 4.0',
    page: 'https://commons.wikimedia.org/wiki/File:Curry_Student_Center_West_Entrance.jpg',
  },
  '/assets/marino-center.jpeg': {
    author: 'CarpenterNorth',
    license: 'CC BY-SA 4.0',
    page: 'https://commons.wikimedia.org/wiki/File:Marino_Recreation_Center.jpg',
  },
  '/assets/isec-bridge.jpeg': {
    author: 'Edward Orde',
    license: 'CC BY-SA 4.0',
    page: 'https://commons.wikimedia.org/wiki/File:Northeastern_ISEC_from_bridge.jpg',
  },
  '/assets/matthews-arena.jpeg': {
    author: 'Nusportsinfo',
    license: 'CC BY-SA 3.0',
    page: 'https://commons.wikimedia.org/wiki/File:MatthewsArenaExterior2009.jpg',
  },
}

// The credit for a cache's photo ({ author, license, page }), or null.
export function sitePhotoCredit(image) {
  return (typeof image === 'string' && SITE_PHOTO_CREDITS[image]) || null
}

export function isStoragePhoto(image) {
  return typeof image === 'string' && STORAGE_PHOTO.test(image)
}

// The small copy saved next to a photo.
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

// An upload that didn't work. kind: signed-out, too-big, network, timeout
// or unavailable.
export class PhotoUploadError extends Error {
  constructor(kind) {
    super(`photo upload: ${kind}`)
    this.name = 'PhotoUploadError'
    this.kind = kind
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

// What a storage error means. Storage errors carry the HTTP status as
// statusCode (a string) or status.
function uploadErrorKind(error) {
  const status = Number(error?.statusCode ?? error?.status ?? 0)
  const message = String(error?.message ?? '')
  if (status === 413 || /maximum allowed size|too large/i.test(message)) return 'too-big'
  if (status === 401 || /jwt|not authorized|unauthorized/i.test(message)) return 'signed-out'
  if (error?.name === 'StorageUnknownError' || /failed to fetch|network/i.test(message)) return 'network'
  return 'unavailable'
}

// Uploads the prepared photo (both copies) to the hider's folder. Returns
// the photo's path, for caches.image, or throws a PhotoUploadError. Gives up
// after timeoutMs (uploads can't be cancelled, so a very slow one may still
// finish later and just sit unused). makeId is only passed in by tests.
export async function uploadPhoto(
  supabase,
  prepared,
  { timeoutMs = PHOTO_TIMEOUT_MS, makeId = () => crypto.randomUUID() } = {},
) {
  const { data } = await supabase.auth.getSession()
  const userId = data?.session?.user?.id
  if (!userId) throw new PhotoUploadError('signed-out')

  const path = `${userId}/${makeId()}.jpg`
  const options = { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false }
  const bucket = supabase.storage.from(PHOTO_BUCKET)
  let timer
  const tooSlow = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new PhotoUploadError('timeout')), timeoutMs)
  })
  try {
    const upload = async () => {
      const saved = await bucket.upload(path, prepared.full, options)
      if (saved.error) throw new PhotoUploadError(uploadErrorKind(saved.error))
      const savedThumb = await bucket.upload(thumbPath(path), prepared.thumb, options)
      if (savedThumb.error) {
        // Don't leave half a photo behind.
        await bucket.remove([path]).catch(() => {})
        throw new PhotoUploadError(uploadErrorKind(savedThumb.error))
      }
      return path
    }
    return await Promise.race([upload(), tooSlow])
  } catch (error) {
    if (error instanceof PhotoUploadError) throw error
    throw new PhotoUploadError(uploadErrorKind(error))
  } finally {
    clearTimeout(timer)
  }
}

// The message to show under the photo for a PhotoError or PhotoUploadError.
export function describePhotoError(error) {
  switch (error?.kind) {
    case 'not-image':
      return 'That file isn’t a photo. Choose a JPEG, PNG or another photo.'
    case 'unreadable':
      return 'That photo couldn’t be opened in this browser. Try a JPEG or PNG.'
    case 'too-big':
      return 'That photo is too big. Choose one under 30 MB.'
    case 'signed-out':
      return 'Your login ran out. Log in again to add this photo.'
    case 'timeout':
      return 'Uploading the photo is taking a while. Try again, or remove it to save without a photo.'
    case 'network':
      return 'HuskyCache couldn’t be reached. Check your connection and try again.'
    default:
      return 'The photo couldn’t be uploaded. Try again in a moment, or remove it to save without a photo.'
  }
}

// Deletes a photo and its small copy from the bucket, once no cache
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

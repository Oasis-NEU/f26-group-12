import { useEffect, useRef, useState } from 'react'
import { describePhotoError, preparePhoto } from '../../lib/cachePhoto.js'

// The cache form's photo (Hide a cache and Edit cache), with PhotoSection.
//
// photo is one of:
//   null                                        no photo
//   { kind: 'new', full, thumb, previewUrl }    chosen and shrunk here, not
//                                               checked yet
//   { kind: 'refused', full, thumb, previewUrl } the check said no: shown
//                                               until it's changed or
//                                               removed, and never sent again
//   { kind: 'checked', path, previewUrl }       checked and saved to storage,
//                                               but the cache isn't saved yet
//                                               (so trying again doesn't
//                                               check it twice)
//   { kind: 'saved', path }                     the cache's photo as it is
//                                               (Edit cache)
// full and thumb are the JPEG Blobs from preparePhoto; previewUrl shows the
// shrunk copy on this device, and is freed once it's no longer shown.
//
// The photo isn't kept in the tab's draft: it's too big for it, and choosing
// it again takes a moment.
export function usePhotoField(initial = null) {
  const [photo, setPhotoState] = useState(initial)
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState('')
  // The photo as last set, for the handlers below (which finish later).
  const current = useRef(initial)
  // Only the latest choice counts, if someone picks again while one is
  // still being shrunk.
  const latest = useRef(0)
  // Preview links made here and not freed yet.
  const previews = useRef(new Set())

  // Frees whatever previews are left when the form goes away.
  useEffect(() => {
    const owned = previews.current
    return () => {
      for (const url of owned) URL.revokeObjectURL(url)
      owned.clear()
    }
  }, [])

  function replace(next) {
    const before = current.current?.previewUrl
    if (before && before !== next?.previewUrl && previews.current.delete(before)) URL.revokeObjectURL(before)
    current.current = next
    setPhotoState(next)
  }

  // Returns { ok: true } once the photo is ready (so PhotoSection can move
  // focus to it), or { ok: false, message } if it couldn't be used (message
  // is null when a newer pick replaced it).
  async function choose(file) {
    const attempt = ++latest.current
    setError('')
    setPreparing(true)
    try {
      const prepared = await preparePhoto(file)
      if (attempt !== latest.current) return { ok: false, message: null }
      const previewUrl = URL.createObjectURL(prepared.full)
      previews.current.add(previewUrl)
      replace({ kind: 'new', ...prepared, previewUrl })
      return { ok: true }
    } catch (problem) {
      if (attempt !== latest.current) return { ok: false, message: null }
      const message = describePhotoError(problem)
      setError(message)
      return { ok: false, message }
    } finally {
      if (attempt === latest.current) setPreparing(false)
    }
  }

  // The new photo passed the check and is saved at path.
  function markChecked(path) {
    replace({ kind: 'checked', path, previewUrl: current.current?.previewUrl })
  }

  // The check said no. It stays on screen (with the error) but can't be sent
  // again, so it doesn't use up another of the day's checks.
  function markRefused() {
    replace({ ...current.current, kind: 'refused' })
  }

  // No photo, or (Edit cache) back to a given one.
  function reset(next = null) {
    latest.current++
    setPreparing(false)
    setError('')
    replace(next)
  }

  return { photo, preparing, error, setError, choose, markChecked, markRefused, remove: () => reset(null), reset }
}

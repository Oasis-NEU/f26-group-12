export function isCacheDetailPath(pathname) {
  return pathname !== '/caches/new' && /^\/caches\/[^/]+$/.test(pathname)
}

export function isCacheEditPath(pathname) {
  return /^\/caches\/[^/]+\/edit$/.test(pathname)
}

export function isLogFindPath(pathname) {
  return /^\/caches\/[^/]+\/log$/.test(pathname)
}

export function isCachePlacePath(pathname) {
  return /^\/caches\/[^/]+\/place$/.test(pathname)
}

// Someone's public profile: /people/:username.
export function isPersonPath(pathname) {
  return /^\/people\/[^/]+$/.test(pathname)
}

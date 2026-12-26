import { ref } from 'vue'
import { SYS_SETTING_VERSION } from './use-sys-setting.js'

export const releaseStatus = ref({kind: '', version: ''})
export const checkingRelease = ref(false)
const CACHE_KEY = 'xi-mail:github-release'
const MAX_AGE = 7 * 24 * 60 * 60_000
let nextCheck = 0
let lastResult

function versionParts(tag) {
  const match = typeof tag === 'string' && /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(tag)
  return match && match.slice(1).map(Number)
}

function compareRelease(release) {
  const latest = versionParts(release.tag_name)
  const current = versionParts(SYS_SETTING_VERSION)
  if (!latest || !current || release.draft || release.prerelease) return {kind: '', version: ''}
  for (let i = 0; i < latest.length; i++) {
    if (latest[i] > current[i]) return {kind: 'update', version: 'v' + latest.join('.')}
    if (latest[i] < current[i]) return {kind: 'ahead', version: 'v' + latest.join('.')}
  }
  return {kind: 'current', version: 'v' + latest.join('.')}
}

function cachedResult() {
  let cached = lastResult
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY))
    if (versionParts(saved?.tag_name) && Number.isSafeInteger(saved.checkedAt) &&
        saved.checkedAt <= Date.now() && (!cached || saved.checkedAt > cached.checkedAt)) cached = saved
  } catch { /* Local storage can be disabled. */ }
  return cached && Date.now() - cached.checkedAt <= MAX_AGE ? cached : null
}

export async function checkReleaseUpdate(force = false) {
  if (checkingRelease.value || (!force && Date.now() < nextCheck)) return
  checkingRelease.value = true
  try {
    const response = await fetch('/api/public/latestRelease', {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(10_000)
    })
    if (!response.ok) throw new Error('Release check unavailable')
    const payload = await response.json()
    if (payload?.code !== 200 || !payload.data?.tag_name) throw new Error('Release check unavailable')
    const status = compareRelease(payload.data)
    if (!status.kind) throw new Error('Invalid release')
    const now = Date.now()
    const checkedAt = Math.min(now, payload.data.checkedAt ?? now)
    if (!Number.isSafeInteger(checkedAt) || now - checkedAt > MAX_AGE) throw new Error('Expired release')
    const result = {tag_name: status.version, checkedAt}
    const cached = cachedResult()
    if (payload.data.stale && cached && cached.checkedAt > checkedAt) {
      lastResult = cached
    } else {
      lastResult = result
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(result)) } catch {}
    }
    if (payload.data.stale) {
      releaseStatus.value = {kind: 'cached', version: lastResult.tag_name}
      nextCheck = now + 60_000
    } else {
      releaseStatus.value = status
      nextCheck = Math.max(now + 60_000, checkedAt + 30 * 60_000)
    }
  } catch {
    const cached = cachedResult()
    releaseStatus.value = cached ? {kind: 'cached', version: cached.tag_name} : {kind: 'unavailable', version: ''}
    nextCheck = Date.now() + 60_000
  } finally {
    checkingRelease.value = false
  }
}

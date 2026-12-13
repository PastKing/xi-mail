import { ref } from 'vue'
import { SYS_SETTING_VERSION } from './use-sys-setting.js'

export const releaseStatus = ref({kind: '', version: ''})
let nextCheck = 0
let checking = false

function versionParts(tag) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(tag)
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

export async function checkReleaseUpdate() {
  if (checking || Date.now() < nextCheck) return
  checking = true
  try {
    const response = await fetch('/api/public/latestRelease', {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(8000)
    })
    if (!response.ok) throw new Error('Release check unavailable')
    const payload = await response.json()
    if (payload?.code !== 200 || !payload.data?.tag_name) throw new Error('Release check unavailable')
    releaseStatus.value = compareRelease(payload.data)
    nextCheck = Date.now() + 30 * 60_000
  } catch {
    releaseStatus.value = {kind: 'unavailable', version: ''}
    nextCheck = Date.now() + 60_000
  } finally {
    checking = false
  }
}

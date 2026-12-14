<template>
  <span v-if="releaseStatus.kind" class="settings-release-hint" :class="'is-' + releaseStatus.kind">
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path v-if="releaseStatus.kind === 'update'" d="M8 2v8m3-3-3 3-3-3M2 11v3h12v-3" />
      <path v-else-if="releaseStatus.kind === 'current'" d="m2.5 8 3.5 3.5L13.5 4" />
      <template v-else>
        <circle cx="8" cy="8" r="6.5" />
        <path d="M8 4.5v4M8 11.3v.1" />
      </template>
    </svg>
    {{ $t(messages[releaseStatus.kind], {version: releaseStatus.version, current: SYS_SETTING_VERSION}) }}
  </span>
</template>

<script setup>
import {releaseStatus} from '../release-update.js'
import {SYS_SETTING_VERSION} from '../use-sys-setting.js'

const messages = {
  ahead: 'currentAheadRelease',
  unavailable: 'releaseCheckUnavailable',
  update: 'availableRelease',
  current: 'releaseCurrent',
}
</script>

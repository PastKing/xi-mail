<template>
  <span v-if="releaseStatus.kind" class="settings-release-hint" :class="'is-' + releaseStatus.kind">
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path v-if="releaseStatus.kind === 'update'" d="M8 2v8m3-3-3 3-3-3M2 11v3h12v-3" />
      <path v-else-if="releaseStatus.kind === 'current'" d="m2.5 8 3.5 3.5L13.5 4" />
      <template v-else-if="releaseStatus.kind === 'cached'">
        <circle cx="8" cy="8" r="6.5" />
        <path d="M8 4.5V8l2.5 1.5" />
      </template>
      <template v-else>
        <circle cx="8" cy="8" r="6.5" />
        <path d="M8 4.5v4M8 11.3v.1" />
      </template>
    </svg>
    {{ $t(messages[releaseStatus.kind], {version: releaseStatus.version, current: SYS_SETTING_VERSION}) }}
  </span>
  <button v-if="retry && ['cached', 'unavailable'].includes(releaseStatus.kind)"
          type="button" class="release-retry" :disabled="checkingRelease"
          @click="checkReleaseUpdate(true)">{{ $t('releaseRetry') }}</button>
</template>

<script setup>
import {checkReleaseUpdate, checkingRelease, releaseStatus} from '../release-update.js'
import {SYS_SETTING_VERSION} from '../use-sys-setting.js'
defineProps({retry: Boolean})

const messages = {
  ahead: 'currentAheadRelease',
  cached: 'releaseCached',
  unavailable: 'releaseCheckUnavailable',
  update: 'availableRelease',
  current: 'releaseCurrent',
}
</script>

<style scoped>
.settings-release-hint.is-cached, .settings-release-hint.is-unavailable {
  background: var(--el-fill-color-light);
  border-color: var(--el-border-color-lighter);
  color: var(--el-text-color-regular);
  font-weight: 400;
}
.release-retry {
  background: transparent;
  border: 0;
  color: var(--el-color-primary);
  padding: 6px 8px;
  font-size: 13px;
  cursor: pointer;
}
.release-retry:disabled { opacity: .6; cursor: wait; }
</style>

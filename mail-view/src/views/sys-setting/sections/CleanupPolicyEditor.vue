<template>
  <div class="cleanup-editor">
      <div class="setting-item setting-item--compact">
        <span>{{ $t('cleanupTitle') }}</span>
        <div>
          <el-select v-model="draft.mode" :aria-label="$t('cleanupMode')" class="settings-compact-select" popper-class="sys-setting-popper">
            <el-option value="all" :label="$t('cleanupOn')" />
            <el-option value="off" :label="$t('disable')" />
            <el-option value="rules" :label="$t('rulesVerify')" />
          </el-select>
        </div>
      </div>
      <template v-if="draft.mode === 'all'">
        <div class="setting-item setting-item--compact">
          <span>{{ $t('cleanupKeepDays') }}</span>
          <div class="retention-input">
            <el-input-number v-model="draft.days" :aria-label="$t('cleanupKeepDays')" class="settings-number-input"
                             controls-position="right" :min="1" :max="3650" :precision="0" value-on-clear="min" />
            <span>{{ $t('day') }}</span>
          </div>
        </div>
        <p>{{ $t('cleanupAllHint') }}</p>
      </template>
      <template v-else-if="draft.mode === 'rules'">
        <p>{{ $t('cleanupRulesHint') }}</p>
        <div v-for="rule in categories" :key="rule.field" class="setting-item setting-item--compact">
          <el-checkbox :model-value="draft[rule.field] > 0" @change="checked => draft[rule.field] = checked ? draft.days : 0">
            {{ $t(rule.label) }}
          </el-checkbox>
          <div v-if="draft[rule.field]" class="retention-input">
            <el-input-number v-model="draft[rule.field]" :aria-label="$t(rule.label)" class="settings-number-input"
                             controls-position="right" :min="1" :max="3650" :precision="0" value-on-clear="min" />
            <span>{{ $t('day') }}</span>
          </div>
        </div>
        <p v-if="draft.mailDays">{{ $t('cleanupWholeMailHint') }}</p>
      </template>
      <div v-if="dirty" class="settings-inline-actions">
        <el-button type="primary" :disabled="!valid" :loading="isSaving('cleanupPolicy')" @click="save">{{ $t('settingsInlineSave') }}</el-button>
      </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useSysSetting } from '../use-sys-setting.js'

const { setting, editSetting, isSaving, onSettingsLoaded, onSettingsDirty } = useSysSetting()
const categories = [
  {field:'mailDays', label:'cleanupWholeMail'},
  {field:'fileDays', label:'cleanupFiles'},
  {field:'imageDays', label:'cleanupImages'},
]
const defaults = {mode:'off', days:30, mailDays:0, fileDays:0, imageDays:0}
const draft = ref({...defaults})
const baseline = ref(JSON.stringify(defaults))
const dirty = computed(() => JSON.stringify(draft.value) !== baseline.value)
const valid = computed(() => draft.value.mode !== 'rules' || categories.some(({field}) => draft.value[field] > 0))
function reset() {
  draft.value = {...defaults, ...setting.value.cleanupPolicy}
  baseline.value = JSON.stringify(draft.value)
}
onSettingsLoaded(() => { if (!dirty.value) reset() })
onSettingsDirty(() => dirty.value, reset)
async function save() {
  const saved = {...draft.value}
  if (await editSetting({cleanupPolicy:saved})) baseline.value = JSON.stringify(saved)
}
</script>

<style scoped>
.cleanup-editor p { margin: 8px 0; font-size: 13px; line-height: 1.5; color: var(--el-text-color-secondary); }
.retention-input { display: flex; align-items: center; gap: 6px; }
.retention-input > span { min-width: 2em; font-size: 12px; color: var(--el-text-color-secondary); }
</style>

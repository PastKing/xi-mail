<template>
  <div class="attachment-policy-content">
    <div v-for="field in sizeLimits" :key="field.key" class="setting-item setting-item--compact">
      <span>{{ $t(field.label) }}</span>
      <div>
        <el-input-number v-model="attachmentPolicyForm[field.key]" :aria-label="$t(field.label)" class="settings-number-input"
                         controls-position="right" :min="1" :max="field.max" :precision="0" value-on-clear="min" />
        <span class="ban-unit">MB</span>
      </div>
    </div>
    <details class="capacity-options" :open="capacityLimits.some(field => field.label === route.query.find)">
      <summary>{{ $t('attachmentSiteCapacity') }}</summary>
      <div class="setting-item">
        <span>{{ $t('attachmentStorageUsage') }}</span>
        <span class="attachment-usage">{{ formatBytes(setting.attachmentPolicy?.attachmentStorageBytes || 0) }} &middot; {{ setting.attachmentPolicy?.attachmentFileCount || 0 }} {{ $t('attachmentStoredFiles') }}</span>
      </div>
      <div v-for="field in capacityLimits" :key="field.key" class="setting-item setting-item--compact">
        <span>{{ $t(field.label) }}</span>
        <div>
          <el-input-number v-model="attachmentPolicyForm[field.key]" :aria-label="$t(field.label)" class="settings-number-input"
                           controls-position="right" :min="0" :max="10000" :precision="0" :value-on-clear="0" />
          <span class="ban-unit">GB</span>
        </div>
      </div>
      <p class="attachment-policy-description">{{ $t('attachmentCapacityHint') }}</p>
    </details>
    <el-alert v-if="attachmentWarningReached" :title="$t('attachmentStorageWarningReached')" type="warning" :closable="false" show-icon />
    <div v-if="attachmentPolicyDirty" class="settings-inline-actions">
      <el-button type="primary" :loading="isSaving('attachmentPolicy')" :disabled="isSaving('attachmentPolicy') || !attachmentPolicyDirty" @click="saveAttachmentPolicy">{{ $t('settingsInlineSave') }}</el-button>
    </div>
    <div class="setting-item setting-item--compact">
      <span>{{ $t('cleanupTitle') }}</span>
      <router-link :to="{name:'sys-setting-security', query:{find:'autoCleanEmail'}}">{{ $t('cleanupManage') }}</router-link>
    </div>
  </div>
</template>

<script setup>
import {computed, ref} from 'vue'
import {ElMessage} from 'element-plus'
import {useI18n} from 'vue-i18n'
import {useRoute} from 'vue-router'
import {formatBytes} from '@/utils/file-utils.js'
import {useSysSetting} from '../use-sys-setting.js'

const {t} = useI18n()
const route = useRoute()
const {setting, isSaving, editSetting, onSettingsLoaded, onSettingsDirty} = useSysSetting()
const sizeLimits = [
  {key:'maxAttachmentFileMb', label:'attachmentMaxFile', max:50},
  {key:'maxAttachmentEmailMb', label:'attachmentMaxEmail', max:100},
]
const capacityLimits = [
  {key:'storageWarningGb', label:'attachmentStorageWarning'},
  {key:'storageLimitGb', label:'attachmentStorageLimit'},
]
const defaultAttachmentPolicy = {maxAttachmentFileMb:10,maxAttachmentEmailMb:20,storageWarningGb:8,storageLimitGb:0}
const attachmentPolicyForm = ref({...defaultAttachmentPolicy})
const attachmentPolicyBaseline = ref(JSON.stringify(defaultAttachmentPolicy))
const attachmentPolicyDirty = computed(() => attachmentPolicyBaseline.value !== JSON.stringify(attachmentPolicyForm.value))
const attachmentWarningReached = computed(() => {
  const policy=setting.value.attachmentPolicy
  return !!policy?.storageWarningGb && Number(policy.attachmentStorageBytes||0) >= Number(policy.storageWarningGb)*1024*1024*1024
})
function syncAttachmentPolicy() {
  const saved=setting.value.attachmentPolicy || defaultAttachmentPolicy
  attachmentPolicyForm.value=Object.fromEntries(Object.keys(defaultAttachmentPolicy).map(key=>[key,Number(saved[key] ?? defaultAttachmentPolicy[key])]))
  attachmentPolicyBaseline.value=JSON.stringify(attachmentPolicyForm.value)
}
onSettingsLoaded(() => { if (!attachmentPolicyDirty.value) syncAttachmentPolicy() })
onSettingsDirty(() => attachmentPolicyDirty.value, syncAttachmentPolicy)
async function saveAttachmentPolicy() {
  if (attachmentPolicyForm.value.maxAttachmentEmailMb < attachmentPolicyForm.value.maxAttachmentFileMb) {
    ElMessage.error(t('attachmentEmailLimitBelowFileLimit')); return
  }
  if (attachmentPolicyForm.value.storageWarningGb && attachmentPolicyForm.value.storageLimitGb && attachmentPolicyForm.value.storageWarningGb > attachmentPolicyForm.value.storageLimitGb) {
    ElMessage.error(t('attachmentWarningAboveLimit')); return
  }
  const saved={...attachmentPolicyForm.value}
  const ok=await editSetting({attachmentPolicy:saved},true)
  if(ok) attachmentPolicyBaseline.value=JSON.stringify(saved)
}
</script>

<style scoped>
.attachment-policy-description { margin: 0 0 8px; color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.55; }
.capacity-options > summary { padding: 12px 0; cursor: pointer; color: var(--el-text-color-regular); font-size: 14px; }
.attachment-policy-content .ban-unit { min-width: 2em; }
.attachment-usage { color: var(--el-text-color-secondary); font-size: 13px; text-align: right; }
.attachment-policy-content .el-alert { margin: 4px 0 10px; }
.attachment-policy-content .settings-inline-actions { margin-top: 8px; }
@media(max-width:600px) {
  .attachment-usage { max-width: 55%; }
}

.ban-unit { color: var(--el-text-color-secondary); font-size: 12px; }
</style>

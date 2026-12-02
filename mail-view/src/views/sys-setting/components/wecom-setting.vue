<template>
  <div class="setting-item">
    <div><span>{{ $t('wecomBot') }}</span></div>
    <div class="forward">
      <span>{{ loaded ? $t(config.enabled ? 'enabled' : 'disabled') : '—' }}</span>
      <el-button class="settings-action" :loading="loading"
                 :aria-label="`${$t('manage')} ${$t('wecomBot')}`" @click="open">{{ $t('manage') }}</el-button>
    </div>
  </div>

  <el-dialog v-model="visible" class="sys-setting-dialog forward-dialog"
             :close-on-click-modal="!busy" :close-on-press-escape="!busy" :show-close="!busy"
             @closed="webhookUrl = ''">
    <template #header="{ titleId, titleClass }">
      <div class="forward-head">
        <span :id="titleId" :class="titleClass" class="forward-set-title">{{ $t('wecomBot') }}</span>
        <el-tooltip effect="dark" :content="$t('wecomDesc')">
          <Icon class="warning" icon="mingcute:information-line" width="18" height="18" tabindex="0"
                :aria-label="$t('wecomDesc')"/>
        </el-tooltip>
      </div>
    </template>
    <form :id="formId" class="forward-set-body" @submit.prevent="save">
      <label class="bot-credential-field" :for="`${formId}-webhook`">
        <span>{{ $t('wecomWebhook') }}</span>
        <el-input :id="`${formId}-webhook`" v-model="webhookUrl" type="text" autocomplete="off" :disabled="busy"
                  :maxlength="500" :placeholder="$t('wecomWebhookPlaceholder')"/>
      </label>
      <p class="wecom-hint">{{ $t(config.hasWebhook ? 'wecomConfigured' : 'wecomSetupHint') }}</p>
      <p class="wecom-hint">{{ $t('wecomTestHint') }}</p>
    </form>
    <template #footer>
      <div class="dialog-footer wecom-footer">
        <el-switch v-model="enabled" :disabled="busy" :aria-label="$t('wecomBot')"
                   :active-text="$t('enable')" :inactive-text="$t('disable')"/>
        <div class="wecom-actions">
          <el-button :loading="testing" :disabled="saving || (!webhookUrl.trim() && !config.hasWebhook)"
                     @click="test">{{ $t('wecomTest') }}</el-button>
          <el-button type="primary" native-type="submit" :form="formId"
                     :loading="saving" :disabled="testing">{{ $t('save') }}</el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, useId } from 'vue'
import { Icon } from '@iconify/vue'
import { ElMessage } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { wecomQuery, wecomSet, wecomTest } from '@/request/setting.js'

const { t } = useI18n()
const formId = useId()
const config = reactive({ enabled: false, hasWebhook: false })
const loaded = ref(false)
const loading = ref(false)
const visible = ref(false)
const enabled = ref(false)
const webhookUrl = ref('')
const saving = ref(false)
const testing = ref(false)
const busy = computed(() => saving.value || testing.value)

async function load() {
  Object.assign(config, await wecomQuery())
  loaded.value = true
}

onMounted(async () => {
  loading.value = true
  try {
    await load()
  } catch {
    // Leave the status unknown until the next successful load.
  } finally {
    loading.value = false
  }
})

async function open() {
  if (loading.value) return
  loading.value = true
  try {
    await load()
    enabled.value = config.enabled
    webhookUrl.value = config.webhookUrl || ''
    visible.value = true
  } catch {
    // The request client displays API failures.
  } finally {
    loading.value = false
  }
}

async function save() {
  if (busy.value) return
  if (enabled.value && !webhookUrl.value.trim() && !config.hasWebhook) {
    ElMessage.warning(t('wecomWebhookRequired'))
    return
  }
  saving.value = true
  try {
    const url = webhookUrl.value.trim()
    await wecomSet({ enabled: enabled.value, ...(url ? { webhookUrl: url } : {}) })
    Object.assign(config, {
      enabled: enabled.value,
      hasWebhook: config.hasWebhook || !!url,
      webhookUrl: url || config.webhookUrl,
    })
    visible.value = false
    ElMessage.success(t('saveSuccessMsg'))
  } catch {
    // Keep the draft open so the administrator can correct it.
  } finally {
    saving.value = false
  }
}

async function test() {
  if (busy.value) return
  testing.value = true
  try {
    await wecomTest({ webhookUrl: webhookUrl.value.trim() })
    ElMessage.success(t('wecomTestSuccess'))
  } catch {
    // The request client displays API failures.
  } finally {
    testing.value = false
  }
}
</script>

<style scoped lang="scss">
.wecom-hint {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.wecom-footer {
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.wecom-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;

  .el-button { margin: 0; }
}
</style>

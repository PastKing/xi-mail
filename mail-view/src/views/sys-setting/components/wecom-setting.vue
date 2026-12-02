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
      <div class="wecom-option">
        <span>{{ $t('from') }}</span>
        <el-select v-model="content.fromMode" :aria-label="$t('from')" :disabled="busy" popper-class="sys-setting-popper">
          <el-option :label="$t('show')" value="show"/>
          <el-option :label="$t('hide')" value="hide"/>
          <el-option :label="$t('onlyName')" value="only-name"/>
        </el-select>
      </div>
      <div v-for="{ field, label } in displayFields" :key="field" class="wecom-option">
        <span>{{ $t(label) }}</span>
        <el-select v-model="content[field]" :aria-label="$t(label)" :disabled="busy" popper-class="sys-setting-popper">
          <el-option :label="$t('show')" :value="true"/>
          <el-option :label="$t('hide')" :value="false"/>
        </el-select>
      </div>
      <div class="wecom-option">
        <span class="wecom-option-label">
          <span>{{ $t('wecomIncludeCode') }}</span>
          <el-tooltip :content="$t('wecomCodeHint')">
            <Icon class="warning" icon="mingcute:information-line" width="16" height="16" tabindex="0"
                  :aria-label="$t('wecomCodeHint')"/>
          </el-tooltip>
        </span>
        <el-switch v-model="content.includeCode" :aria-label="$t('wecomIncludeCode')" :disabled="busy"/>
      </div>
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

const { t, locale } = useI18n()
const formId = useId()
const config = reactive({ enabled: false, hasWebhook: false })
const contentDefaults = { fromMode: 'show', showRecipient: true, includePreview: true, includeCode: false }
const content = reactive({ ...contentDefaults })
const displayFields = [{ field: 'showRecipient', label: 'recipient' }, { field: 'includePreview', label: 'emailText' }]
const optionWidth = computed(() => locale.value === 'en' ? '120px' : '100px')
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
    for (const key of Object.keys(contentDefaults)) {
      content[key] = config[key] ?? contentDefaults[key]
    }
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
    await wecomSet({ enabled: enabled.value, ...content, ...(url ? { webhookUrl: url } : {}) })
    Object.assign(config, {
      ...content,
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

.wecom-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 10px;
  font-size: var(--settings-control-font-size, 14px);
  line-height: 1.5;
  color: var(--el-text-color-regular);

  .el-select { width: v-bind(optionWidth); }
  .el-switch { flex-shrink: 0; }
}

.wecom-option-label {
  display: inline-flex;
  align-items: center;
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

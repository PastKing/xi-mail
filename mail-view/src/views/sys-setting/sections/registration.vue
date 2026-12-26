<template>
  <div class="sys-setting-section">
    <div v-if="inArea('address')" class="settings-card">
      <div class="card-title">{{ t('emailAddressSetting') }}</div>
      <div class="card-content">
        <div class="setting-item">
          <div><span>{{ t('addAccount') }}</span></div>
          <div><el-switch v-model="setting.addEmail" @change="change('addEmail')" :before-change="beforeChange" :active-value="0" :inactive-value="1" /></div>
        </div>
        <div class="setting-item">
          <div><span>{{ t('multipleEmail') }}</span><el-tooltip effect="dark" :content="t('multipleEmailDesc')"><Icon class="warning" icon="mingcute:information-line" width="18" height="18" /></el-tooltip></div>
          <div><el-switch v-model="setting.manyEmail" @change="change('manyEmail')" :before-change="beforeChange" :active-value="0" :inactive-value="1" /></div>
        </div>
        <div class="setting-item">
          <div><span>{{ t('emailPrefix') }}</span><el-tooltip :content="t('emailPrefixRulesHint')"><Icon class="warning" icon="mingcute:information-line" width="18" height="18" /></el-tooltip></div>
          <div class="email-prefix"><span>{{ t('atLeast') }}</span><el-input-number v-model="setting.minEmailPrefix" class="settings-number-input" controls-position="right" :aria-label="t('emailPrefix')" :min="1" :max="20" :disabled="isSaving('minEmailPrefix')" @change="change('minEmailPrefix')" /><span>{{ t('character') }}</span></div>
        </div>
        <div class="setting-item">
          <div>
            <span>{{ t('randomPrefixLength') }}</span
            ><el-tooltip :content="t('randomPrefixDesc')"
              ><Icon
                class="warning"
                icon="mingcute:information-line"
                width="18"
            /></el-tooltip>
          </div>
          <div>
            <el-input-number
              v-model="setting.randomPrefixLength"
              class="settings-number-input"
              controls-position="right"
              :aria-label="t('randomPrefixLength')"
              @change="change('randomPrefixLength')"
              :min="4"
              :max="32"
              :step="1"
            />
          </div>
        </div>
      </div>
    </div>
    <div v-if="inArea('delivery')" class="settings-card">
      <div class="card-title">{{ t('emailSetting') }}</div>
      <div class="card-content">
        <div class="setting-item">
          <div>{{ t('receiveEmail') }}</div>
          <div>
            <el-switch
              v-model="setting.receive"
              :active-value="0"
              :inactive-value="1"
              :before-change="beforeChange"
              @change="change('receive')"
            />
          </div>
        </div>
        <div class="setting-item setting-item--compact">
          <div>
            {{ t('autoRefresh')
            }}<el-tooltip :content="t('autoRefreshDesc')"
              ><Icon
                class="warning"
                icon="mingcute:information-line"
                width="18"
            /></el-tooltip>
          </div>
          <div>
            <el-select
              v-model="setting.autoRefresh"
              :aria-label="t('autoRefresh')"
              class="settings-compact-select refresh-interval-select"
              popper-class="sys-setting-popper"
              @change="change('autoRefresh')"
              ><el-option
                v-for="item in autoRefreshOptions"
                :key="item.value"
                :label="item.label"
                :value="item.value"
            /></el-select>
          </div>
        </div>
        <div class="setting-item">
          <div>{{ t('sendEmail') }}</div>
          <div>
            <el-switch
              v-model="setting.send"
              :active-value="0"
              :inactive-value="1"
              :before-change="beforeChange"
              @change="change('send')"
            />
          </div>
        </div>
        <div class="setting-item">
          <div>
            {{ t('noRecipientTitle')
            }}<el-tooltip :content="t('noRecipientDesc')"
              ><Icon
                class="warning"
                icon="mingcute:information-line"
                width="18"
            /></el-tooltip>
          </div>
          <div>
            <el-switch
              v-model="setting.noRecipient"
              :active-value="0"
              :inactive-value="1"
              :before-change="beforeChange"
              @change="change('noRecipient')"
            />
          </div>
        </div>
        <div class="setting-item sending-services">
          <div>
            <span>{{ t('sendProvider') }}</span
            ><el-tooltip :content="t('sendProviderDesc')"
              ><Icon
                class="warning"
                icon="mingcute:information-line"
                width="18"
            /></el-tooltip>
          </div>
          <div>
            <span class="provider-summary">{{
              t('sendingConfigCount', {
                domains: providerDomains.length,
                tokens: configurationCount,
              })
            }}</span
            ><el-button @click="openProviderManager">{{
              t('sendingManage')
            }}</el-button>
          </div>
        </div>
        <form class="settings-inline-field resend-webhook" @submit.prevent="saveWebhookSecret">
          <h3>{{ t('resendWebhookTitle') }}</h3>
          <p>{{ t('resendWebhookDescription') }}</p>
          <div class="webhook-endpoint"><span>{{ t('oauthCallbackUrl') }}</span><code>{{ webhookUrl }}</code></div>
          <label class="webhook-secret-field"><span>Signing Secret</span>
            <el-input v-model="webhookSecret" type="password" show-password autocomplete="new-password"
              :disabled="webhookSaving" :placeholder="setting.hasResendWebhookSecret ? t('oauthSecretKept') : 'whsec_…'" />
          </label>
          <div class="webhook-secret-actions">
            <el-tag :type="setting.hasResendWebhookSecret ? 'success' : 'warning'" size="small">{{ t(setting.hasResendWebhookSecret ? 'resendWebhookConfigured' : 'resendWebhookUnconfigured') }}</el-tag>
            <el-button type="primary" native-type="submit" :loading="webhookSaving" :disabled="webhookSaving">{{ t('save') }}</el-button>
          </div>
        </form>
      </div>
    </div>
    <el-dialog
      class="sys-setting-dialog sending-services-dialog"
      v-model="providerDialogShow"
      :title="t('sendProvider')"
      :close-on-click-modal="false"
      :before-close="closeProviderManager"
      @closed="resetProviderManager"
    >
      <div class="provider-toolbar">
        <el-input v-model="providerSearch" :disabled="editorOpen" clearable :placeholder="t('sendingSearch')" :aria-label="t('sendingSearch')">
          <template #prefix><Icon icon="mingcute:search-line" width="16" /></template>
        </el-input>
        <el-button type="primary" :aria-label="t('sendingAdd')" :title="t('sendingAdd')" :disabled="settingLoading" @click="openTokenForm()">
          <Icon icon="mingcute:add-line" width="18" /><span class="provider-add-label">{{ t('sendingAdd') }}</span>
        </el-button>
      </div>
      <div ref="providerList" class="provider-domain-list">
        <div v-if="pagedProviderDomains.length" class="provider-head" aria-hidden="true">
          <span>{{ t('domain') }}</span>
          <span>{{ t('sendingConfigured') }}</span>
          <span>{{ t('sendingDefault') }}</span>
        </div>
        <template v-for="row in displayedRows" :key="row?.domain || 'new'">
          <article v-if="row" class="provider-domain-row" :class="{ 'has-editor': editorOpen && editorDomain === row.domain }">
            <strong class="provider-domain-name" :title="row.domain">{{ row.domain }}</strong>
            <div class="provider-credentials">
              <el-button
                v-for="provider in row.providers"
                :key="provider.id"
                :class="{'is-default-provider': effectiveProvider(row) === provider.id}"
                :aria-pressed="editorOpen && editorDomain === row.domain && tokenForm.originalService === provider.id"
                :title="t('sendingEdit') + ' · ' + provider.name"
                :disabled="settingLoading"
                @click="openTokenForm(provider.id, row.domain)"
              >
                <span class="provider-dot" :data-provider="provider.id" aria-hidden="true"></span>
                {{ provider.name }}
                <Icon class="provider-edit-icon" icon="mingcute:edit-2-line" width="13" aria-hidden="true" />
              </el-button>
              <el-tooltip v-if="canAddProvider(row)" :content="t('sendingAddForDomain')" :trigger-keys="[]">
                <button type="button" class="xi-icon-button provider-add" :aria-label="t('sendingAddForDomain') + ' ' + row.domain" :disabled="settingLoading" @click="openTokenForm('',row.domain)">
                  <Icon icon="mingcute:add-line" width="16" />
                </button>
              </el-tooltip>
            </div>
            <div class="provider-routing" :title="t('sendingDefault')">
              <el-select
                :model-value="row.value"
                :empty-values="[null, undefined]"
                :aria-label="t('sendingDefault') + ' ' + row.domain"
                :disabled="settingLoading || editorOpen"
                popper-class="sys-setting-popper provider-route-popper"
                @change="value => editSetting({ sendProviders: { [row.domain]: value } })"
              >
                <template #label="{ label }">
                  <span class="provider-route-full">{{ label }}</span>
                  <span class="provider-route-brief">{{ t(row.value ? 'sendingManual' : 'sendProviderAuto') }}</span>
                </template>
                <el-option :label="t('sendingAutoChannel', { service: automaticProvider(row) })" value="" />
                <el-option
                  v-for="provider in routeProviders(row)"
                  :key="provider.id"
                  :label="provider.name"
                  :value="provider.id"
                  :aria-description="provider.recommended ? t('sendingRecommended') : undefined"
                >
                  {{ provider.name }}<small v-if="provider.recommended" class="provider-recommended" aria-hidden="true">{{ t('sendingRecommended') }}</small>
                </el-option>
              </el-select>
            </div>
            <small v-if="row.value === 'cloudflare' && !setting.cloudflareEmailAvailable" class="provider-unavailable">{{ t('cloudflareEmailUnavailable') }}</small>
          </article>
          <div v-if="editorOpen && (row?.domain || '') === editorDomain"
            class="provider-editor" role="group" :aria-label="editorTitle">
            <el-form label-position="top" @submit.prevent="saveToken">
              <el-form-item :label="t('sendingService')"
                ><el-select
                  v-model="tokenForm.service"
                  @change="tokenForm.token = ''"
                  :aria-label="t('sendingService')"
                  :disabled="!!tokenAction"
                  popper-class="sys-setting-popper"
                >
                  <el-option
                    v-for="provider in providerOptions"
                    :key="provider.id"
                    :label="provider.name"
                    :value="provider.id"
                    :aria-description="provider.recommended ? t('sendingRecommended') : undefined"
                    :disabled="provider.id === 'cloudflare' && !setting.cloudflareEmailAvailable"
                  >
                    {{ provider.name }}<small v-if="provider.recommended" class="provider-recommended" aria-hidden="true">{{ t('sendingRecommended') }}</small>
                  </el-option>
                </el-select>
              </el-form-item>
              <el-form-item v-if="!editorDomain" :label="t('domain')"
                ><el-select
                  v-model="tokenForm.domain"
                  :aria-label="t('domain')"
                  filterable
                  :disabled="!!tokenAction"
                  popper-class="sys-setting-popper"
                  ><el-option
                    v-for="domain in availableDomains"
                    :key="domain"
                    :label="domain"
                    :value="domain" /></el-select
              ></el-form-item>
              <el-form-item v-if="tokenForm.service !== 'cloudflare'" :label="credentialLabel"
                ><el-input
                  v-model="tokenForm.token"
                  :disabled="!!tokenAction"
                  type="password"
                  show-password
                  autocomplete="off"
                  :aria-label="credentialLabel"
                  :placeholder="tokenForm.service === 'smtpdog' ? t('smtpDogKeyPlaceholder') : t(tokenForm.existing ? 'sendingReplaceToken' : 'sendingTokenPlaceholder')"
              /></el-form-item>
              <p class="provider-service-hint">{{ t(serviceHint) }}</p>
              <div class="provider-form-actions">
                <el-button
                  v-if="tokenForm.existing"
                  type="danger"
                  text
                  :loading="tokenAction === 'delete'"
                  :disabled="!!tokenAction && tokenAction !== 'delete'"
                  @click="deleteToken"
                >{{ t('delete') }}</el-button>
                <el-button :disabled="!!tokenAction" @click="cancelEditing">{{ t('cancel') }}</el-button>
                <el-button
                  type="primary"
                  native-type="submit"
                  :loading="tokenAction === 'save'"
                  :disabled="!!tokenAction && tokenAction !== 'save' || !tokenForm.domain || (tokenForm.service !== 'cloudflare' && !tokenForm.token.trim()) || (tokenForm.service === 'cloudflare' && !setting.cloudflareEmailAvailable)"
                >{{ t('save') }}</el-button>
              </div>
            </el-form>
          </div>
        </template>
        <el-empty v-if="!displayedRows.length" :description="t(providerDomains.length ? 'sendingNoMatches' : 'sendProviderEmpty')" :image-size="72" />
      </div>
      <div v-if="providerDomains.length" class="provider-list-footer">
        <span>{{ t('sendingConfigCount',{domains:filteredProviderDomains.length,tokens:filteredCount}) }}</span>
        <el-pagination v-if="filteredProviderDomains.length > providerPageSize" v-model:current-page="providerPage" :disabled="editorOpen" :page-size="providerPageSize" :total="filteredProviderDomains.length" layout="prev, pager, next" :pager-count="5" />
      </div>
    </el-dialog>
  </div>
</template>
<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Icon } from '@iconify/vue';
import { useI18n } from 'vue-i18n';
import { useServerStore } from '@/store/server.js';
import { useSysSetting } from '../use-sys-setting.js';
defineOptions({ name: 'sys-setting-registration' });
const props = defineProps({settingsArea:{type:String,default:''}});
const route = useRoute();
const sectionArea = computed(() => {
  if (props.settingsArea) return props.settingsArea;
  if (['emailPrefix','randomPrefixLength','addAccount','multipleEmail'].includes(route.query.find)) return 'address';
  if (['receiveEmail','sendEmail','autoRefresh','noRecipientTitle','sendProvider','resendWebhookTitle'].includes(route.query.find)) return 'delivery';
  return '';
});
const inArea = area => !sectionArea.value || sectionArea.value === area;
const { t } = useI18n();
const {
  setting,
  settingStore,
  isSaving,
  settingLoading,
  editSetting,
  change,
  beforeChange,
  onSettingsDirty,
} = useSysSetting();
const serverStore = useServerStore();
const webhookUrl = computed(() => new URL(serverStore.getActiveBaseURL().replace(/\/+$/, '') + '/webhooks', window.location.origin).href);
const webhookSecret = ref('');
const webhookSaving = computed(() => isSaving('resendWebhookSecret'));
onSettingsDirty(() => !!webhookSecret.value, () => { webhookSecret.value = ''; });
async function saveWebhookSecret() {
  if (!webhookSaving.value && await editSetting({ resendWebhookSecret: webhookSecret.value })) webhookSecret.value = '';
}
const providerDialogShow = ref(false),
  editorOpen = ref(false);
const tokenAction = ref('');
const providerSearch = ref(''), providerPage = ref(1), providerPageSize = 10;
const providerList = ref(null);
const editorDomain = ref('');
let listOffset = 0;
const providers = [
  { id: 'resend', name: 'Resend', field: 'resendTokens', recommended: true },
  { id: 'queensmtp', name: 'QueenSMTP', field: 'queenTokens' },
  { id: 'sendflare', name: 'SendFlare', field: 'sendflareTokens', recommended: true },
  { id: 'smtpdog', name: 'SMTPDog', field: 'smtpDogTokens' },
  { id: 'cloudflare', name: 'Cloudflare Email', field: null },
];
// Keep the automatic delivery priority independent of the menu order.
const providerOptions = [...providers].sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended));
const tokenForm = reactive({
  service: 'resend',
  domain: '',
  token: '',
  existing: false,
  originalService: '',
});
const credentialLabel = computed(() => tokenForm.service === 'smtpdog' ? 'API Key' : 'API Token');
const editorTitle = computed(() => t(tokenForm.existing ? 'sendingEdit' : 'sendingAdd'));
const serviceHint = computed(() => {
  const provider = providers.find(item => item.id === tokenForm.service);
  if (provider?.recommended) return 'sendingRecommendedHint';
  return ({ smtpdog: 'smtpDogDomainHint', cloudflare: 'cloudflareEmailDomainHint' })[tokenForm.service] || 'sendingTokenHint';
});
const providerDomains = computed(() => {
  const domains = [
    ...new Set(
      providers.flatMap((provider) => provider.field
        ? Object.keys(setting.value[provider.field] || {})
        : Object.entries(setting.value.sendProviders || {}).filter(([, value]) => value === provider.id).map(([domain]) => domain)),
    ),
  ];
  return domains.filter(domain => providers.some(provider => provider.field ? !!setting.value[provider.field]?.[domain] : setting.value.sendProviders?.[domain] === provider.id)).map((domain) => ({
    domain,
    providers: providers.filter(
      (provider) => provider.field
        ? !!setting.value[provider.field]?.[domain]
        : setting.value.sendProviders?.[domain] === provider.id,
    ),
    value: setting.value.sendProviders?.[domain] || '',
  }));
});
const filteredProviderDomains = computed(() => {
  const query = providerSearch.value.trim().toLowerCase();
  return providerDomains.value.filter(row => !query || row.domain.toLowerCase().includes(query) || row.providers.some(provider => provider.name.toLowerCase().includes(query)));
});
const pagedProviderDomains = computed(() => filteredProviderDomains.value.slice((providerPage.value-1)*providerPageSize,providerPage.value*providerPageSize));
watch(providerSearch,()=>{providerPage.value=1;});
const displayedRows = computed(() =>
  editorOpen.value && !editorDomain.value ? [null, ...pagedProviderDomains.value] : pagedProviderDomains.value
);
watch([providerSearch, providerPage], () => {
  if (providerList.value) providerList.value.scrollTop = 0;
});
watch(()=>filteredProviderDomains.value.length, length=>{providerPage.value=Math.min(providerPage.value,Math.max(1,Math.ceil(length/providerPageSize)));});
function automaticProvider(row) { return providers.find(provider=>provider.field && row.providers.some(item=>item.id===provider.id))?.name || t('sendingNoChannel'); }
function effectiveProvider(row) { return row.value || providers.find(provider=>provider.field && row.providers.some(item=>item.id===provider.id))?.id; }
function routeProviders(row) {
  return providerOptions.filter(provider =>
    row.providers.includes(provider) || (provider.id === 'cloudflare' && setting.value.cloudflareEmailAvailable));
}
const countServices = rows => rows.reduce((count, row) => count + row.providers.length, 0);
const configurationCount = computed(() => countServices(providerDomains.value));
const filteredCount = computed(() => countServices(filteredProviderDomains.value));
const canAddProvider = row => providerOptions.some(provider =>
  !row.providers.includes(provider) && (provider.field || setting.value.cloudflareEmailAvailable));
const availableDomains = computed(() => [
  ...new Set([
    ...(settingStore.domainList || []).map((domain) =>
      domain.replace(/^@/, ''),
    ),
    ...providerDomains.value.map((row) => row.domain),
  ]),
]);
const autoRefreshOptions = computed(() => [
  { label: t('disable'), value: 0 },
  ...[3, 5, 10, 15, 20].map((value) => ({ label: value + 's', value })),
]);
async function openTokenForm(service = 'resend', domain = '') {
  if (tokenAction.value || settingLoading.value) return;
  if (editorOpen.value) {
    const same = editorDomain.value === domain && tokenForm.originalService === (domain ? service : '');
    await cancelEditing();
    if (same || editorOpen.value) return;
  }
  editorDomain.value = domain;
  listOffset = providerList.value?.scrollTop || 0;
  const existing = !!service && !!domain;
  service = service || providerOptions.find(provider => !provider.field ? setting.value.cloudflareEmailAvailable && setting.value.sendProviders?.[domain] !== provider.id : !setting.value[provider.field]?.[domain])?.id || 'resend';
  Object.assign(tokenForm, {
    service,
    domain: domain || availableDomains.value.find(item => !setting.value.resendTokens?.[item]) || availableDomains.value[0] || '',
    token: '',
    existing,
    originalService: existing ? service : '',
  });
  editorOpen.value = true;
  await nextTick();
  const list = providerList.value;
  const editor = list?.querySelector('.provider-editor');
  if (!editor) return;
  const box = list.getBoundingClientRect();
  const top = box.top + (list.querySelector('.provider-head')?.offsetHeight || 0);
  const start = (list.querySelector('.has-editor') || editor).getBoundingClientRect().top;
  const end = editor.getBoundingClientRect().bottom;
  list.scrollTop += Math.min(start - top, Math.max(0, end - box.bottom));
}
function openProviderManager() {
  resetProviderManager(); providerDialogShow.value = true;
}
function resetProviderManager() {
  editorDomain.value = '';
  listOffset = 0;
  tokenForm.token = ''; editorOpen.value = false; providerSearch.value = ''; providerPage.value = 1;
}
async function cancelEditing() {
  if (tokenAction.value) return;
  if (tokenForm.token.trim()) {
    try { await ElMessageBox.confirm(t('sendingDiscardToken'), {confirmButtonText:t('confirm'),cancelButtonText:t('cancel'),type:'warning'}); }
    catch { return; }
  }
  await finishEditing();
}
async function finishEditing() {
  tokenForm.token = '';
  editorOpen.value = false;
  editorDomain.value = '';
  await nextTick();
  if (providerList.value) providerList.value.scrollTop = listOffset;
}
async function closeProviderManager(done) {
  if (tokenAction.value) return;
  if (editorOpen.value) { await cancelEditing(); return; }
  done();
}
async function saveToken() {
  if (tokenAction.value) return;
  const provider = providers.find((item) => item.id === tokenForm.service);
  if (!provider || !tokenForm.domain) return;
  if (provider.id === 'cloudflare' && !setting.value.cloudflareEmailAvailable) return;
  if (provider.field && !tokenForm.token.trim()) return;
  const original = providers.find((item) => item.id === tokenForm.originalService);
  const switching = original && original.id !== provider.id;
  if (provider.field && (!original || switching) && setting.value[provider.field]?.[tokenForm.domain]) {
    try {
      await ElMessageBox.confirm(t(switching ? 'sendingOverwriteConfirm' : 'sendingReplaceConfirm', {
        service: provider.name,
        domain: tokenForm.domain,
      }), {
        type: 'warning',
        confirmButtonText: t('confirm'),
        cancelButtonText: t('cancel'),
      });
    } catch {
      return;
    }
  }
  const payload = {};
  if (provider.field) {
    payload[provider.field] = { [tokenForm.domain]: tokenForm.token.trim() };
  }
  if (provider.id === 'cloudflare' || (switching && original?.id === 'cloudflare')) {
    payload.sendProviders = { [tokenForm.domain]: provider.id };
  } else if (switching) {
    if (original?.field) payload[original.field] = { [tokenForm.domain]: '' };
    if (setting.value.sendProviders?.[tokenForm.domain] === original.id)
      payload.sendProviders = { [tokenForm.domain]: provider.id };
  }
  tokenAction.value = 'save';
  let ok;
  try { ok = await editSetting(payload); } finally { tokenAction.value = ''; }
  if (ok) await finishEditing();
}
async function deleteToken() {
  if (tokenAction.value) return;
  const provider = providers.find((item) => item.id === tokenForm.originalService);
  if (!provider) return;
  try {
    await ElMessageBox.confirm(
      t('sendingDeleteConfirm', {
        service: provider.name,
        domain: tokenForm.domain,
      }),
      {
        type: 'warning',
        confirmButtonText: t('confirm'),
        cancelButtonText: t('cancel'),
      },
    );
  } catch {
    return;
  }
  const payload = provider.field ? { [provider.field]: { [tokenForm.domain]: '' } } : {};
  if (setting.value.sendProviders?.[tokenForm.domain] === provider.id)
    payload.sendProviders = { [tokenForm.domain]: '' };
  tokenAction.value = 'delete';
  try { if (await editSetting(payload)) await finishEditing(); } finally { tokenAction.value = ''; }
}
</script>
<style scoped lang="scss">
.resend-webhook.settings-inline-field { padding-top: 16px; border-top: 1px solid var(--el-border-color-extra-light); border-bottom: 0; }
.resend-webhook h3 { margin: 0; font-size: 14px; font-weight: 600; }
.webhook-endpoint { display: flex; flex-wrap: wrap; gap: 6px 12px; margin-bottom: 12px; font-size: 12px; }
.webhook-endpoint code { min-width: 0; overflow-wrap: anywhere; color: var(--el-text-color-secondary); }
.webhook-secret-field { display: grid; gap: 8px; font-size: 12px; }
.webhook-secret-actions { margin-top: 12px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.email-prefix {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.prefix-filter {
  display: grid;
  gap: 10px;
  margin: 18px 0;
}
.save-prefix {
  width: 100%;
}
.provider-summary {
  color: var(--el-text-color-secondary);
  font-size: 14px;
}

.provider-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
  .el-input { min-width: 0; }
  > .el-button { flex: none; }
}
.provider-add-label { margin-inline-start: 5px; }
.provider-domain-list {
  overflow-y: auto;
  max-height: min(60dvh, 516px);
  overscroll-behavior: contain;
  scrollbar-width: thin;
}
.provider-domain-row, .provider-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.33fr) 174px;
  gap: 12px;
  align-items: center;
  padding: 9px 8px;
}
.provider-head {
  position: sticky;
  top: 0;
  z-index: 2;
  font-size: 13px;
  color: var(--el-text-color-secondary);
  background: linear-gradient(var(--el-fill-color-light), var(--el-fill-color-light)), var(--el-bg-color-overlay);
  border-radius: 6px;
  > :last-child { padding-inline-start: 10px; }
}
.provider-domain-row {
  min-height: 54px;
  & + & { border-top: 1px solid var(--el-border-color-extra-light); }
}
.provider-domain-name {
  font-size: 14px;
  line-height: 1.4;
  font-weight: 500;
  color: var(--el-text-color-primary);
  overflow-wrap: anywhere;
}
.provider-route-brief { display: none; }
.provider-credentials {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}
.provider-credentials .el-button {
  margin: 0;
  padding: 0 8px;
  height: 28px;
  border-radius: 6px;
  border: 0;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 13px;
  .provider-edit-icon { visibility: hidden; margin-inline-start: 4px; }
  &.is-default-provider { color: var(--el-color-primary); }
  &:hover, &:focus-visible {
    background: var(--el-fill-color-light);
    color: var(--el-color-primary);
    .provider-edit-icon { visibility: visible; }
  }
}
.provider-add { color: var(--el-text-color-secondary); }
.provider-dot { width:6px; height:6px; margin-right:6px; border-radius:50%; background:var(--el-text-color-placeholder); }
.provider-dot[data-provider=resend] { background:#64748b; }
.provider-dot[data-provider=queensmtp] { background:#9580bd; }
.provider-dot[data-provider=sendflare] { background:#54a696; }
.provider-dot[data-provider=smtpdog] { background:#c68b38; }
.provider-dot[data-provider=cloudflare] { background:#e49c53; }
.provider-recommended {
  margin-inline-start: 8px;
  padding: 2px 5px;
  border-radius: 4px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 12px;
  font-weight: 500;
  vertical-align: 1px;
}
.provider-routing {
  display: grid;
  gap: 4px;
  min-width: 0;
  :deep(.el-select__wrapper) {
    padding-inline: 10px 6px;
    gap: 4px;
    font-size: 13px;
    box-shadow: none;
    background-color: transparent;
    &:hover, &.is-focused { background: var(--el-fill-color-light); }
    &.is-focused { box-shadow: inset 0 0 0 1px var(--el-color-primary); }
  }
}
.provider-unavailable { grid-column: 1 / -1; color: var(--el-color-warning); font-size: 12px; line-height: 1.5; }
.provider-list-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
  border-top: 1px solid var(--el-border-color-lighter);
  padding: 12px 0 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
  :deep(.el-pagination) {
    --el-pagination-button-width: 28px;
    --el-pagination-button-height: 28px;
  }
}
.provider-editor {
  padding: 14px;
  background: var(--el-fill-color-extra-light);
  border-block: 1px solid var(--el-border-color-lighter);
  :deep(.el-form) {
    display: grid;
    grid-template-columns: minmax(142px, .75fr) minmax(0, 1fr) minmax(0, 1.25fr);
    gap: 12px;
  }
  :deep(.el-form-item) { margin: 0; min-width: 0; }
  :deep(.el-form-item__label) { margin-bottom: 5px; font-size: 13px; }
}
.has-editor + .provider-editor :deep(.el-form) {
  grid-template-columns: minmax(145px, 1fr) minmax(0, 2fr);
}
.provider-service-hint {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1.5;
}
.provider-form-actions {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  .el-button { margin: 0; min-width: 68px; }
  .el-button--danger { margin-inline-end: auto; min-width: auto; padding-inline: 4px; }
}
@media (max-width: 650px) {
  .provider-head, .provider-route-full, .provider-dot { display: none; }
  .provider-domain-list { max-height: min(68dvh, 560px); }
  .provider-domain-row {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0 8px;
    padding: 5px 0;
  }
  .provider-domain-name {
    min-width: 0;
    font-size: 15px;
    padding-block: 5px;
  }
  .provider-routing {
    grid-area: 1 / 2;
    width: 70px;
    :deep(.el-select__wrapper) { padding: 0 3px; gap: 5px; min-height: 34px; }
    :deep(.el-select__selected-item) { text-align: end; }
    :deep(.el-select__caret) { font-size: 12px; }
    .provider-route-brief { display: inline; color: var(--el-text-color-secondary); }
  }
  .provider-credentials {
    grid-column: 1 / -1;
    position: relative;
    gap: 0 16px;
    &:has(.provider-add) { padding-right: 34px; }
    .el-button {
      padding: 0;
      height: 34px;
      font-size: 13px;
      .provider-edit-icon { visibility: visible; margin-inline: 5px 0; opacity: .78; }
      &:hover, &:focus-visible { box-shadow: none; padding: 0; }
      &[aria-pressed=true] { text-decoration: underline; text-underline-offset: 4px; }
    }
    .provider-add {
      position: absolute;
      right: 0;
      top: 0;
      width: 32px;
      height: 34px;
      color: var(--el-text-color-regular);
    }
  }
  .provider-toolbar { gap: 9px; margin-bottom: 6px; }
  .provider-add-label { display: none; }
  .provider-toolbar > .el-button { width: 36px; padding: 0; }
  .provider-editor {
    padding: 10px;
    :deep(.el-form), .has-editor + & :deep(.el-form) {
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
    }
  }
  .provider-list-footer {
    font-size: 12px;
    padding-top: 9px;
    :deep(.el-pagination) { margin-inline-start: auto; }
  }
}
</style>

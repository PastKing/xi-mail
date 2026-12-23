<template>
  <el-dialog v-model="open" append-to-body align-center class="batch-folder-dialog"
             :title="t('folderBatch')" width="min(460px, calc(100vw - 24px))"
             :show-close="!saving" :close-on-click-modal="!saving" :close-on-press-escape="!saving"
             @closed="emit('close')">
    <el-input v-model="search" class="batch-search" :placeholder="t('folderBatchSearch')" :aria-label="t('folderBatchSearch')"
              clearable :disabled="saving">
      <template #prefix><Icon icon="mingcute:search-line" width="16" /></template>
    </el-input>
    <div class="batch-summary">
      <label>
        <input type="checkbox" :checked="allChecked" :indeterminate="matchedCount > 0 && !allChecked"
               :disabled="loading || failed || saving || !matches.length" @change="toggleAll">
        {{ t('folderBatchAll', {count:matches.length}) }}
      </label>
      <div class="batch-selection">
        <span aria-live="polite">{{ t('folderBatchSelected',{count:selected.size}) }}</span>
        <button v-if="selected.size" type="button" :disabled="saving" @click="resetSelection">{{ t('clear') }}</button>
      </div>
    </div>
    <div ref="list" class="batch-list" :style="{ '--row-count': Math.min(10, Math.max(2, rows.length)) }" @scroll="showMore">
      <button v-if="failed" type="button" class="retry" @click="load">{{ t('folderBatchRetry') }}</button>
      <template v-else>
        <label v-for="row in matches.slice(0, visible)" :key="row.accountId" class="batch-row"
               :class="{picked:selected.has(row.accountId)}">
          <input type="checkbox" :checked="selected.has(row.accountId)" :disabled="saving"
                 @click="toggle(row.accountId, $event.shiftKey)">
          <span :title="row.email">{{ row.email }}</span>
          <small v-if="row.name && row.name !== row.email.split('@')[0]" :title="row.name">{{ row.name }}</small>
        </label>
        <div v-if="loading || !matches.length" class="empty">{{ t(loading ? 'loadingIndicator' : 'folderBatchEmpty') }}</div>
      </template>
    </div>
    <template #footer>
      <div class="batch-target">
        <el-input v-if="target === -1" ref="nameInput" v-model="newName" class="batch-name" :disabled="saving"
                  :placeholder="t('mailboxFolderName')" :aria-label="t('mailboxFolderName')" maxlength="48"
                  @keyup.enter="save">
          <template #prefix><Icon icon="mingcute:folder-line" width="16"/></template>
          <template v-if="destinations.length || folderId !== 0" #suffix>
            <button type="button" class="xi-icon-button" :disabled="saving" :title="t('folderBatchTarget')"
                    :aria-label="t('folderBatchTarget')" @click="target=null">
              <Icon icon="mingcute:close-line" width="15"/>
            </button>
          </template>
        </el-input>
        <el-select v-else v-model="target" :placeholder="t('folderBatchTarget')" :aria-label="t('folderBatchTarget')"
                   :disabled="saving" filterable :fit-input-width="true">
          <template #prefix><Icon icon="mingcute:folder-line" width="16"/></template>
          <el-option :value="-1" :label="t('mailboxFolderCreate')">
            <span class="create-option"><Icon icon="mingcute:add-line" width="16"/>{{ t('mailboxFolderCreate') }}</span>
          </el-option>
          <el-option v-if="folderId !== 0" :value="0" :label="t('mailboxUnsorted')" />
          <el-option v-for="folder in destinations" :key="folder.folderId" :value="folder.folderId" :label="folder.name" :title="folder.name"/>
        </el-select>
        <el-button type="primary" :disabled="!canSave" :loading="saving" @click="save">{{ t('confirm') }}</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import {computed, onMounted, onBeforeUnmount, ref, watch} from 'vue';
import {useI18n} from 'vue-i18n';
import {Icon} from '@iconify/vue';
import {folderCandidates, updateFolders} from '@/request/account.js';

const props = defineProps({folderId:Number, folders:Array, keyword:String});
const emit = defineEmits(['close','created','moved']);
const {t} = useI18n();
const open = ref(true), saving = ref(false), loading = ref(false), failed = ref(false);
const search = ref(props.keyword || ''), rows = ref([]), selected = ref(new Set());
const list = ref(null), visible = ref(60), newName = ref('');
const destinations = computed(() => props.folders.filter(f => f.folderId !== props.folderId));
const target = ref(props.folders.length ? null : -1);
const nameInput = ref(null);
watch(target, value => {
  if (value === -1) nameInput.value?.focus();
}, {flush:'post'});
const matches = computed(() => {
  const query = search.value.trim().toLowerCase();
  return query ? rows.value.filter(r => r.email.toLowerCase().includes(query) || r.name?.toLowerCase().includes(query)) : rows.value;
});
const matchedCount = computed(() => matches.value.reduce((n,r) => n + Number(selected.value.has(r.accountId)),0));
const allChecked = computed(() => !!matches.value.length && matchedCount.value === matches.value.length);
const canSave = computed(() => !saving.value && !loading.value && !failed.value && selected.value.size > 0
  && target.value != null && (target.value !== -1 || !!newName.value.trim()));
let anchor = null, disposed = false;
watch(search, () => {
  anchor = null;
  visible.value = 60;
  if (list.value) list.value.scrollTop = 0;
});
function showMore({target:el}) {
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) visible.value += 60;
}
async function load() {
  loading.value = true;
  failed.value = false;
  rows.value = [];
  resetSelection();
  try {
    let after = 0;
    do {
      const page = await folderCandidates(props.folderId, after);
      if (disposed || !open.value) return;
      rows.value.push(...page.rows);
      after = page.next;
    } while (after);
  } catch { failed.value = true; }
  finally { loading.value = false; }
}
onMounted(load);
onBeforeUnmount(() => { disposed = true; });
function resetSelection() {
  selected.value.clear();
  anchor = null;
}
function toggle(id, range) {
  const first = range && anchor !== null ? matches.value.findIndex(r => r.accountId === anchor) : -1;
  const last = matches.value.findIndex(r => r.accountId === id);
  const checked = !selected.value.has(id);
  for (let i = first < 0 ? last : Math.min(first,last); i <= Math.max(first,last); i++) {
    const key = matches.value[i].accountId;
    if (checked) selected.value.add(key);
    else selected.value.delete(key);
  }
  anchor = id;
}
function toggleAll() {
  const remove = allChecked.value;
  for (const {accountId} of matches.value) {
    if (remove) selected.value.delete(accountId);
    else selected.value.add(accountId);
  }
  anchor = null;
}
async function save() {
  if (!canSave.value) return;
  if (selected.value.size > 5000) return ElMessage.warning(t('folderBatchLimit'));
  saving.value = true;
  try {
    const accountIds = rows.value.filter(r => selected.value.has(r.accountId)).map(r => r.accountId);
    const name = target.value === -1 ? newName.value.trim() : target.value === 0 ? t('mailboxUnsorted')
      : destinations.value.find(f => f.folderId === target.value)?.name;
    if (target.value === -1) {
      const created = await updateFolders({action:'create',name});
      target.value = created.folderId;
      emit('created');
    }
    await updateFolders({action:'moveMany',folderId:target.value,accountIds});
    emit('moved');
    open.value = false;
    ElMessage.success(t('folderBatchDone',{count:accountIds.length,name}));
  } finally { saving.value = false; }
}
</script>

<style scoped>
:global(.batch-folder-dialog.el-dialog) {
  --gutter:clamp(14px,4vw,20px);
  padding:0; border-radius:13px; display:flex; flex-direction:column;
  max-height:calc(100dvh - 24px); overflow:auto;
}
:global(.batch-folder-dialog .el-dialog__header) { padding:16px 44px 12px var(--gutter); }
:global(.batch-folder-dialog .el-dialog__title) { font-size:16px; font-weight:600; }
:global(.batch-folder-dialog .el-dialog__headerbtn) { top:4px; right:4px; }
:global(.batch-folder-dialog .el-dialog__body) {
  display:flex; flex-direction:column; min-height:120px; padding:0 var(--gutter);
}
:global(.batch-folder-dialog .el-dialog__footer) {
  padding:12px var(--gutter) 15px; border-top:1px solid var(--el-border-color-lighter);
}
.batch-search { flex:none; }
.batch-search :deep(.el-input__wrapper) {
  min-height:34px; background:var(--base-fill); border-radius:8px; box-shadow:none;
}
.batch-search :deep(.el-input__inner) { font-size:13px; }
.batch-summary,.batch-target,.batch-row,.batch-summary label,.batch-selection,.create-option {
  display:flex; align-items:center; gap:10px; min-width:0;
}
.batch-summary { flex:none; justify-content:space-between; flex-wrap:wrap; gap:4px; padding:10px 0 8px;
  font-size:13px; border-bottom:1px solid var(--el-border-color-lighter); }
.batch-selection { font-size:12px; color:var(--el-text-color-secondary); gap:8px; }
.batch-summary button,.retry { font:inherit; background:none; border:0; padding:0; color:var(--el-color-primary); cursor:pointer; }
.batch-list {
  --row-height:36px;
  height:min(44dvh,332px,calc(var(--row-count) * var(--row-height) + 8px));
  min-height:40px; overflow:auto; overscroll-behavior:contain;
  scrollbar-width:thin; margin-inline:-7px; padding-block:4px;
}
.batch-row { min-height:var(--row-height); padding:6px 7px; border-radius:6px; font-size:13px; line-height:1.45; }
.batch-row span { flex:1; min-width:0; overflow-wrap:anywhere; color:var(--el-text-color-primary); }
.batch-row small { max-width:28%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
  font-size:12px; color:var(--el-text-color-secondary); }
.batch-row.picked { background:color-mix(in srgb,var(--el-color-primary) 5%, transparent); }
@media (hover:hover) { .batch-row:hover { background:var(--el-fill-color-light); } }
label,input[type=checkbox] { cursor:pointer; }
input[type=checkbox] {
  appearance:none; display:grid; place-content:center; margin:0; width:15px; height:15px;
  flex:none; border:1px solid var(--el-border-color); border-radius:4px;
}
input:is(:checked,:indeterminate) { background:var(--el-color-primary); border-color:var(--el-color-primary); }
input:checked::after { content:''; width:5px; height:9px; border:solid white; border-width:0 2px 2px 0; transform:translateY(-1px) rotate(45deg); }
input:indeterminate::after { content:''; width:8px; height:2px; background:white; }
input:focus-visible { outline:2px solid var(--el-color-primary-light-5); outline-offset:2px; }
input:disabled { opacity:.55; cursor:default; }
.batch-target .el-select,.batch-name { flex:1; min-width:0; }
.batch-target :deep(.el-select__wrapper),.batch-name :deep(.el-input__wrapper),.batch-target .el-button {
  min-height:34px; border-radius:7px; font-size:13px;
}
.batch-target .el-button { padding-inline:18px; }
.batch-name .xi-icon-button { width:24px; height:24px; margin-inline-end:-5px; }
.create-option { color:var(--el-color-primary); gap:6px; }
.create-option svg { flex:none; }
@media (max-width:480px) {
  .batch-list { --row-height:40px; }
  .batch-row { gap:8px; }
  .batch-summary label { gap:8px; }
  .batch-target { gap:8px; }
  .batch-target .el-button { padding-inline:13px; }
}
@media (max-height:390px) {
  :global(.batch-folder-dialog .el-dialog__header) { padding-block:10px; }
  :global(.batch-folder-dialog .el-dialog__footer) { padding-block:8px; }
}
.empty,.retry { display:block; text-align:center; margin:20px auto; color:var(--el-text-color-secondary); }
</style>

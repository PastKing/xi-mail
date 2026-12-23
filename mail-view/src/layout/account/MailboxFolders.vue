<template>
  <div class="folder-bar">
    <el-dropdown trigger="click" placement="bottom-start">
      <button type="button" class="folder-trigger" :aria-label="$t('mailboxFolderName') + ' ' + selectedLabel">
        <Icon icon="mingcute:folder-line" width="16" />
        <span>{{ selectedLabel }}</span>
        <Icon icon="mingcute:down-line" width="14" />
      </button>
      <template #dropdown>
        <el-dropdown-menu class="folder-options">
          <el-dropdown-item @click="selectFolder(-1)">
            <span class="folder-option"><span>{{ $t('mailboxAllFolders') }}</span><Icon v-if="modelValue===-1" icon="mingcute:check-line" width="16"/></span>
          </el-dropdown-item>
          <el-dropdown-item @click="selectFolder(0)">
            <span class="folder-option"><span>{{ $t('mailboxUnsorted') }}</span><Icon v-if="modelValue===0" icon="mingcute:check-line" width="16"/></span>
          </el-dropdown-item>
          <el-dropdown-item v-for="f in folders" :key="f.folderId" @click="selectFolder(f.folderId)">
            <span class="folder-option"><span class="folder-option-name">{{ f.name }}</span><Icon v-if="modelValue===f.folderId" icon="mingcute:check-line" width="16"/></span>
          </el-dropdown-item>
          <el-dropdown-item divided @click="manage=true">
            <span class="folder-option"><span>{{ $t('mailboxFolders') }}</span><Icon icon="mingcute:settings-3-line" width="16"/></span>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
    <button type="button" class="batch-entry" @click="batchOpen=true">{{ $t('folderBatch') }}</button>
  </div>
  <BatchFolderDialog v-if="batchOpen" :folder-id="modelValue" :folders="folders" :keyword="keyword"
                     @close="batchOpen=false" @created="reload" @moved="onBatchMoved" />
  <el-dialog v-model="manage" append-to-body :title="$t('mailboxFolders')" width="min(420px, calc(100vw - 32px))" @closed="resetForm">
    <form class="folder-form" @submit.prevent="saveName">
      <el-input ref="nameInput" v-model="name" maxlength="48" :placeholder="$t('mailboxFolderName')" :aria-label="$t('mailboxFolderName')" />
      <el-button type="primary" native-type="submit" :disabled="busy || !name.trim()">{{ $t(editId ? 'save' : 'mailboxFolderCreate') }}</el-button>
      <el-button v-if="editId" :disabled="busy" @click="resetForm">{{ $t('cancel') }}</el-button>
    </form>
    <p v-if="folders.length" class="folder-sort-hint">{{ $t('mailboxFolderSortHint') }}</p>
    <div class="folder-list">
      <div v-for="(f,i) in folders" :key="f.folderId" class="folder-item" :draggable="!busy" @dragstart="dragId=f.folderId"
           @dragover.prevent @drop.prevent="reorder(dragId,i)" @dragend="dragId=null">
        <span class="folder-name" :title="f.name">{{ f.name }}</span>
        <button class="xi-icon-button" :disabled="busy || i===0" :aria-label="$t('moveUp')" :title="$t('moveUp')" @click="reorder(f.folderId,i-1)"><Icon icon="mingcute:up-line" width="16" /></button>
        <button class="xi-icon-button" :disabled="busy || i===folders.length-1" :aria-label="$t('moveDown')" :title="$t('moveDown')" @click="reorder(f.folderId,i+1)"><Icon icon="mingcute:down-line" width="16" /></button>
        <button class="xi-icon-button" :disabled="busy" :aria-label="$t('rename')" :title="$t('rename')" @click="editId=f.folderId; name=f.name"><Icon icon="mingcute:edit-2-line" width="16" /></button>
        <button class="xi-icon-button" :disabled="busy" :aria-label="$t('delete')" :title="$t('delete')" @click="remove(f)"><Icon icon="mingcute:delete-2-line" width="16" /></button>
      </div>
    </div>
  </el-dialog>
</template>

<script setup>
import { ref, computed, onMounted, nextTick } from 'vue';
import { Icon } from '@iconify/vue';
import { useI18n } from 'vue-i18n';
import { listFolders, updateFolders } from '@/request/account.js';
import BatchFolderDialog from './BatchFolderDialog.vue';

const props = defineProps({modelValue:Number, keyword:String});
const emit = defineEmits(['update:modelValue','changed']);
const { t } = useI18n();
const folders = ref([]), manage = ref(false), busy = ref(false);
const batchOpen = ref(false);
function onBatchMoved() {
  if (props.modelValue !== -1) emit('changed');
}
const name = ref(''), editId = ref(null), dragId = ref(null);
const nameInput = ref(null);
const selectedLabel = computed(() => props.modelValue === -1 ? t('mailboxAllFolders')
  : props.modelValue === 0 ? t('mailboxUnsorted')
    : folders.value.find(f=>f.folderId===props.modelValue)?.name || t('mailboxAllFolders'));
let sequence = 0;
async function reload() {
  const request = ++sequence;
  const rows = await listFolders();
  if (request !== sequence || !Array.isArray(rows)) return;
  folders.value = rows;
  if (props.modelValue>0 && !rows.some(f=>f.folderId===props.modelValue)) emit('update:modelValue',-1);
}
onMounted(reload);
function resetForm() { name.value=''; editId.value=null; }
function selectFolder(id) { emit('update:modelValue',id); }
async function createFolder() {
  resetForm();
  manage.value=true;
  await nextTick();
  nameInput.value?.focus?.();
}
async function write(data, after) {
  if (busy.value) return;
  busy.value=true;
  try {
    await updateFolders(data);
    after?.();
    if (['order','delete','rename','create'].includes(data.action)) await reload();
  } finally { busy.value=false; }
}
function saveName() {
  if (name.value.trim()) return write({action:editId.value?'rename':'create',folderId:editId.value,name:name.value.trim()},resetForm);
}
async function remove(folder) {
  try { await ElMessageBox.confirm(t('mailboxFolderDelete',{name:folder.name}),{type:'warning'}); } catch { return; }
  await write({action:'delete',folderId:folder.folderId},()=>{
    if (editId.value===folder.folderId) resetForm();
    if (props.modelValue===0) emit('changed');
  });
}
function reorder(folderId,to) {
  const ids = folders.value.map(f=>f.folderId), from=ids.indexOf(folderId);
  if (from<0 || to<0 || to>=ids.length || from===to) return;
  ids.splice(to,0,ids.splice(from,1)[0]);
  return write({action:'order',folderIds:ids});
}
function moveTo(item, folderId) {
  return write({action:'move',accountId:item.accountId,folderId},()=>{
    if (props.modelValue!==-1) emit('changed');
    ElMessage.success(t('setSuccess'));
  });
}
function shift(item,direction) {
  return write({action:'shift',accountId:item.accountId,folderId:props.modelValue,direction},()=>emit('changed'));
}
defineExpose({moveTo,shift,reload,createFolder,folders});
</script>

<style scoped>
.folder-bar,.folder-form,.folder-item { display:flex; align-items:center; gap:6px; min-width:0; }
.folder-bar { min-height:36px; padding:2px 10px; color:var(--el-text-color-secondary); border-bottom:1px solid var(--el-border-color-lighter); }
.folder-bar :deep(.el-dropdown) { min-width:0; flex:1; }
.batch-entry { flex:none; border:0; border-radius:5px; padding:5px 4px; color:var(--el-text-color-secondary); background:none; cursor:pointer; font:inherit; font-size:12px; max-width:50%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.batch-entry:hover,.batch-entry:focus-visible { color:var(--el-color-primary); background:var(--el-color-primary-light-9); }
.folder-trigger { display:flex; align-items:center; gap:7px; width:100%; min-width:0; padding:5px 2px; border:0; color:var(--el-text-color-regular); background:transparent; font:inherit; font-size:13px; text-align:left; cursor:pointer; }
.folder-trigger span { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.folder-trigger:focus-visible { outline:2px solid var(--el-color-primary-light-5); outline-offset:1px; border-radius:5px; }
.folder-option { display:flex; align-items:center; justify-content:space-between; gap:16px; min-width:156px; }
.folder-option-name { max-width:190px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.folder-list { max-height:min(46vh,360px); overflow:auto; }
.folder-form { margin-bottom:8px; }
.folder-form .el-button { margin:0; }
.folder-sort-hint { margin:0 0 10px; color:var(--el-text-color-secondary); font-size:12px; line-height:1.5; }
.folder-item { padding:5px 0; border-bottom:1px solid var(--el-border-color-lighter); gap:2px; }
.folder-item button:disabled { opacity:.35; cursor:default; }
.folder-name { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }

:global(.folder-options.el-dropdown-menu) {
  box-sizing:border-box;
  width:max-content;
  max-width:calc(100vw - 16px);
  max-height:min(340px,calc(100dvh - 96px));
  overflow-y:auto;
  overscroll-behavior:contain;
  scrollbar-width:thin;
  scrollbar-color:transparent transparent;
}
:global(.folder-options.el-dropdown-menu:hover) { scrollbar-color:var(--el-border-color) transparent; }
:global(.folder-options .el-dropdown-menu__item) {
  box-sizing:border-box;
  height:32px;
  padding:0 10px;
  font-size:13px;
  line-height:32px;
}
:global(.folder-options .el-dropdown-menu__item.is-divided) {
  position:sticky;
  bottom:-5px;
  z-index:1;
  height:36px;
  background:var(--el-bg-color-overlay);
  line-height:36px;
}
:global(.folder-options.el-dropdown-menu::-webkit-scrollbar) { width:4px; }
:global(.folder-options.el-dropdown-menu::-webkit-scrollbar-thumb) { background:transparent; border-radius:4px; }
:global(.folder-options.el-dropdown-menu:hover::-webkit-scrollbar-thumb) { background:var(--el-border-color); }
</style>

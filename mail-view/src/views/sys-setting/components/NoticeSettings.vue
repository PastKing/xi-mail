<template>
  <section class="settings-card board-settings">
    <div class="card-title board-header">
      <span class="board-heading"><Icon icon="mingcute:announcement-line" width="16"/>{{ t('noticeTitle') }}</span>
      <div class="mode-row">
        <el-tooltip :content="t(modes.find(m=>m.value===board.mode)?.hint || 'noticeModeUpdates')" placement="top" :trigger-keys="[]">
          <span class="mode-label" tabindex="0">{{ t('noticePopup') }}<Icon icon="mingcute:question-line" width="14"/></span>
        </el-tooltip>
        <el-select class="mode-select" :aria-label="t('noticePopup')" :model-value="board.mode"
                   :disabled="busy" @change="setMode">
          <el-option v-for="m in modes" :key="m.value" :value="m.value" :label="t(m.title)" />
        </el-select>
      </div>
    </div>
    <div class="card-content">
      <div class="board-columns">
        <section class="primary-row">
          <header class="board-row">
            <h3>{{ t('announcement') }}</h3>
            <div class="row-ops">
              <el-button v-if="board.notice.title || board.notice.content" text @click="showPreview(board,'notice')">{{ t('preview') }}</el-button>
              <el-button class="settings-action" :disabled="busy" @click="edit('notice')">{{ t('manage') }}</el-button>
            </div>
          </header>
          <div v-if="board.notice.title || board.notice.content" class="primary-copy">
            <div class="entry-meta" v-if="board.notice.updatedAt">
              <time>{{ t('noticeUpdated',{date:noticeTime(board.notice.updatedAt,locale)}) }}</time>
            </div>
            <h4 v-if="board.notice.title">{{ board.notice.title }}</h4>
            <div class="notice-body" v-html="primaryContent"/>
          </div>
          <p v-else class="board-hint">{{ t('noticeSystemHint') }}</p>
        </section>
        <section class="stream-row">
          <header class="board-row">
            <h3>{{ t('noticeTimeline') }} <small v-if="entries.length">{{ t('noticeCount',{count:entries.length}) }}</small></h3>
            <div class="row-ops">
              <el-button v-if="entries.length" text @click="showPreview(board,'items')">{{ t('preview') }}</el-button>
              <el-button class="settings-action" :disabled="busy || entries.length>=100" @click="edit('items')">
                <Icon icon="mingcute:add-line" width="15"/>{{ t('noticeAdd') }}
              </el-button>
            </div>
          </header>
          <div v-if="entries.length" class="stream-list" tabindex="0" role="region" :aria-label="t('noticeTimeline')">
            <div v-for="(item,index) in entries" :key="item.id" class="stream-row-item">
              <div class="entry-info">
                <div class="entry-meta">
                  <NoticeStatus :type="item.type"/>
                  <time>{{ noticeTime(item.updatedAt,locale) }}</time>
                </div>
                <button type="button" class="stream-summary" :title="summaries[index]" :disabled="busy" @click="edit('items',item)">{{ summaries[index] || t('noticeEdit') }}</button>
              </div>
              <div class="row-ops">
                <button class="xi-icon-button" type="button" :title="t('noticeEdit')" :aria-label="t('noticeEdit')" :disabled="busy" @click="edit('items',item)">
                  <Icon icon="mingcute:edit-2-line" width="16"/>
                </button>
                <button class="xi-icon-button" type="button" :title="t('delete')" :aria-label="t('delete')" :disabled="busy" @click="remove(item)">
                  <Icon icon="mingcute:delete-2-line" width="16"/>
                </button>
              </div>
            </div>
          </div>
          <p v-else class="board-hint">{{ t('noticeTimelineHint') }}</p>
        </section>
      </div>
    </div>
    <el-dialog v-model="editing" append-to-body align-center destroy-on-close :close-on-click-modal="false"
               :title="t(isMain?'announcement':draft.id?'noticeEdit':'noticeAdd')"
               class="sys-setting-dialog board-editor"
               :show-close="!busy" :close-on-press-escape="!busy">
      <div class="board-form">
        <div class="board-fields">
          <el-input v-if="isMain" v-model="draft.title" maxlength="160" :placeholder="t('titleDesc')" :aria-label="t('titleDesc')"/>
          <label v-else>{{ t('noticeState') }}
            <el-select v-model="draft.type" :aria-label="t('noticeState')">
              <el-option v-for="[type,key] in noticeTypes" :key="type" :label="t(key)" :value="type">
                <NoticeStatus :type="type"/>
              </el-option>
            </el-select>
          </label>
          <label v-if="isMain">{{ t('width') }}
            <el-input-number v-model="width" controls-position="right" :aria-label="t('width')" :precision="0" :min="300" :max="1200" :step="20"/>
            px
          </label>
        </div>
        <NoticeEditor v-model="draft.content" :maxlength="isMain ? 65536 : 16384" />
      </div>
      <template #footer>
        <div class="board-footer">
          <el-switch v-if="isMain" v-model="draft.enabled" :active-text="t('noticePublishSwitch')" />
          <div class="row-ops">
            <el-button :disabled="!hasText" @click="showPreview(nextBoard(),tab)">{{ t('preview') }}</el-button>
            <el-button type="primary" :loading="busy" :disabled="invalid" @click="save">{{ t(isMain || draft.id?'save':'noticePublish') }}</el-button>
          </div>
        </div>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import {computed,ref} from 'vue'
import {Icon} from '@iconify/vue'
import {useI18n} from 'vue-i18n'
import {useSysSetting} from '../use-sys-setting.js'
import {useUiStore} from '@/store/ui.js'
import {noticeSummary,noticeTime,noticeTypes,renderNotice} from '@/utils/notice.js'
import NoticeStatus from '@/components/NoticeStatus.vue'
import NoticeEditor from './notice-editor.vue'

const {t,locale}=useI18n()
const ui=useUiStore()
const {setting,isSaving,editSetting}=useSysSetting()
const modes=[
  {value:'updates',title:'noticeOnUpdate',hint:'noticeModeUpdates'},
  {value:'always',title:'noticeAlways',hint:'noticeModeAlways'},
  {value:'never',title:'noticeNever',hint:'noticeModeNever'}
]
const blank=()=>({content:'',type:'default'})
const board=computed(()=>setting.value.noticeBoard?.notice ? setting.value.noticeBoard : {
  mode:'updates',revision:0,width:setting.value.noticeWidth || 500,items:[],
  notice:{enabled:setting.value.notice===0,title:setting.value.noticeTitle || '',content:setting.value.noticeContent || ''}
})
const entries=computed(()=>[...board.value.items].sort((a,b)=>b.updatedAt-a.updatedAt))
const summaries=computed(()=>entries.value.map(item=>noticeSummary(item.content)))
const primaryContent=computed(()=>renderNotice(board.value.notice.content))
const busy=computed(()=>isSaving('noticeBoard'))
const editing=ref(false), tab=ref('notice'), draft=ref(blank()), width=ref(500)
const isMain=computed(()=>tab.value==='notice')
const hasText=computed(()=>!!(draft.value.content.trim() || (isMain.value && draft.value.title?.trim())))
const invalid=computed(()=>isMain.value ? !width.value || (draft.value.enabled && !hasText.value) : !hasText.value)
let revision
async function setMode(mode) {
  if (mode!==board.value.mode) await editSetting({noticeBoard:{...board.value,mode}})
}
function edit(key,item) {
  tab.value=key
  revision=board.value.revision
  width.value=board.value.width
  draft.value=isMain.value ? {...board.value.notice} : {...(item || blank())}
  if (isMain.value && !hasText.value) draft.value.enabled=true
  editing.value=true
}
function nextBoard() {
  const data={...board.value}
  const now=Date.now()
  const entry={...draft.value,updatedAt:now}
  if (isMain.value) {
    data.notice=entry
    data.width=width.value
  } else {
    entry.createdAt ||= now
    data.items=[entry,...data.items.filter(item=>item.id!==entry.id)]
  }
  return data
}
function showPreview(value,key) {
  const data={...value,notice:{...value.notice}}
  if (key==='notice') data.notice.enabled=true
  ui.previewNotice({board:data,tab:key})
}
async function save() {
  if (invalid.value || busy.value) return
  if (revision!==board.value.revision) return ElMessage.warning(t('noticeEditConflict'))
  if (await editSetting({noticeBoard:nextBoard()})) editing.value=false
}
async function remove(item) {
  try { await ElMessageBox.confirm(t('noticeRemoveEntry'),{type:'warning'}) } catch { return }
  await editSetting({noticeBoard:{...board.value,items:board.value.items.filter(row=>row.id!==item.id)}})
}
</script>

<style scoped>
.board-settings { container-type:inline-size; }
.board-heading,.mode-row,.mode-label,.board-row,.row-ops,.entry-meta,.board-fields,.board-footer,.board-fields label {
  display:flex; align-items:center; gap:8px;
}
.board-header,.board-row,.stream-row-item { justify-content:space-between; }
.board-header,.board-row,.entry-meta { flex-wrap:wrap; }
.board-settings .board-header { padding-block:14px; }
.mode-row { margin-inline-start:auto; font-size:13px; font-weight:400; }
.mode-label { color:var(--el-text-color-regular); cursor:help; gap:4px; }
.mode-label svg { color:var(--el-text-color-secondary); }
.mode-select { width:124px; }
.board-columns { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.1fr); border-top:1px solid var(--el-border-color-lighter); padding-top:16px; }
.primary-row { padding-inline-end:22px; }
.stream-row { padding-inline-start:22px; border-inline-start:1px solid var(--el-border-color-lighter); }
.board-row { margin-bottom:14px; }
.board-row h3 { margin:0; display:flex; align-items:baseline; flex-wrap:wrap; gap:6px; font-size:14px; font-weight:600; color:var(--el-text-color-primary); }
.board-row small,time,.board-hint { font-size:12px; color:var(--el-text-color-secondary); line-height:1.5; font-weight:400; }
.row-ops { gap:2px; margin-inline-start:auto; }
.row-ops .el-button { margin:0; }
.row-ops .el-button.is-text { color:var(--el-text-color-regular); padding-inline:9px; }
.board-row .settings-action { padding-inline:10px; }
.board-hint { margin:0 0 4px; font-size:13px; }
.stream-list,.primary-copy { max-height:min(48dvh,380px); overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; }
.primary-copy { overflow-wrap:anywhere; }
.primary-copy > h4 { font-size:16px; font-weight:600; line-height:1.4; color:var(--el-text-color-primary); margin:0 0 6px; }
.primary-copy .entry-meta { margin-bottom:6px; }
.stream-row-item { display:flex; align-items:center; position:relative; padding:0 2px 16px 18px; gap:8px; }
.stream-row-item:last-child { padding-bottom:0; }
.stream-row-item:not(:last-child)::before { content:''; position:absolute; left:4px; top:16px; bottom:-4px; border-left:1px solid var(--el-border-color-lighter); }
.stream-row-item :deep(.notice-status::before) { position:absolute; left:1px; top:7px; width:7px; height:7px; }
.entry-info { min-width:0; }
.entry-meta { gap:2px 10px; }
.stream-summary { display:block; max-width:100%; border:0; color:var(--el-text-color-primary); background:none; font:inherit; font-size:14px; text-align:start; cursor:pointer; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; padding:0; margin-top:3px; line-height:1.5; }
.stream-summary:hover { color:var(--el-color-primary); }
.stream-row-item .row-ops { flex:none; }
.stream-list:focus-visible { outline:1px solid var(--el-color-primary-light-5); }
@container (max-width:740px) {
  .board-columns { grid-template-columns:minmax(0,1fr); padding-top:12px; gap:16px; }
  .primary-row { padding:0; }
  .stream-row { padding:12px 0 0; border:0; border-top:1px solid var(--el-border-color-lighter); }
  .board-row { margin-bottom:10px; }
  .primary-copy,.stream-list { max-height:min(42dvh,300px); }
}
@container (max-width:410px) {
  .board-settings .board-header { padding:12px 16px; gap:6px; }
  .mode-row { gap:5px; }
  .mode-select { width:110px; }
  .mode-label svg { display:none; }
  .board-row { gap:4px; }
  .board-row h3 { gap:4px; }
  .board-row .settings-action { padding-inline:7px; }
  .row-ops .el-button.is-text { padding-inline:5px; }
  .stream-row-item { padding-inline-start:14px; gap:2px; }
}
@container (max-width:340px) {
  .board-heading { gap:5px; font-size:14px; }
  .mode-select { width:104px; }
  .mode-label { font-size:12px; }
}
:global(.board-editor.el-dialog) { width:min(860px,calc(100vw - 24px)); max-height:calc(100dvh - 28px); display:flex; flex-direction:column; }
:global(.board-editor .el-dialog__body) { min-height:0; overflow:auto; scrollbar-width:thin; }
.board-form { display:grid; gap:12px; grid-template-columns:minmax(0,1fr); }
.board-fields,.board-footer { flex-wrap:wrap; gap:10px 22px; }
.board-fields > .el-input { flex:1 1 240px; min-width:0; }
.board-fields label { color:var(--el-text-color-secondary); font-size:13px; }
.board-fields .el-select,.board-fields .el-input-number { width:120px; }
.board-footer .row-ops { margin-inline-start:auto; gap:8px; }
</style>

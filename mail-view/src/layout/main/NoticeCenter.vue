<template>
  <el-dialog v-model="visible" class="notice-center" align-center append-to-body destroy-on-close
             :width="'min('+width+'px, calc(100vw - 28px))'" :title="$t('noticeTitle')" :show-close="false">
    <template #header>
      <div class="notice-head">
        <div class="notice-tabs">
          <button v-for="key in tabs" :key="key" type="button" :aria-pressed="active===key"
                  :class="{picked:active===key}" @click="choose(key)">
            {{ $t(key==='notice'?'announcement':'noticeTimeline') }}
            <i v-if="!preview && unread[key]" />
          </button>
          <strong v-if="!tabs.length">{{ $t('noticeTitle') }}</strong>
        </div>
        <button type="button" class="xi-icon-button" :aria-label="$t('close')" @click="visible=false">
          <Icon icon="mingcute:close-line" width="17"/>
        </button>
      </div>
    </template>
    <div :key="active" class="notice-scroll" tabindex="0" role="region" :aria-label="$t(active==='items'?'noticeTimeline':'announcement')">
      <article v-if="active==='notice' && primary" class="system-notice">
        <div v-if="primary.updatedAt" class="stamp">
          <time>{{ noticeTime(primary.updatedAt,locale) }}</time>
        </div>
        <h3 v-if="primary.title">{{ primary.title }}</h3>
        <div class="notice-body" v-html="primaryHtml" />
      </article>
      <ol v-else-if="active==='items' && board.items.length" class="notice-stream">
        <li v-for="entry in timeline" :key="entry.id || 'preview'">
          <div class="stamp">
            <NoticeStatus :type="entry.type" />
            <time>{{ entry.updatedAt > entry.createdAt ? $t('noticeUpdated',{date:noticeTime(entry.updatedAt,locale)}) : noticeTime(entry.createdAt,locale) }}</time>
          </div>
          <div class="notice-body" v-html="entry.html" />
        </li>
      </ol>
      <div v-else class="empty">{{ $t('noticeEmpty') }}</div>
    </div>
    <template #footer>
      <el-button type="primary" @click="visible=false">{{ $t(preview?'close':'noticeGotIt') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import {computed,ref,watch,onMounted,onBeforeUnmount} from 'vue'
import {useI18n} from 'vue-i18n'
import {Icon} from '@iconify/vue'
import {useUiStore} from '@/store/ui.js'
import {useSettingStore} from '@/store/setting.js'
import {useServerStore} from '@/store/server.js'
import {useUserStore} from '@/store/user.js'
import {noticeUpdates} from '@/request/setting.js'
import {renderNotice,noticeTime} from '@/utils/notice.js'
import NoticeStatus from '@/components/NoticeStatus.vue'

const {locale}=useI18n()
const ui=useUiStore(), settings=useSettingStore(), server=useServerStore(), user=useUserStore()
const visible=ref(false), active=ref('notice'), preview=ref(null), latest=ref(null)
const storageKey=computed(()=>`xi-mail:notice:${server.activeServerId || 'local'}:${user.user.displayId || user.user.userId}`)
const seen=ref({})
function loadSeen() {
  try { seen.value=JSON.parse(localStorage.getItem(storageKey.value) || '{}') || {} }
  catch { seen.value={} }
}
watch(storageKey,()=>{ latest.value=null; loadSeen() },{immediate:true})
const live=computed(()=>{
  const config=settings.settings.noticeBoard
  return latest.value?.revision > (config?.revision || 0) ? latest.value : config || {mode:'never',items:[]}
})
const board=computed(()=>preview.value || live.value)
const primary=computed(()=>board.value.notice?.enabled ? board.value.notice : null)
const primaryHtml=computed(()=>renderNotice(primary.value?.content))
const timeline=computed(()=>board.value.items.map(item=>({...item,html:renderNotice(item.content)})))
const width=computed(()=>primary.value ? board.value.width || 480 : 540)
const tabs=computed(()=>[...(primary.value?['notice']:[]),...(board.value.items.length?['items']:[])])
const stamps=computed(()=>({
  notice:live.value.notice?.enabled ? live.value.notice.updatedAt || 1 : 0,
  items:Math.max(0,...live.value.items.map(entry=>entry.updatedAt))
}))
const unread=computed(()=>({
  notice:stamps.value.notice > (seen.value.notice || 0),
  items:stamps.value.items > (seen.value.items || 0)
}))
watch(unread,value=>{ui.noticeUnread=value.notice || value.items},{immediate:true})
function choose(key) {
  active.value=key
  if (preview.value || !unread.value[key]) return
  loadSeen()
  seen.value={...seen.value,[key]:Math.max(stamps.value[key],seen.value[key]||0)}
  try { localStorage.setItem(storageKey.value,JSON.stringify(seen.value)) } catch {}
}
function open(login=false) {
  preview.value=null
  const first=tabs.value.filter(key=>unread.value[key]).sort((a,b)=>stamps.value[b]-stamps.value[a])[0]
  if (login && (!tabs.value.length || live.value.mode==='never' || (!first && live.value.mode!=='always'))) return
  choose(first || tabs.value[0] || 'notice')
  visible.value=true
}
watch(()=>ui.changeNotice,()=>{
  open()
  refresh(true)
})
watch(()=>ui.changePreview,()=>{
  preview.value=ui.previewData.board
  choose(ui.previewData.tab)
  visible.value=true
})
watch(visible,value=>{ if(!value) ui.previewData={} })
let timer, checking=false, lastCheck=Date.now(), disposed=false
async function refresh(manual=false) {
  const clicked=manual===true
  if (checking || document.hidden || (!clicked && visible.value) || Date.now()-lastCheck<(clicked?10000:60000)) return
  const key=storageKey.value
  lastCheck=Date.now()
  checking=true
  try {
    const result=await noticeUpdates(live.value.revision || 0)
    if (!disposed && key===storageKey.value && result?.revision > (live.value.revision || 0)) {
      latest.value=result
      if (visible.value && !preview.value) choose(tabs.value.includes(active.value) ? active.value : tabs.value[0] || 'notice')
    }
  } catch { /* A failed background refresh leaves the last announcement intact. */ }
  finally { checking=false }
}
function sync(event) { if (event.key===storageKey.value) loadSeen() }
onMounted(()=>{
  let login=ui.noticeLogin
  ui.noticeLogin=false
  try {
    login ||= sessionStorage.getItem('xi-mail:notice-login')==='1'
    sessionStorage.removeItem('xi-mail:notice-login')
  } catch {}
  if (login) open(true)
  timer=window.setInterval(refresh, 5*60000)
  document.addEventListener('visibilitychange',refresh)
  window.addEventListener('focus',refresh)
  window.addEventListener('storage',sync)
})
onBeforeUnmount(()=>{
  disposed=true
  window.clearInterval(timer)
  document.removeEventListener('visibilitychange',refresh)
  window.removeEventListener('focus',refresh)
  window.removeEventListener('storage',sync)
})
</script>

<style scoped>
:global(.notice-center.el-dialog) { --el-dialog-padding-primary:0; padding:0; border-radius:14px; overflow:hidden; display:flex; flex-direction:column; max-height:calc(100dvh - 28px); }
:global(.notice-center .el-dialog__header) { padding:0; margin:0; flex:none; }
:global(.notice-center .el-dialog__body) { min-height:0; display:flex; flex-direction:column; overflow:hidden; }
:global(.notice-center .el-dialog__footer) { padding:12px 20px 16px; flex:none; }
.notice-head,.notice-tabs,.stamp { display:flex; align-items:center; }
.notice-head { justify-content:space-between; border-bottom:1px solid var(--el-border-color-lighter); padding:0 12px 0 20px; min-height:52px; }
.notice-tabs { gap:20px; min-width:0; }
.notice-tabs button { position:relative; border:0; padding:15px 0; background:none; font:inherit; font-size:14px; color:var(--el-text-color-secondary); cursor:pointer; }
.notice-tabs button.picked { color:var(--el-text-color-primary); font-weight:600; }
.notice-tabs button.picked:not(:only-child)::after { content:''; position:absolute; bottom:-1px; height:2px; background:var(--el-color-primary); left:0; right:0; }
.notice-tabs i { position:absolute; width:6px; height:6px; top:12px; right:-7px; background:#ef4444; border-radius:50%; }
.notice-scroll { min-height:0; max-height:min(64dvh,520px); overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; padding:18px 20px 8px; overflow-wrap:anywhere; }
.notice-scroll:focus-visible { outline:1px solid var(--el-color-primary-light-5); outline-offset:-1px; }
.stamp { flex-wrap:wrap; column-gap:10px; margin-bottom:3px; font-size:12px; line-height:20px; color:var(--el-text-color-secondary); }
.system-notice > h3 { font-size:18px; line-height:1.4; font-weight:600; margin:0 0 6px; color:var(--el-text-color-primary); }
.notice-stream { list-style:none; margin:0; padding:0; }
.notice-stream > li { position:relative; padding:0 0 14px 18px; }
.notice-stream > li:last-child { padding-bottom:0; }
.notice-stream > li:not(:last-child)::before { content:''; position:absolute; left:3px; top:15px; bottom:-4px; border-left:1px solid var(--el-border-color-lighter); }
.notice-stream :deep(.notice-status::before) { position:absolute; left:0; top:6px; width:7px; height:7px; }
.empty { text-align:center; padding:24px 0; color:var(--el-text-color-secondary); }
</style>

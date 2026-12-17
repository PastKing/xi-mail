<template>
  <div class="email-container">
    <div class="header-actions" :class="{ 'admin-mail-toolbar': props.type === 'all-email' }">
      <el-checkbox
          v-model="checkAll"
          :indeterminate="isIndeterminate"
          :disabled="!emailList.length || loading"
          @change="handleCheckAllChange"
      >
      </el-checkbox>
      <div class="header-left" :style="'padding-left:' + actionLeft">

        <slot name="first"></slot>
        <div class="header-tools page-action-strip">
        <slot name="tools"></slot>
        <el-tooltip :content="$t('refresh')" placement="top">
          <button type="button" class="xi-icon-button reload" :aria-label="$t('refresh')" @click="refresh"><Icon icon="mingcute:refresh-2-line" width="18" height="18" /></button>
        </el-tooltip>
        <el-tooltip v-if="getSelectedMailsIds().length > 0 && hasPerm('email:delete')" :content="$t('delete')" placement="top" :trigger-keys="[]">
          <button type="button" class="xi-icon-button selection-action" :aria-label="$t('delete')" @click="handleDelete"><Icon icon="mingcute:delete-2-line" width="18" height="18" /></button>
        </el-tooltip>
        <el-tooltip v-if="getSelectedMailsIds().length > 0 && showUnread && hasPerm('email:delete')" :content="$t('markAsRead')" placement="top" :trigger-keys="[]">
          <button type="button" class="xi-icon-button selection-action" :aria-label="$t('markAsRead')" :disabled="reading" @click="handleRead"><Icon icon="mingcute:mail-open-line" width="18" height="18" /></button>
        </el-tooltip>
        <el-tooltip v-if="selectedSenderDomains.length && hasPerm('setting:set')" :content="$t('blockSelectedSenderDomainsAction',{count:selectedSenderDomains.length})" placement="top" :trigger-keys="[]">
          <button type="button" class="xi-icon-button selection-action" :aria-label="$t('blockSelectedSenderDomainsAction',{count:selectedSenderDomains.length})" @click="emit('block-selected-sender-domains', selectedSenderDomains)"><Icon icon="mingcute:shield-line" width="18" height="18" /></button>
        </el-tooltip>
        <el-tooltip v-if="props.type === 'all-email' && selectedSenderAddresses.length" :content="$t('copySelectedSenders',{count:selectedSenderAddresses.length})" placement="top" :trigger-keys="[]">
          <button type="button" class="xi-icon-button selection-action" :aria-label="$t('copySelectedSenders',{count:selectedSenderAddresses.length})" @click="copyAddressList(selectedSenderAddresses)"><Icon icon="mingcute:copy-2-line" width="18" height="18" /></button>
        </el-tooltip>
        <el-tooltip v-if="props.type === 'all-email' && selectedRecipientAddresses.length" :content="$t('copySelectedRecipients',{count:selectedRecipientAddresses.length})" placement="top" :trigger-keys="[]">
          <button type="button" class="xi-icon-button selection-action" :aria-label="$t('copySelectedRecipients',{count:selectedRecipientAddresses.length})" @click="copyAddressList(selectedRecipientAddresses)"><Icon icon="mingcute:inbox-line" width="18" height="18" /></button>
        </el-tooltip>
        <el-dropdown v-if="props.type === 'all-email'" class="mail-overflow" trigger="click" placement="bottom-end">
          <button type="button" class="xi-icon-button" :aria-label="$t('moreNavigation')"><Icon icon="mingcute:more-1-line" width="18" height="18" /></button>
          <template #dropdown><el-dropdown-menu>
            <slot name="more-actions"></slot>
            <el-dropdown-item v-if="getSelectedMailsIds().length > 0 && hasPerm('email:delete')" @click="handleDelete"><Icon icon="mingcute:delete-2-line" width="18" height="18" />{{ $t('delete') }}</el-dropdown-item>
            <el-dropdown-item v-if="getSelectedMailsIds().length > 0 && showUnread && hasPerm('email:delete')" :disabled="reading" @click="handleRead"><Icon icon="mingcute:mail-open-line" width="18" height="18" />{{ $t('markAsRead') }}</el-dropdown-item>
            <el-dropdown-item v-if="selectedSenderDomains.length && hasPerm('setting:set')" @click="emit('block-selected-sender-domains', selectedSenderDomains)"><Icon icon="mingcute:shield-line" width="18" height="18" />{{ $t('blockSelectedSenderDomainsAction',{count:selectedSenderDomains.length}) }}</el-dropdown-item>
            <el-dropdown-item v-if="selectedSenderAddresses.length" @click="copyAddressList(selectedSenderAddresses)"><Icon icon="mingcute:copy-2-line" width="18" height="18" />{{ $t('copySelectedSenders',{count:selectedSenderAddresses.length}) }}</el-dropdown-item>
            <el-dropdown-item v-if="selectedRecipientAddresses.length" @click="copyAddressList(selectedRecipientAddresses)"><Icon icon="mingcute:inbox-line" width="18" height="18" />{{ $t('copySelectedRecipients',{count:selectedRecipientAddresses.length}) }}</el-dropdown-item>
          </el-dropdown-menu></template>
        </el-dropdown>
        </div>
      </div>

      <div class="header-right">
        <span v-if="props.type === 'all-email' || total" class="email-count" role="status">
          {{ $t('emailCount', {total: total ?? '—'}) }}
        </span>
        <el-tooltip v-if="canToggleAccount" :content="accountShow ? $t('hideAccountList') : $t('showAccountList')"
                    placement="bottom-end" :popper-options="rightEdgePopper" :enterable="false">
          <Icon class="icon" width="18" height="18"
                :icon="accountShow ? 'mingcute:layout-leftbar-close-line' : 'mingcute:layout-leftbar-open-line'"
                @click="changeAccountShow"/>
        </el-tooltip>
      </div>
    </div>

    <div ref="scroll" class="scroll">
      <UseVirtualList ref="scrollbarRef"
                        @scroll="onScroll"
                        :list="list"
                        :options="{ itemHeight: itemHeight, overscan: 15 }"
                        class="virtual"
                        style="height: 100%"
                        v-if="!loading && emailList.length > 0"
                        :key="keyCount"
        >
      <template #default="{ data: item, index }" >
            <div :class="['email-row', props.type, {'is-drag-selecting': dragSelection.active}]"
                 :data-checked="item.checked"
                 :data-email-id="item.emailId"
                 @click="handleRowClick($event,item)"
                 @pointerdown="beginDragSelection($event,item)"
                 v-if="!item.expand"
                 :key="item.emailId"
                 @contextmenu="handleContextmenu($event, item)"
                 :style="item.rightChecked ? 'background: #FDF6EC' : ''"
            >
              <el-checkbox :class=" props.type === 'all-email' ? 'all-email-checkbox' : 'checkbox'"
                           v-model="item.checked" @click.stop></el-checkbox>
              <div @click.stop="starChange(item)" class="pc-star" v-if="showStar && !item.isDraft">
                <Icon v-if="item.isStar" icon="fluent-color:star-16" width="20" height="20"/>
                <Icon v-else icon="mingcute:star-line" width="18" height="18"/>
              </div>
              <div v-else :class="{'pc-star': props.type === 'outbox' && showStar}"></div>
              <div class="title" :class="accountShow ? 'title-column' : 'title-column'">

                <div class="email-sender" :style=" (showStatus ? 'gap: 10px;' : '') + ((item.unread === EmailUnreadEnum.UNREAD && showUnread)  ? 'font-weight: bold' : '')">
                  <div class="email-status" v-if="showStatus">
                    <el-tooltip effect="dark" :content="item.statusIcon.content">
                      <Icon :icon="item.statusIcon.icon" :style="`color: ${item.statusIcon.color}`" width="20" height="20"/>
                    </el-tooltip>
                    <div class="del-status" v-if="item.isDel">
                      <el-tooltip effect="dark" :content="item.isDelContent">
                        <Icon class="icon" icon="mingcute:delete-back-line" width="20" height="20"/>
                      </el-tooltip>
                    </div>
                  </div>
                  <div v-else></div>
                  <span class="name">
                    <span>
                      <div class="unread" v-if="isMobile && (item.unread === EmailUnreadEnum.UNREAD && showUnread) "/>
                      <span class="sender-display-name" :title="[senderLabel(item), item.sendEmail].filter(Boolean).join(' · ')"><slot name="name" :email="item"> {{ senderLabel(item) }}</slot></span>
                    </span>
                    <span>
                      <Icon v-if="item.isStar" icon="fluent-color:star-16" width="18" height="18"/>
                    </span>
                  </span>
                  <span class="phone-time">{{ item.formatCreateTime }}</span>
                </div>
                <div class="email-right-col">
                  <div class="email-text">
                    <span class="email-subject" :style="(item.unread === EmailUnreadEnum.UNREAD && showUnread)  ? 'font-weight: bold' : ''">
                      <div class="unread" v-if="!isMobile && (item.unread === EmailUnreadEnum.UNREAD && showUnread) "/>
                      <slot name="subject" :email="item" >
                        {{ item.subject || '\u200B' }}
                      </slot>
                    </span>
                    <span class="email-content">
                      <span class="code-chip" v-if="item.code" @click.stop="copyEmailCode(item.code)">
                        <Icon icon="mingcute:copy-2-line" width="12" height="12"/>{{ item.code }}
                      </span>
                      {{ item.formatText || '\u200B' }}
                    </span>
                  </div>
                  <div class="user-info" v-if="showUserInfo">
                    <div class="user">
                      <span class="address-kind">
                        <Icon icon="mingcute:send-line" width="16" height="16"/>
                      </span>
                      <span class="address-text" :title="item.sendEmail">{{ item.sendEmail }}</span>
                      <el-tooltip v-if="props.type === 'all-email'" :content="$t('copySenderAddress')" placement="top" :trigger-keys="[]">
                        <button type="button" class="copy-address xi-icon-button" :aria-label="$t('copySenderAddress') + ' ' + item.sendEmail" @pointerdown.stop @click.stop="copyAddressList([item.sendEmail])">
                          <Icon icon="mingcute:copy-2-line" width="14" height="14" />
                        </button>
                      </el-tooltip>
                    </div>
                    <div class="account">
                      <span class="address-kind">
                        <Icon icon="mingcute:inbox-line" width="16" height="16"/>
                      </span>
                      <span class="address-text" :title="item.toEmail">{{ item.toEmail }}</span>
                      <el-tooltip v-if="props.type === 'all-email'" :content="$t('copyRecipientAddress')" placement="top" :trigger-keys="[]">
                        <button type="button" class="copy-address xi-icon-button" :aria-label="$t('copyRecipientAddress') + ' ' + item.toEmail" @pointerdown.stop @click.stop="copyAddressList([item.toEmail])">
                          <Icon icon="mingcute:copy-2-line" width="14" height="14" />
                        </button>
                      </el-tooltip>
                    </div>
                  </div>
                </div>
              </div>
              <div class="email-right" :style="showUserInfo ? 'align-self: start;':''">
                <span class="email-time" :style="(item.unread === EmailUnreadEnum.UNREAD && showUnread) ? 'font-weight: bold' : ''">{{ item.formatCreateTime }}</span>
              </div>
            </div>
            <skeletonBlock v-else-if="item.expand === 'loading'"
                           :rows="1"
                           :showStar="showStar"
                           :accountShow="accountShow"
                           :showStatus="showStatus"
                           :showUserInfo="showUserInfo"
                           :type="type"/>
            <div class="noLoading" v-else-if="item.expand === 'noMoreData'">
              <div>{{ $t('noMoreData') }}</div>
            </div>
          </template>
        </UseVirtualList>
      <skeletonBlock v-if="firstLoad && showFirstLoading"
                       :rows="20"
                       :showStar="showStar"
                       :accountShow="accountShow"
                       :showStatus="showStatus"
                       :showUserInfo="showUserInfo"
                       :type="type"/>
      <skeletonBlock v-if="loading"
                       :rows="skeletonRows"
                       :showStar="showStar"
                       :accountShow="accountShow"
                       :showStatus="showStatus"
                       :showUserInfo="showUserInfo"
                       :type="type"/>
      <div class="empty" v-if="noLoading && emailList.length === 0 && !loading">
        <el-empty :image-size="isMobile ? 120 : null" :description="$t('noMessagesFound')"/>
      </div>
    </div>
    <el-dropdown
        ref="dropdownRef"
        @visible-change="visibleChange"
        :virtual-ref="triggerRef"
        :show-arrow="false"
        :popper-options="{
      modifiers: [{ name: 'offset', options: { offset: [0, 0] } }],
    }"
        virtual-triggering
        trigger="contextmenu"
        placement="bottom-start"
    >
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item v-if="rightClickEmail.isDraft" @click="emit('jump', rightClickEmail)">
            <div class="right-dropdown-item">
              <Icon icon="mingcute:edit-2-line" width="18" height="18" />
              <span>{{ t('editDraft') }}</span>
            </div>
          </el-dropdown-item>
          <el-dropdown-item v-if="['email'].includes(props.type)" :disabled="reading" @click="emailRead(rightClickEmail.emailId)" >
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mingcute:mail-open-line" width="18" height="18" />
                <span>{{t('markAsRead')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="['email','star'].includes(props.type)" @click="openReply(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mingcute:back-2-line" width="18" height="18"  />
                <span>{{t('reply')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="!rightClickEmail.isDraft && ['email','send','outbox', 'star'].includes(props.type)" @click="openForward(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mingcute:share-forward-line" width="18" height="18"  />
                <span>{{t('forward')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="!rightClickEmail.isDraft && ['email','send','outbox', 'star'].includes(props.type)" @click="starChange(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mingcute:star-line" width="18" height="18"/>
                <span>{{t('star')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email'" @click="handleSearch('user', rightClickEmail.userEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mingcute:search-line" width="18" height="18" />
                <span>{{t('searchUser')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email' " @click="handleSearch('account', rightClickEmail.toEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mingcute:search-line" width="18" height="18" />
                <span>{{t('searchEmail')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email' " @click="handleSearch('name', rightClickEmail.name)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mingcute:search-line" width="18" height="18" />
                <span>{{t('allMailSearchSender')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email' && rightClickEmail.type === 0 && hasPerm('setting:set') && rightClickEmail.sendEmail?.includes('@')" @click="emit('block-sender-domain',rightClickEmail.sendEmail)">
            <div class="right-dropdown-item"><Icon icon="mingcute:shield-line" width="18" height="18"/><span>{{ t('allMailBlockDomain') }}</span></div>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email' && rightClickEmail.sendEmail" @click="handleSearch('sendEmail',rightClickEmail.sendEmail)"><div class="right-dropdown-item"><Icon icon="mingcute:search-line" width="18" height="18"/><span>{{t('allMailSearchSenderAddress')}}</span></div></el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email' && rightClickEmail.sendEmail" @click="copySenderAddress"><div class="right-dropdown-item"><Icon icon="mingcute:copy-line" width="18" height="18"/><span>{{t('allMailCopySender')}}</span></div></el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email' && rightClickEmail.toEmail" @click="copyRecipientAddress"><div class="right-dropdown-item"><Icon icon="mingcute:copy-line" width="18" height="18"/><span>{{t('allMailCopyRecipient')}}</span></div></el-dropdown-item>
          <el-dropdown-item v-if="hasPerm(props.type === 'all-email' ? 'all-email:delete' : 'email:delete')" @click="rightDelete(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mingcute:delete-2-line" width="18" height="18" />
                <span>{{t(props.type === 'all-email' ? 'allMailDelete' : 'delete')}}</span>
              </div>
            </template>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>

<script setup>
import {Icon} from "@iconify/vue";
import {rightEdgePopper} from '@/config/toolbar-popper.js'
import skeletonBlock from "@/components/email-scroll/skeleton/index.vue"
import {computed, onActivated, reactive, ref, watch, nextTick, onMounted, onUnmounted } from "vue";
import {useEmailStore} from "@/store/email.js";
import {useUiStore} from "@/store/ui.js";
import {useSettingStore} from "@/store/setting.js";
import {hasPerm} from "@/perm/perm.js";
import {sleep} from "@/utils/time-utils.js"
import {fromNow} from "@/utils/day.js";
import {useI18n} from "vue-i18n";
import {ElMessage} from "element-plus";
import {EmailUnreadEnum} from "@/enums/email-enum.js";
import { UseVirtualList } from '@vueuse/components'
import { useScroll } from '@vueuse/core'
import { emailPreviewText } from '@/utils/email-html'
import { senderLabel } from '@/utils/sender-name.js'

const props = defineProps({
  getEmailList: Function,
  emailDelete: Function,
  emailRead: Function,
  starAdd: Function,
  starCancel: Function,
  cancelSuccess: Function,
  starSuccess: Function,
  actionLeft: {
    type: String,
    default: '0'
  },
  timeSort: {
    type: Number,
    default: 0,
  },
  showStatus: {
    type: Boolean,
    default: false
  },
  showAccountIcon: {
    type: Boolean,
    default: true,
  },
  showUserInfo: {
    type: Boolean,
    default: false
  },
  showStar: {
    type: Boolean,
    default: true
  },
  allowStar: {
    type: Boolean,
    default: true
  },
  type: {
    type: String,
    default: 'email'
  },
  showFirstLoading: {
    type: Boolean,
    default: true
  },
  showUnread: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['jump', 'refresh-before', 'delete-draft', 'right-search','block-sender-domain','block-selected-sender-domains'])
const {t} = useI18n()
const settingStore = useSettingStore()
const uiStore = useUiStore();
const emailStore = useEmailStore();
const loading = ref(false);
const followLoading = ref(false);
const noLoading = ref(false);
const emailList = reactive([])
const expandList = reactive([])
const total = ref(props.type === 'all-email' ? null : 0);
const checkAll = ref(false);
const isIndeterminate = ref(false);
const scroll = ref(null)
const firstLoad = ref(true)
let scrollTop = 0
const latestEmail = ref(null)
const scrollbarRef = ref(null)
let reqLock = false
let queuedRefresh = false
let disposed = false
let isMobile = ref(innerWidth < 1367)
let skeletonRows = 0
const timePaddingRight = ref('');
const keyCount = ref(0);
const dropdownRef = ref(null);
const dropdownCloseLock = ref(false);
const dropdownShow = ref(false);
const rightClickEmail = ref({});
const checkedEmailCount = ref(0);
const selectedSenderDomains = computed(() => {
  if (props.type !== 'all-email') return [];
  return [...new Set(emailList
    .filter(item => item.checked && Number(item.type) === 0 && typeof item.sendEmail === 'string' && /^[^@\s]+@[^@\s]+$/.test(item.sendEmail))
    .map(item => item.sendEmail.trim().slice(item.sendEmail.lastIndexOf('@') + 1).toLowerCase())
    .filter(Boolean))];
});
const selectedSenderAddresses = computed(() => [...new Set(emailList.filter(item=>item.checked&&item.sendEmail).map(item=>String(item.sendEmail).trim()).filter(Boolean))]);
const selectedRecipientAddresses = computed(() => [...new Set(emailList.filter(item=>item.checked&&item.toEmail).map(item=>String(item.toEmail).trim()).filter(Boolean))]);
const dragSelection = reactive({active:false});
let dragCandidate = null;
let suppressRowClickUntil = 0;
let timer = null
const position = ref(
    DOMRect.fromRect({
      x: 0,
      y: 0,
    })
)

const triggerRef = ref({
  getBoundingClientRect() {
    return position.value;
  }
})

const queryParam = reactive({
  size: 50
});

defineExpose({
  refreshList,
  deleteEmail,
  addItem,
  handleList,
  emailList,
  firstLoad,
  latestEmail,
  noLoading,
  total
})

onActivated(() => {
  requestAnimationFrame(() => {
    const index = scrollTop / itemHeight.value
    scrollbarRef.value?.scrollTo(index);
  })
})

onMounted(() => {
  timer = setInterval(() => {
    emailList.forEach(email => {
      email.formatCreateTime = fromNow(email.createTime);
    })
  }, 1000 * 60);
})

onUnmounted(() => {
  disposed = true
  clearInterval(timer)
  stopDragSelection()
})

onMounted(() => {
  document.addEventListener('pointermove', handleDragPointerMove, {passive:false});
  document.addEventListener('pointerup', stopDragSelection);
  document.addEventListener('pointercancel', stopDragSelection);
  window.addEventListener('blur', stopDragSelection);
})

function beginDragSelection(event,item) {
  if (props.type !== 'all-email' || event.pointerType !== 'mouse' || event.button !== 0 || !item || item.expand) return;
  if (event.target.closest('button,a,input,textarea,select,.el-checkbox,.pc-star,.code-chip,[role="button"]')) return;
  dragCandidate = {id:item.emailId, checked:!!item.checked, x:event.clientX, y:event.clientY, pointerId:event.pointerId};
}

function handleDragPointerMove(event) {
  if (!dragCandidate || event.pointerId !== dragCandidate.pointerId) return;
  if (!dragSelection.active) {
    if (Math.hypot(event.clientX-dragCandidate.x,event.clientY-dragCandidate.y) < 5) return;
    dragSelection.active = true;
    setDragSelected(dragCandidate.id,!dragCandidate.checked);
  }
  event.preventDefault();
  const row = document.elementFromPoint(event.clientX,event.clientY)?.closest('.email-row.all-email[data-email-id]');
  if (row) setDragSelected(Number(row.dataset.emailId),!dragCandidate.checked);
}

function setDragSelected(emailId,checked) {
  const item = emailList.find(email => Number(email.emailId) === Number(emailId));
  if (item) item.checked = checked;
}

function stopDragSelection() {
  if (dragSelection.active) suppressRowClickUntil = Date.now()+300;
  dragSelection.active = false;
  dragCandidate = null;
}

function handleRowClick(event,item) {
  if (Date.now() < suppressRowClickUntil) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  jumpDetails(item);
}

getEmailList()

window.onresize = () => {
  isMobile.value = innerWidth < 1367
}

function onScroll(e) {
  scrollTop = e.target.scrollTop;
}

const { arrivedState } = useScroll(scrollbarRef, {
  offset: { bottom: 1200 }
})


const list = computed(() => {
  return [...emailList, ...expandList]
})

const itemHeight = computed(() => {
    if (props.type === 'all-email') {
      return isMobile.value ? 132 : 65;
    } else  {
      return isMobile.value ? 83 : 48;
    }
})

watch(emailList, () => {
  updateHasScrollbar();
})

watch(scrollbarRef, () => {
  updateHasScrollbar();
})

// 强制刷新 (itemHeight 更改后虚拟滚动列表不会自己更新)
watch(itemHeight, () => {
  keyCount.value ++
})

watch(followLoading, (isFollowLoading) => {
  if (isFollowLoading) {
    expandList.push({
      emailId: 0,
      expand: 'loading'
    })
  } else {
    const index = expandList.findIndex(item => item.expand === 'loading')
    expandList.splice(index, 1);
  }
});

watch(noLoading, (isNoLoading) => {
  if (isNoLoading) {
    expandList.push({
      emailId: 0,
      expand: 'noMoreData'
    })
  } else {
    const index = expandList.findIndex(item => item.expand === 'noMoreData')
    expandList.splice(index, 1);
  }
})


// 监听是否到达底部
watch(() => arrivedState.bottom, (isBottom) => {
  if (isBottom && !loading.value) {
    loadData();
  }
});

watch(
    () => emailList.map(item => item.checked),
    () => {
      checkedEmailCount.value = emailList.length
      if (emailList.length > 0) {
        updateCheckStatus();
      }
    },
    {deep: true}
);


watch(() => emailStore.deleteIds, () => {
  if (emailStore.deleteIds) {
    deleteEmail(emailStore.deleteIds)
  }
})

watch(() => emailStore.cancelStarEmailId, () => {
  emailList.forEach(email => {
    if (email.emailId === emailStore.cancelStarEmailId) {
      email.isStar = 0
    }
  })
})

watch(() => emailStore.addStarEmailId, () => {
  emailList.forEach(email => {
    if (email.emailId === emailStore.addStarEmailId) {
      email.isStar = 1
    }
  })
})

window.addEventListener('wheel', (event) => {
  if (dropdownShow.value) {
    dropdownRef.value.handleClose();
  }
})

function openReply(email) {
  uiStore.writerRef.openReply(email)
}

function openForward(email) {
  uiStore.writerRef.openForward(email)
}

function visibleChange(e) {
  dropdownShow.value = e;
  dropdownCloseLock.value = true;
  setTimeout(() => {
    dropdownCloseLock.value = false;
  },1500)

  if (!e && rightClickEmail.value.rightChecked) {
    rightClickEmail.value.rightChecked = false
  }
}

const handleContextmenu = (event, email) => {

  if (props.type === 'draft') {
    return
  }

  if (rightClickEmail.value.rightChecked) {
    rightClickEmail.value.rightChecked = false
  }

  const { clientX, clientY } = event
  position.value = DOMRect.fromRect({
    x: clientX,
    y: clientY,
  })
  event.preventDefault();
  dropdownRef.value?.handleOpen();

  rightClickEmail.value = email;
  rightClickEmail.value.rightChecked = true
}

function updateHasScrollbar() {
  nextTick(() => {
    const doc = document.querySelector('.virtual');
    if (doc) {
      if (doc.scrollHeight > doc.clientHeight) {
        timePaddingRight.value = '5px';
      } else {
        timePaddingRight.value = '15px'
      }
    }
  })
}

function getSkeletonRows() {
  if (emailList.length > 20) return skeletonRows = 20
  if (emailList.length === 0) return skeletonRows = 1
  skeletonRows = emailList.length
}

const canToggleAccount = computed(() => {
  return props.showAccountIcon && settingStore.settings.manyEmail === 0 && hasPerm('account:query')
})

const accountShow = computed(() => {
  return uiStore.accountShow && settingStore.settings.manyEmail === 0
})

function htmlToText(email) {
  if (email.content) {

    let text = emailPreviewText(email.content);
    text = text.replace(/\s+/g, ' ').trim();
    return cleanSpace(text)
  }

  if (email.text) {
    return cleanSpace(email.text)
  } else {
    return ''
  }

}

async function copyEmailCode(code) {
  try {
    await navigator.clipboard.writeText(code);
    ElMessage({ message: t('copySuccessMsg'), type: 'success', plain: true });
  } catch (err) {
    ElMessage({ message: t('copyFailMsg'), type: 'error', plain: true });
  }
}

function cleanSpace(text) {
  return text
      .replace(/[\u200B-\u200F\uFEFF\u034F\u200B-\u200F\u00A0\u3000\u00AD]/g, '')// 移除零宽空格
      .replace(/\s+/g, ' ')                   // 多空白合并成一个空格
      .trim();
}

function starChange(email) {

  if (!email.isStar) {

    if (!props.allowStar) return;

    email.isStar = 1;
    props.starAdd(email.emailId).then(() => {
      email.isStar = 1;
      props.starSuccess(email)
    }).catch(e => {
      console.error(e)
      email.isStar = 0
    })
  } else {

    email.isStar = 0;
    props.starCancel(email.emailId).then(() => {
      email.isStar = 0;
      props.cancelSuccess?.(email)
    }).catch(e => {
      console.error(e)
      email.isStar = 1;
    })
  }
}

function changeAccountShow() {
  uiStore.accountShow = !uiStore.accountShow;
}

const reading = ref(false)

function handleRead() {
  return markRead(emailList.filter(item => item.checked))
}

function emailRead(emailId) {
  return markRead(emailList.filter(item => item.emailId === emailId))
}

async function markRead(items) {
  if (reading.value || !items.length) return
  const ids = items.filter(item => item.unread === EmailUnreadEnum.UNREAD).map(item => item.emailId)
  reading.value = true
  try {
    if (ids.length) await props.emailRead(ids)
    for (const item of items) {
      item.unread = EmailUnreadEnum.READ
      item.checked = false
    }
  } catch {
    // The request interceptor reports the failure. Keep the selection for retry.
  } finally {
    reading.value = false
  }
}

async function rightDelete({ emailId, isDraft }) {
  if (isDraft || props.type === 'all-email') {
    try {
      await ElMessageBox.confirm(t(isDraft ? 'deleteDraftConfirm' : 'delOneEmailConfirm'), {
        confirmButtonText: t('confirm'),
        cancelButtonText: t('cancel'),
        type: 'warning'
      });
    } catch {
      return;
    }
  }
  try {
    await props.emailDelete([emailId]);
    ElMessage({ message: t('delSuccessMsg'), type: 'success', plain: true });
    if (!isDraft) emailStore.deleteIds = [emailId];
  } catch (error) {
    if (isDraft) ElMessage.error(t('deleteDraftFailed'));
    else throw error;
  }
}

function handleSearch(type, value) {
  emit('right-search', type, value);
}
async function copySenderAddress(){
  await copyAddressList([rightClickEmail.value.sendEmail]);
}
async function copyRecipientAddress(){
  await copyAddressList([rightClickEmail.value.toEmail]);
}
async function copyAddressList(addresses){
  const values=[...new Set((addresses||[]).map(value=>String(value||'').trim()).filter(Boolean))];
  if(!values.length)return;
  try{await navigator.clipboard.writeText(values.join('\n'));ElMessage({message:t('copySuccessMsg'),type:'success',plain:true});}
  catch{ElMessage({message:t('copyFailMsg'),type:'error',plain:true});}
}

function handleDelete() {
  ElMessageBox.confirm(t('delEmailsConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {

    if (props.type === 'draft') {
      const draftIds = getSelectedDraftsIds();
      emit('delete-draft', draftIds);
      return;
    }

    const emailIds = getSelectedMailsIds();
    props.emailDelete(emailIds).then(() => {
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true
      })
      emailStore.deleteIds = emailIds;
    })
  })
}

function deleteEmail(emailIds) {
  const previousLength = emailList.length;
  emailIds.forEach(emailId => {
    emailList.forEach((item, index) => {
      if (emailId === item.emailId) {
        emailList.splice(index, 1);
      }
    })
  })
  const removed = previousLength - emailList.length;
  if (props.type === 'all-email' && removed) {
    if (total.value !== null) total.value = Math.max(0, total.value - removed);
    if (!emailList.length || reqLock) {
      refreshList();
      return;
    }
  }
  if (emailList.length < queryParam.size && !noLoading.value) {
    getEmailList()
  }
}

function addItem(email) {

  const existIndex = emailList.findIndex(item => item.emailId === email.emailId)

  if (existIndex > -1) {
    return false;
  }

  email.formatText = htmlToText(email);
  email.formatCreateTime = fromNow(email.formatCreateTime);

  if (props.timeSort) {
    if (noLoading.value) {
      handleList([email]);
      emailList.push(email);
    }

    if (email.emailId > latestEmail.value?.emailId) {
      latestEmail.value = email
    }

    if (total.value !== null) total.value++
    return true;
  }


  const index = emailList.findIndex(item => item.emailId < email.emailId)

  if (index !== -1) {
    handleList([email]);
    emailList.splice(index, 0, email);
  } else {
    if (noLoading.value) {
      handleList([email]);
      emailList.push(email);
    }
  }

  if (email.emailId > latestEmail.value?.emailId) {
    latestEmail.value = email
  }

  if (total.value !== null) total.value++
  return true;
}

function handleCheckAllChange(val) {
  emailList.forEach(item => item.checked = val);
  isIndeterminate.value = false;
}

// 获取选中的邮件列表id
function getSelectedMailsIds() {
  return emailList.filter(item => item.checked).map(item => item.emailId);
}

function getSelectedDraftsIds() {
  return emailList.filter(item => item.checked).map(item => item.draftId);
}

function updateCheckStatus() {
  const checkedCount = emailList.filter(item => item.checked).length;
  checkedEmailCount.value = checkedCount;
  checkAll.value = checkedCount === emailList.length;
  isIndeterminate.value = checkedCount > 0 && checkedCount < emailList.length;
}

function jumpDetails(email) {

  if (dropdownShow.value) {
    dropdownRef.value.handleClose();
    return;
  }

  if (!dropdownCloseLock.value) {
    const sel = window.getSelection();
    if (sel.toString().trim()) {
      return
    }
  }
  emit('jump', email)
}


function getEmailList(refresh = false) {
  if (disposed) return;
  if (reqLock) { if (refresh) queuedRefresh = true; return; }

  let emailId = emailList.length > 0 ? emailList.at(-1).emailId : 0;

  reqLock = true

  if (!refresh) {

    if (loading.value || noLoading.value) {
      reqLock = false
      return
    }

  } else {
    getSkeletonRows()
    emailId = 0
    loading.value = true
    scrollTop = 0
  }

  if (emailList.length === 0) {
    loading.value = true
  } else {
    followLoading.value = !refresh;
  }
  props.getEmailList(emailId, queryParam.size).then(data => {
    if (queuedRefresh || disposed) return;
    firstLoad.value = false

    let list = data.list.map(item => ({
      ...item,
      checked: false
    }));


    if (refresh) {
      emailList.length = 0
    }

    if (data.latestEmail) latestEmail.value = data.latestEmail

    handleList(list);
    emailList.push(...list);
    if (refresh) scrollbarRef.value?.setScrollTop(0);

    noLoading.value = data.list.length < queryParam.size;
    followLoading.value = data.list.length >= queryParam.size;

    if (data.total != null && Number.isFinite(Number(data.total))) total.value = Number(data.total);
  }).catch(() => { /* The request interceptor displays the error. */ }).finally(() => {
    loading.value = false
    reqLock = false
    if (queuedRefresh) { queuedRefresh = false; getEmailList(true); }
  })
}

function handleList(list) {
  list.forEach(email => {
    email.formatText = htmlToText(email)
    email.formatCreateTime = fromNow(email.createTime);
    email.test = t('received')
    const statusIconMap = {
      0: { icon: 'mingcute:mail-open-fill',    color: '#51C76B', content: t('received') },
      1: { icon: 'mingcute:send-fill',         color: '#51C76B', content: t('sent') },
      2: { icon: 'mingcute:check-circle-fill', color: '#51C76B', content: t('delivered') },
      3: { icon: 'mingcute:close-circle-fill', color: '#F56C6C', content: t('bounced') },
      8: { icon: 'mingcute:close-circle-fill', color: '#F56C6C', content: t('bounced') },
      4: { icon: 'mingcute:warning-fill',      color: '#FBBD08', content: t('complained') },
      5: { icon: 'mingcute:time-fill',         color: '#FBBD08', content: t('delayed') },
      7: { icon: 'mingcute:user-x-line',       color: 'var(--el-color-warning)', content: t('noRecipient') },
    };

    if (email.isDel) {
      email.isDelContent = t('selectDeleted');
    }
    email.statusIcon = statusIconMap[email.status] || { icon: 'mingcute:mail-line', color: 'var(--el-text-color-secondary)', content: t('unknownMailStatus') };
    if (email.isDraft) email.statusIcon = { icon:'mingcute:edit-2-line',color:'var(--el-color-warning)',content:t('draftLabel') };
    else if (props.type === 'outbox') email.statusIcon = {...email.statusIcon,icon:'mingcute:send-line'};
  })
}

function refresh() {
  emit('refresh-before')
  if (props.skeleton) {
    scrollbarRef.value.setScrollTop(0)
  }
  refreshList()
}

function refreshList() {
  checkAll.value = false;
  isIndeterminate.value = false;
  if (props.type === 'all-email') total.value = null;
  getEmailList(true);
}

function loadData() {
  getEmailList()
}

</script>
<style lang="scss" scoped>
/* ══════════════════════════════════════════════════════════════════════════════
   Email Scroll: Eastern Aesthetic / 东方美学邮件列表
   ──────────────────────────────────────────────────────────────────────────────
   - Clean, minimal email rows with refined hover states
   - Elegant transitions and subtle jade accents
   ══════════════════════════════════════════════════════════════════════════════ */
.email-container {
  display: grid;
  grid-template-rows: auto 1fr;
  padding: 0;
  font-size: 14px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  height: 100%;
}

.scroll {
  margin: 0;
  height: 100%;
  overflow: hidden;

  .virtual {
    will-change: scroll-position;
  }

  .empty {
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100%;
    width: 100%;
  }

  .noLoading {
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 18px 0 0 0;
    color: var(--secondary-text-color);
    font-size: 13px;
  }

  .follow-loading {
    height: 60px;
    display: flex;
    justify-content: center;
    align-items: center;
  }

  .loading {
    display: flex;
    justify-content: center;
    align-items: center;
    background: var(--loadding-background);
    height: 100%;
    width: 100%;
    position: absolute;
    z-index: 1;
    top: 0;
    left: 0;
  }

  .loading-show {
    transition: all 280ms cubic-bezier(0.4, 0, 0.2, 1) 200ms;
    opacity: 1;
  }

  .loading-hide {
    pointer-events: none;
    transition: var(--loading-hide-transition);
    opacity: 0;
  }
}

:deep(.email-row) {
  display: flex;
  padding: 10px 0;
  justify-content: space-between;
  border-bottom: 1px solid var(--el-border-color-extra-light);
  cursor: pointer;
  align-items: center;
  position: relative;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  height: 50px;
  
  /* Hover effect with jade accent */
  &:hover {
    background: var(--email-hover-background);
  }
  
  @media (max-width: 1366px) {
    height: 85px;
  }

  @media (pointer: coarse) {
    user-select: none;
  }
  &.all-email {
    height: auto;
    min-height: 68px;
    padding: 10px 0;
    align-items: flex-start;
    &.is-drag-selecting {
      user-select: none;
      cursor: crosshair;
    }

    .email-sender {
      align-self: start;
      align-items: start;

      .name {
        min-width: 0;
      }
    }

    /* 在中间宽度（开发者工具打开 / 非全屏），保持双列但让左列缩小，不要切换为单列 */
    .title, .title.title-column {
      @media (max-width: 1366px) and (min-width: 701px) {
        grid-template-columns: minmax(100px, 180px) 1fr !important;
        gap: 8px !important;
        padding-right: 8px !important;
      }
    }

    /* 中间宽度：时间保持显示在右侧，隐藏行内 phone-time */
    @media (max-width: 1366px) and (min-width: 701px) {
      .phone-time {
        display: none !important;
      }
      .email-right {
        display: flex !important;
        align-items: flex-start;
        padding-top: 8px;
      }
    }
  }
  .user-info {
    display: flex;
    flex-direction: row;
    flex-wrap: nowrap;
    align-items: center;
    gap: 10px;
    margin-top: 4px;
    margin-bottom: 2px;
    overflow: hidden;
    color: var(--email-scroll-content-color);

    /* 手机视图：竖向排列，每个邮箱独占一行，确保可以完整显示 */
    @media (max-width: 700px) {
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
    }

    .user, .account {
      display: flex;
      align-items: center;
      gap: 4px;
      flex: 1;
      min-width: 0;
      overflow: hidden;
      line-height: 1.4;

      @media (max-width: 700px) {
        width: 100%;
        flex: none;
      }

      .address-kind {
        flex-shrink: 0;
        display: flex;
        align-items: center;
      }

      .address-text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .copy-address {
        flex-shrink: 0;
        width: 24px;
        height: 24px;
        color: var(--el-text-color-secondary);
        @media (pointer: coarse) { width: 32px; height: 32px; }
      }
    }
  }

  .checkbox {
    display: flex;
    padding-left: 15px;
    padding-right: 20px;
    justify-content: center;
  }

  .all-email-checkbox {
    display: flex;
    padding-left: 15px;
    padding-right: 20px;
    justify-content: center;
    align-self: flex-start;
    padding-top: 10px;
    @media (min-width: 1367px) {
      justify-content: start;
      height: 100%;
      align-self: start;
      padding-bottom: 30px;
    }
  }

  .title-column {
    @media (max-width: 1366px) {
      grid-template-columns: 1fr !important;
      gap: 4px !important;
    }
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    display: grid;
    grid-template-columns: 240px 1fr;
    @media (max-width: 1366px) {
      padding-right: 15px;
    }
    @media (max-width: 1366px) {
      grid-template-columns: 1fr;
      gap: 4px;
    }

    .email-sender {
      color: var(--el-text-color-primary);
      min-width: 0;
      overflow: hidden;
      display: grid;
      grid-template-columns: auto 1fr auto;

      .email-status {
        display: flex;
        flex-direction: column;
        align-content: center;
        @media (max-width: 1366px) {
          flex-direction: row;
          gap: 5px;
        }
      }

      .name {
        display: grid;
        gap: 5px;
        grid-template-columns: auto 1fr;

        > span:last-child {
          display: flex;
          align-items: center;
        }

        @media (min-width: 1366px) {
          grid-template-columns: 1fr;
          > span:last-child {
            display: none;
          }
        }

        > span:first-child {
          display: flex;
          align-items: center;
          min-width: 0;
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }

        .sender-display-name {
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .name-skeleton {
          width: 150px;
          height: 1rem;
          @media (max-width: 767px) {
            width: 130px;
          }
        }
      }

      .phone-time {
        font-weight: normal;
        font-size: 12px;
        @media (min-width: 1367px) {
          display: none;
        }
      }
    }

    .email-text-skeleton {
      .text-skeleton-one {
        width: 80%;
        height: 16px;
        @media (max-width: 1366px) {
          width: 40%;
        }
        @media (max-width: 767px) {
          width: 70%;
        }
      }

      .text-skeleton-two {
        width: min(300px, 100%);
        height: 16px;
        @media (min-width: 1367px) {
          display: none;
        }
        @media (max-width: 1366px) {
          width: 100%;
        }
      }
    }

    .email-right-col {
      min-width: 0;
      overflow: hidden;
    }

    .email-text {
      display: grid;
      min-width: 0;
      overflow: hidden;
      grid-template-columns: auto 1fr;
      @media (max-width: 1366px) {
        grid-template-columns: 1fr;
      }

      .email-subject {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        @media (min-width: 1367px) {
          padding-left: 5px;
        }
      }

      .email-content {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        padding-left: 10px;
        color: var(--email-scroll-content-color);
        @media (max-width: 1366px) {
          padding-left: 0;
          margin-top: 0;
        }
      }

      .code-chip {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 1px 7px;
        margin-right: 4px;
        border-radius: 10px;
        font-size: 12px;
        line-height: 16px;
        cursor: pointer;
        color: var(--el-color-primary);
        background: var(--el-color-primary-light-9);
        border: 1px solid var(--el-color-primary-light-7);
        vertical-align: middle;
        transition: background 0.15s;

        &:hover {
          background: var(--el-color-primary-light-8);
        }
      }
    }
  }


  .email-right {
    text-align: right;
    font-size: 12px;
    white-space: nowrap;
    display: flex;
    padding-left: 15px;
    align-items: center;
    @media (max-width: 1366px) {
      display: none;
    }
  }

  .email-right-skeleton {
    @media (max-width: 1366px) {
      display: none;
    }
  }

  &:hover {
    background-color: var(--email-hover-background);
    z-index: 0;
  }

  /*&[data-checked="true"] {
    background-color: #c2dbff;
  }*/
}


.phone-star {
  display: none;
}

.pc-star {
  display: flex;
  width: 40px;
}

@media (max-width: 1366px) {
  .pc-star {
    display: none;
  }
  .phone-star {
    display: block;
    align-self: end;
    padding-right: 16px;
    padding-top: 8px;
  }
  .star-pd {
    padding-top: 6px !important;
  }
}

.email-time {
  padding-right: v-bind(timePaddingRight);
}

:deep(.el-scrollbar__view) {
  height: 100%;
}

.header-actions {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 16px;
  min-height: 42px;
  padding: 0 16px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
  font-size: 18px;

  .header-left {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    position: relative;
    gap: 16px;
    min-width: 0;
    overflow: hidden;
    color: var(--el-text-color-primary);
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 16px;
    color: var(--el-text-color-secondary);

    .email-count {
      white-space: nowrap;
      font-size: 13px;
    }
  }

  .icon,
  :slotted(.icon) {
    flex-shrink: 0;
    cursor: pointer;
    color: var(--el-text-color-secondary);
    transition: color 0.15s;
    outline: none;

    &:hover { color: var(--el-text-color-primary); }
  }
}

.header-tools { display: inline-flex; align-items: center; gap: var(--mobile-toolbar-gap, 12px); flex-shrink: 0; }
.mail-overflow { display: none; }
@media (max-width: 767px) {
  .admin-mail-toolbar .mail-overflow { display: inline-flex; }
  .admin-mail-toolbar .selection-action { display: none; }
}

.del-status {
  color: var(--el-color-info);
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  bottom: 1px;
}



.right-dropdown-item {
  display: flex;
  align-items: center;
  gap: 8px;
  line-height: 1;

  span { white-space: nowrap; }

  svg {
    flex: 0 0 18px;
    width: 18px;
    height: 18px;
  }
}

:deep(.el-dropdown-menu__item:last-child) {
  padding-bottom: 10px;
}

:deep(.el-dropdown-menu__item:first-child) {
  padding-top: 10px;
}

:deep(.el-dropdown-menu__item) {
  padding-right: 14px;
  padding-left: 14px;
}

.unread {
  height: 7px;
  width: 7px;
  background: var(--el-color-primary);
  margin-bottom: 2px;
  margin-right: 6px;
  border-radius: 50%;
  display: inline-block;
  justify-content: center;
  box-shadow: 0 0 6px rgba(61, 139, 132, 0.4);
}

ul {
  list-style: none;
  padding: 0;
  margin: 0;
}

</style>

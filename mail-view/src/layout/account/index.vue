<template>
  <div class="account-box">
    <div class="head-opt">
      <el-tooltip v-if="hasPerm('account:add') || hasPerm('account:query')" :content="$t('mailboxCreateMenuHint')" placement="top" :trigger-keys="[]">
        <el-dropdown trigger="click" placement="bottom-start">
          <button type="button" class="xi-icon-button" :aria-label="$t('mailboxCreateMenuHint')">
            <Icon icon="mingcute:add-line" width="18" height="18" />
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-if="hasPerm('account:add')" @click="add">
                <div class="row-menu-item">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M13 18H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h15a2 2 0 0 1 2 2v5M3 6l8.5 6L20 6M18 14v7m-3.5-3.5h7"/>
                  </svg>
                  <span>{{ $t('addAccount') }}</span>
                </div>
              </el-dropdown-item>
              <el-dropdown-item @click="foldersRef?.createFolder()">
                <div class="row-menu-item">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M3 18V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM12 10.5v6m-3-3h6"/>
                  </svg>
                  <span>{{ $t('mailboxFolderCreate') }}</span>
                </div>
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </el-tooltip>
      <el-input
        v-model="searchKeyword"
        maxlength="512"
        :placeholder="$t('searchAccountPlaceholder')"
        :aria-label="$t('searchAccountPlaceholder')"
        class="search-input"
        clearable
      >
        <template #prefix>
          <Icon icon="mingcute:search-line" width="16" height="16" />
        </template>
      </el-input>
      <el-tooltip :content="$t('refresh')" placement="top" :trigger-keys="[]">
        <button type="button" class="xi-icon-button" :aria-label="$t('refresh')" @click="refresh">
          <Icon icon="mingcute:refresh-2-line" width="18" height="18" />
        </button>
      </el-tooltip>
    </div>

    <MailboxFolders ref="foldersRef" v-model="selectedFolder" :keyword="searchKeyword" @changed="refresh" />

    <el-scrollbar class="scrollbar" ref="scrollbarRef">
      <div v-infinite-scroll="getAccountList" :infinite-scroll-distance="400" :infinite-scroll-immediate="false">
        <!-- Account rows -->
        <div
          v-for="(item, index) in filteredAccounts"
          :key="item.accountId"
          class="account-row"
          :class="{ 'row-active': accountStore.currentAccountId === item.accountId }"
          @click="changeAccount(item)"
        >
          <div class="row-left">
            <button type="button" class="row-icon" :aria-label="$t('toggleAllReceive')" :title="$t('toggleAllReceive')" @click.stop="setAllReceive(item)">
              <Icon
                v-if="!item.allReceive"
                icon="mingcute:mail-fill"
                width="15" height="15"
                class="icon-inbox"
              />
              <Icon
                v-else
                icon="flat-color-icons:folder"
                width="15" height="15"
              />
            </button>
            <span class="row-email" :title="item.email" @mouseenter="startEmailMarquee" @mouseleave="stopEmailMarquee">
              <span class="row-email-track">
                <span class="row-email-copy">{{ item.email }}</span>
                <span class="row-email-copy" aria-hidden="true">{{ item.email }}</span>
              </span>
            </span>
            <Icon
              v-if="item.sort > 0 && item.accountId !== userStore.user.account?.accountId"
              icon="mingcute:pin-fill"
              width="12" height="12"
              class="pin-flag"
            />
          </div>
          <div class="row-actions" @click.stop>
            <el-tooltip :content="$t('copy')" placement="top">
              <button type="button" class="xi-icon-button" :aria-label="$t('copy')" @click.stop="copyAccount(item.email)">
                <Icon icon="mingcute:copy-2-line" width="16" height="16" />
              </button>
            </el-tooltip>
            <el-dropdown trigger="click" placement="bottom-end" @visible-change="onAccountMenuVisibility">
              <button type="button" class="xi-icon-button" :aria-label="$t('moreNavigation')">
                <Icon icon="mingcute:more-1-line" width="16" height="16" />
              </button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item v-if="hasPerm('account:share')" @click="shareAccount = item; shareShow = true">
                    <div class="row-menu-item"><Icon icon="mingcute:link-line" width="18" height="18"/><span>{{ $t('shareTitle') }}</span></div>
                  </el-dropdown-item>
                  <el-dropdown-item v-if="foldersRef?.folders?.length" @mouseenter="openFolderMenu(item.accountId,$event)" @mouseleave="closeFolderMenu(item.accountId)" @click.stop.prevent="toggleFolderMenu(item.accountId,$event)">
                    <div class="row-menu-item folder-submenu-trigger" role="button" tabindex="0" :aria-label="$t('mailboxCategorize')" :aria-expanded="folderMenuAccount===item.accountId" @focus="openFolderMenu(item.accountId,$event)" @keydown.enter.stop.prevent="toggleFolderMenu(item.accountId,$event)" @keydown.space.stop.prevent="toggleFolderMenu(item.accountId,$event)">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M3 10V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2m-1-4h12m-3.5-3.5L14 14l-3.5 3.5"/>
                      </svg>
                      <span>{{ $t('mailboxCategorize') }}</span>
                      <Icon class="submenu-arrow" icon="mingcute:right-line" width="16" height="16" aria-hidden="true"/>
                      <Teleport to="body">
                        <div v-if="folderMenuAccount===item.accountId" class="account-folder-submenu-panel" role="menu" :aria-label="$t('mailboxCategorize')" :style="folderMenuPosition" @mouseenter="cancelFolderMenuClose" @mouseleave="closeFolderMenu(item.accountId)">
                          <button type="button" class="folder-submenu-option" role="menuitem" @click.stop="selectFolderForAccount(item,0)">
                            <Icon icon="mingcute:inbox-line" width="18" height="18"/><span>{{ $t('mailboxUnsorted') }}</span>
                          </button>
                          <button v-for="folder in foldersRef.folders" :key="folder.folderId" type="button" class="folder-submenu-option" role="menuitem" @click.stop="selectFolderForAccount(item,folder.folderId)">
                            <Icon icon="mingcute:folder-line" width="18" height="18"/><span>{{ folder.name }}</span>
                          </button>
                        </div>
                      </Teleport>
                    </div>
                  </el-dropdown-item>
                  <el-dropdown-item v-if="selectedFolder > 0" @click="foldersRef?.shift(item,'up')">
                    <div class="row-menu-item"><Icon icon="mingcute:up-line" width="16" height="16"/><span>{{ $t('moveUp') }}</span></div>
                  </el-dropdown-item>
                  <el-dropdown-item v-if="selectedFolder > 0" @click="foldersRef?.shift(item,'down')">
                    <div class="row-menu-item"><Icon icon="mingcute:down-line" width="16" height="16"/><span>{{ $t('moveDown') }}</span></div>
                  </el-dropdown-item>
                  <el-dropdown-item v-if="hasPerm('email:send')" @click="openSetName(item)">
                    <div class="row-menu-item">
                      <Icon icon="mingcute:edit-2-line" width="18" height="18"/>
                      <span>{{ $t('rename') }}</span>
                    </div>
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-if="selectedFolder === -1 && item.accountId !== userStore.user.account.accountId"
                    @click="item.sort > 0 ? cancelTop(item) : setAsTop(item)"
                  >
                    <div class="row-menu-item">
                      <Icon :icon="item.sort > 0 ? 'mingcute:pin-line' : 'mingcute:pin-fill'" width="16" height="16"/>
                      <span>{{ item.sort > 0 ? $t('unpin') : $t('pin') }}</span>
                    </div>
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-if="hasPerm('transfer:send') && item.accountId !== userStore.user.account?.accountId
                      && item.email?.toLowerCase() !== userStore.user.email?.toLowerCase()"
                    @click="openTransfer(item)"
                  >
                    <div class="row-menu-item">
                      <Icon icon="mingcute:transfer-3-line" width="16" height="16"/>
                      <span>{{ $t('transferAccount') }}</span>
                    </div>
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-if="item.accountId !== userStore.user.account.accountId && hasPerm('account:delete')"
                    @click="remove(item)"
                  >
                    <div class="row-menu-item">
                      <Icon icon="mingcute:delete-2-line" width="16" height="16"/>
                      <span>{{ $t('delete') }}</span>
                    </div>
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </div>

        <!-- No search results -->
        <div v-if="searchKeyword.trim() && filteredAccounts.length === 0 && !loading && !searchPending" class="empty-search">
          <Icon icon="mingcute:search-line" width="22" height="22" />
          <span>{{ $t('noAccountsFound') }}</span>
        </div>

        <!-- Initial Loading Skeleton -->
        <template v-if="loading">
          <div v-for="i in skeletonRows" :key="i" class="skeleton-row">
            <el-skeleton animated>
              <template #template>
                <div style="display:flex;align-items:center;gap:8px;padding:0 10px;">
                  <el-skeleton-item variant="circle" style="width:16px;height:16px;flex-shrink:0"/>
                  <el-skeleton-item variant="text" style="flex:1;height:14px"/>
                </div>
              </template>
            </el-skeleton>
          </div>
        </template>

        <!-- Follow Loading Skeleton -->
        <template v-if="accounts.length > 0 && !noLoading && !searchKeyword">
          <div class="skeleton-row">
            <el-skeleton animated>
              <template #template>
                <div style="display:flex;align-items:center;gap:8px;padding:0 10px;">
                  <el-skeleton-item variant="circle" style="width:16px;height:16px;flex-shrink:0"/>
                  <el-skeleton-item variant="text" style="flex:1;height:14px"/>
                </div>
              </template>
            </el-skeleton>
          </div>
        </template>

        <div class="foot-tip" v-if="noLoading && accounts.length > 0 && !searchKeyword">
          {{ accounts.length }} {{ $t('accountTotal') }}
        </div>
        <div class="empty" v-if="noLoading && accounts.length === 0 && !searchKeyword.trim()">
          <el-empty :image-size="40" :description="$t('noMessagesFound')"/>
        </div>
      </div>
    </el-scrollbar>

    <MailShareDialog v-model="shareShow" :account="shareAccount" />
    <!-- Add dialog -->
    <el-dialog v-model="showAdd" :title="$t('addAccount')" append-to-body class="add-account-dialog">
      <div class="add-form">
        <div class="add-field">
          <label class="field-label">{{ $t('emailAccount') }}</label>
          <el-input
            v-model="addForm.email"
            ref="addRef"
            type="text"
            :placeholder="$t('emailAccount')"
            autocomplete="off"
          >
            <template #suffix>
              <el-tooltip :content="$t('randomPrefix')" placement="top">
                <Icon
                  icon="mingcute:refresh-2-line"
                  width="16" height="16"
                  class="rand-icon"
                  @click.stop="randomizePrefix"
                />
              </el-tooltip>
            </template>
          </el-input>
        </div>
        <div class="add-field">
          <label class="field-label">{{ $t('select') }}</label>
          <el-select v-model="addForm.suffix" filterable :aria-label="$t('selectEmailSuffix')" style="width: 100%">
            <el-option v-for="item in domainList" :key="item" :label="item" :value="item"/>
          </el-select>
        </div>
        <button type="button" class="email-preview" v-if="addForm.email" :aria-label="$t('copy') + ' ' + addForm.email + addForm.suffix" :title="$t('clickToCopy')" @click="copyAccount(addForm.email + addForm.suffix)">
          <Icon icon="mingcute:mail-line" width="14" height="14" />
          <span class="email-preview-text">{{ addForm.email }}{{ addForm.suffix }}</span>
          <Icon icon="mingcute:copy-2-line" width="14" height="14" class="email-preview-copy" />
        </button>
        <el-button class="btn" type="primary" @click="submit" :loading="addLoading">{{ $t('add') }}</el-button>
      </div>
      <div
        class="add-email-turnstile"
        :class="verifyShow ? 'turnstile-show' : 'turnstile-hide'"
        :data-sitekey="settingStore.settings.siteKey"
        data-callback="onTurnstileSuccess"
        data-error-callback="onTurnstileError"
      >
        <span style="font-size: 12px;color: #F56C6C" v-if="botJsError">{{ $t('verifyModuleFailed') }}</span>
      </div>
    </el-dialog>

    <!-- Rename dialog -->
    <el-dialog v-model="setNameShow" :title="$t('changeUserName')">
      <div class="container">
        <el-input v-model="accountName" type="text" :placeholder="$t('username')" autocomplete="off"/>
        <el-button class="btn" type="primary" @click="setName" :loading="setNameLoading">{{ $t('save') }}</el-button>
      </div>
    </el-dialog>

    <!-- Transfer dialog -->
    <el-dialog v-model="transferShow" :title="$t('transferAccountTitle')" width="400px">
      <div style="display: grid; gap: 12px; padding-bottom: 10px;">
        <div style="font-size: 13px; color: var(--el-text-color-secondary);">{{ $t('transferAccountDesc') }}</div>
        <div style="font-size: 13px;"><b>{{ transferAccount?.email }}</b></div>
        <el-input v-model="transferTargetId" :placeholder="$t('transferTargetIdPlaceholder')" />
        <el-button type="primary" :loading="transferLoading" @click="doTransfer">{{ $t('transferAccount') }}</el-button>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { Icon } from "@iconify/vue";
import MailShareDialog from '@/components/MailShareDialog.vue';
import MailboxFolders from './MailboxFolders.vue';
import { nextTick, reactive, ref, computed, watch, onBeforeUnmount } from "vue";
import {
  accountList,
  accountAdd,
  accountDelete,
  accountSetName,
  accountSetAllReceive,
  accountSetAsTop,
  accountCancelTop
} from "@/request/account.js";
import { sleep } from "@/utils/time-utils.js";
import { isEmail } from "@/utils/verify-utils.js";
import { useSettingStore } from "@/store/setting.js";
import { useAccountStore } from "@/store/account.js";
import { useEmailStore } from "@/store/email.js";
import { useUserStore } from "@/store/user.js";
import { hasPerm } from "@/perm/perm.js";
import { useI18n } from "vue-i18n";
import { AccountAllReceiveEnum } from "@/enums/account-enum.js";
import { transferCreate } from '@/request/account-transfer.js';

const { t } = useI18n();
const userStore = useUserStore();
const accountStore = useAccountStore();
const settingStore = useSettingStore();
const emailStore = useEmailStore();

const showAdd = ref(false);
const shareShow = ref(false), shareAccount = ref(null);
const addLoading = ref(false);
const domainList = settingStore.domainList;
const accounts = reactive([]);
const noLoading = ref(false);
const loading = ref(false);
const followLoading = ref(false);
const verifyShow = ref(false);
const setNameShow = ref(false);
const setNameLoading = ref(false);
const accountName = ref(null);
const addRef = ref({});
const scrollbarRef = ref({});
const searchKeyword = ref('');
const selectedFolder = ref(-1);
const foldersRef = ref(null);
const folderMenuAccount = ref(null);
const folderMenuPosition = ref({});
const coarsePointer = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
let folderMenuCloseTimer = null;
let account = null;
let turnstileId = null;
const botJsError = ref(false);
let verifyToken = '';
let verifyErrorCount = 0;
let first = true;
const addForm = reactive({
  email: '',
  suffix: settingStore.domainList[0]
});
let skeletonRows = 8;
const queryParams = { size: 100, keyword: '' };
let listGeneration = 0;
let searchTimer;
const searchPending = ref(false);

const transferShow = ref(false);
const transferLoading = ref(false);
const transferAccount = ref(null);
const transferTargetId = ref('');

// Filtered accounts based on search keyword
const filteredAccounts = computed(() => {
  const kw = searchKeyword.value.trim().toLowerCase();
  if (!kw) return accounts;
  return accounts.filter(a =>
    a.email.toLowerCase().includes(kw) ||
    (a.name && a.name.toLowerCase().includes(kw))
  );
});

function startEmailMarquee(event) {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const container = event.currentTarget;
  const text = container.querySelector('.row-email-copy');
  if (!text || text.scrollWidth <= container.clientWidth + 1) return;
  const duration = Math.max(2.8, text.scrollWidth / 34);
  container.style.setProperty('--email-marquee-duration', duration + 's');
  container.classList.add('is-overflowing');
}

function stopEmailMarquee(event) {
  const container = event.currentTarget;
  container.classList.remove('is-overflowing');
  container.style.removeProperty('--email-marquee-duration');
}

if (hasPerm('account:query')) {
  getAccountList();
}

watch(() => accountStore.changeUserAccountName, () => {
  const primary = accounts.find(item => item.accountId === userStore.user.account?.accountId);
  if (primary) primary.name = accountStore.changeUserAccountName;
});

watch(() => searchKeyword.value.trim(), keyword => {
  clearTimeout(searchTimer);
  searchPending.value = false;
  scrollbarRef.value?.setScrollTop?.(0);
  if (!hasPerm('account:query') || (!queryParams.keyword && noLoading.value) || queryParams.keyword === keyword) return;
  searchPending.value = true;
  searchTimer = setTimeout(() => refresh(true), keyword ? 260 : 0);
});
onBeforeUnmount(() => { clearTimeout(searchTimer); listGeneration++; });

watch(selectedFolder, () => refresh());

watch(() => accountStore.mailboxRevision, () => {
  if (hasPerm('account:query') && selectedFolder.value <= 0) refresh();
});


window.onTurnstileError = (e) => {
  if (verifyErrorCount >= 4) return;
  verifyErrorCount++;
  console.warn('人机验加载失败', e);
  setTimeout(() => {
    nextTick(() => {
      if (!turnstileId) {
        turnstileId = window.turnstile.render('.add-email-turnstile');
      } else {
        window.turnstile.reset(turnstileId);
      }
    });
  }, 1500);
};

window.onTurnstileSuccess = (token) => { verifyToken = token; };

function getSkeletonRows() {
  if (accounts.length > 15) return skeletonRows = 15;
  if (accounts.length === 0) return skeletonRows = 8;
  skeletonRows = accounts.length;
}

function setName() {
  let name = accountName.value;
  if (name === account.name) { setNameShow.value = false; return; }
  if (!name) {
    ElMessage({ message: t('emptyUserNameMsg'), type: 'error', plain: true });
    return;
  }
  setNameLoading.value = true;
  accountSetName(account.accountId, name).then(() => {
    account.name = name;
    setNameShow.value = false;
    if (account.accountId === userStore.user.account.accountId) userStore.user.name = name;
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true });
  }).finally(() => { setNameLoading.value = false; });
}

function openSetName(accountItem) {
  accountName.value = accountItem.name;
  account = accountItem;
  setNameShow.value = true;
}

function setAllReceive(acc) {
  let allReceiveAccount = accounts.find(a => a.allReceive === AccountAllReceiveEnum.ENABLED);
  if (allReceiveAccount && allReceiveAccount.accountId !== acc.accountId) allReceiveAccount.allReceive = AccountAllReceiveEnum.DISABLED;
  acc.allReceive = acc.allReceive === AccountAllReceiveEnum.DISABLED ? AccountAllReceiveEnum.ENABLED : AccountAllReceiveEnum.DISABLED;
  accountSetAllReceive(acc.accountId).catch(() => {
    acc.allReceive = acc.allReceive === AccountAllReceiveEnum.DISABLED ? AccountAllReceiveEnum.ENABLED : AccountAllReceiveEnum.DISABLED;
    if (allReceiveAccount) allReceiveAccount.allReceive = AccountAllReceiveEnum.ENABLED;
  }).then(() => {
    if (acc.allReceive === AccountAllReceiveEnum.ENABLED) {
      ElMessage({ message: t('setSuccess'), type: 'success', plain: true });
    }
    changeAccount(acc);
    emailStore.emailScroll?.refreshList();
    emailStore.sendScroll?.refreshList();
  });
}

function remove(acc) {
  ElMessageBox.confirm(t('delConfirm', { msg: acc.email }), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    accountDelete(acc.accountId).then(() => {
      const index = accounts.findIndex(item => item.accountId === acc.accountId);
      accounts.splice(index, 1);
      if (accounts.length < queryParams.size) getAccountList();
      ElMessage({ message: t('delSuccessMsg'), type: 'success', plain: true });
    });
  });
}

function refresh(preserveSelection = false) {
  clearTimeout(searchTimer);
  searchPending.value = false;
  queryParams.keyword = searchKeyword.value.trim();
  listGeneration++;
  loading.value = false;
  followLoading.value = false;
  noLoading.value = false;
  queryParams.accountId = 0;
  queryParams.lastSort = null;
  queryParams.folderId = selectedFolder.value;
  getSkeletonRows();
  scrollbarRef.value.setScrollTop(0);
  accounts.splice(0, accounts.length);
  getAccountList(preserveSelection === true);
}

function setFolderMenuPosition(event) {
  const rect = event.currentTarget.getBoundingClientRect();
  const width = Math.min(190, window.innerWidth - 16);
  const height = Math.min(320, (foldersRef.value?.folders?.length + 1) * 36 + 14, window.innerHeight - 16);
  let left, top;
  if (coarsePointer) {
    left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    top = rect.bottom + height <= window.innerHeight - 8 ? rect.bottom + 2 : Math.max(8, rect.top - height - 2);
  } else {
    if (rect.right + width + 8 <= window.innerWidth) {
      left = rect.right + 4;
      top = Math.max(8, Math.min(rect.top, window.innerHeight - height - 8));
    } else if (rect.left - width - 8 >= 8) {
      left = rect.left - width - 4;
      top = Math.max(8, Math.min(rect.top, window.innerHeight - height - 8));
    } else {
      left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      top = rect.bottom + height <= window.innerHeight - 8 ? rect.bottom + 2 : Math.max(8, rect.top - height - 2);
    }
  }
  folderMenuPosition.value = {left: `${left}px`, top: `${top}px`, width: `${width}px`};
}

function openFolderMenu(accountId, event) {
  if (coarsePointer) return;
  cancelFolderMenuClose();
  folderMenuAccount.value = accountId;
  if (event) setFolderMenuPosition(event);
}

function toggleFolderMenu(accountId, event) {
  if (!coarsePointer) return;
  cancelFolderMenuClose();
  if (folderMenuAccount.value === accountId) {
    folderMenuAccount.value = null;
    return;
  }
  folderMenuAccount.value = accountId;
  setFolderMenuPosition(event);
}

function closeFolderMenu(accountId) {
  if (coarsePointer || folderMenuAccount.value !== accountId) return;
  cancelFolderMenuClose();
  folderMenuCloseTimer = window.setTimeout(() => {
    if (folderMenuAccount.value === accountId) folderMenuAccount.value = null;
  }, 160);
}

function cancelFolderMenuClose() {
  if (folderMenuCloseTimer !== null) window.clearTimeout(folderMenuCloseTimer);
  folderMenuCloseTimer = null;
}

function onAccountMenuVisibility(visible) {
  if (visible) return;
  cancelFolderMenuClose();
  folderMenuAccount.value = null;
}

async function selectFolderForAccount(item, folderId) {
  folderMenuAccount.value = null;
  await foldersRef.value?.moveTo(item, folderId);
}

function changeAccount(acc) {
  accountStore.currentAccountId = acc.accountId;
  accountStore.currentAccount = acc;
}

function add() {
  showAdd.value = true;
  setTimeout(() => { addRef.value.focus(); }, 100);
}

function setAsTop(acc) {
  accountSetAsTop(acc.accountId).then(() => {
    ElMessage({ message: t('setSuccess'), type: 'success', plain: true });
    const index = accounts.findIndex(item => item.accountId === acc.accountId);
    if (index < 0) return;
    const [item] = accounts.splice(index, 1);
    item.sort = Math.max(1, item.sort || 0);
    accounts.splice(Math.min(1, accounts.length), 0, item);
  });
}

function cancelTop(acc) {
  accountCancelTop(acc.accountId).then(() => {
    ElMessage({ message: t('setSuccess'), type: 'success', plain: true });
    refresh();
  });
}

async function copyAccount(email) {
  try {
    await navigator.clipboard.writeText(email);
    ElMessage({ message: t('copySuccessMsg'), type: 'success', plain: true });
  } catch (err) {
    ElMessage({ message: t('copyFailMsg'), type: 'error', plain: true });
  }
}

function getAccountList(preserveSelection = false) {
  if (loading.value || followLoading.value || noLoading.value || searchPending.value) return;
  const generation = listGeneration;
  if (accounts.length === 0) { loading.value = true; }
  else { followLoading.value = true; }
  let start = Date.now();
  const accountId = accounts.length > 0 ? accounts.at(-1).accountId : 0;
  const lastSort = accounts.length > 0 ? accounts.at(-1).sort : null;
  accountList(accountId, queryParams.size, lastSort, selectedFolder.value, accounts.at(-1)?.folderPosition ?? 0, queryParams.keyword).then(async list => {
    let duration = Date.now() - start;
    if (duration < 200) await sleep(200 - duration);
    if (generation !== listGeneration) return;
    if (list.length < queryParams.size) noLoading.value = true;
    if (!preserveSelection && !searchKeyword.value.trim() && accounts.length === 0 && list[0]) {
      changeAccount(list.find(item => item.accountId === accountStore.currentAccountId) || list[0]);
    }
    accounts.push(...list);
    loading.value = false;
    followLoading.value = false;
    first = false;
  }).catch(() => {
    if (generation !== listGeneration) return;
    loading.value = false;
    followLoading.value = false;
  });
}

function randomizePrefix() {
  const len = settingStore.settings.randomPrefixLength || 8;
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  const first = 'abcdefghijklmnopqrstuvwxyz';
  result += first.charAt(Math.floor(Math.random() * first.length));
  for (let i = 1; i < len; i++) result += chars.charAt(Math.floor(Math.random() * chars.length));
  addForm.email = result;
}

function openTransfer(item) {
  transferAccount.value = item;
  transferTargetId.value = '';
  transferShow.value = true;
}

async function doTransfer() {
  if (!transferTargetId.value) return;
  transferLoading.value = true;
  try {
    await transferCreate({ accountId: transferAccount.value.accountId, toDisplayId: transferTargetId.value });
    transferShow.value = false;
    ElMessage({ message: t('transferCreateSuccess'), type: 'success', plain: true });
  } finally {
    transferLoading.value = false;
  }
}

function submit() {
  if (!addForm.email) {
    ElMessage({ message: t('emptyEmailMsg'), type: 'error', plain: true });
    return;
  }
  if (addForm.email.length < settingStore.settings.minEmailPrefix) {
    ElMessage({ message: t('minEmailPrefix', { msg: settingStore.settings.minEmailPrefix }), type: 'error', plain: true });
    return;
  }
  if (!isEmail(addForm.email + addForm.suffix)) {
    ElMessage({ message: t('notEmailMsg'), type: 'error', plain: true });
    return;
  }
  if (!verifyToken && (settingStore.settings.addEmailVerify === 0 || (settingStore.settings.addEmailVerify === 2 && settingStore.settings.addVerifyOpen))) {
    if (!verifyShow.value) {
      verifyShow.value = true;
      nextTick(() => {
        if (!turnstileId) {
          try { turnstileId = window.turnstile.render('.add-email-turnstile'); }
          catch (e) { botJsError.value = true; }
        } else {
          window.turnstile.reset('.add-email-turnstile');
        }
      });
    } else if (!botJsError.value) {
      ElMessage({ message: t('botVerifyMsg'), type: 'error', plain: true });
    }
    return;
  }
  addLoading.value = true;
  accountAdd(addForm.email + addForm.suffix, verifyToken).then(acc => {
    addLoading.value = false;
    showAdd.value = false;
    addForm.email = '';
    if (!accountStore.currentAccountId) changeAccount(acc);
    accounts.push(acc);
    verifyToken = '';
    settingStore.settings.addVerifyOpen = acc.addVerifyOpen;
    ElMessage({ message: t('addSuccessMsg'), type: 'success', plain: true });
    verifyShow.value = false;
    userStore.refreshUserInfo();
  }).catch(res => {
    if (res.code === 400) {
      verifyToken = '';
      if (turnstileId) window.turnstile.reset(turnstileId);
      else nextTick(() => { turnstileId = window.turnstile.render('.add-email-turnstile'); });
      verifyShow.value = true;
    }
    addLoading.value = false;
  });
}
</script>

<style>
path[fill="#ffdda1"] { fill: #ffdd7d; }
</style>
<style>
.add-account-dialog.el-dialog { width:min(400px, calc(100vw - 40px)) !important; margin-inline:auto !important; }
.folder-submenu-trigger .submenu-arrow { margin-left:auto; color:var(--el-text-color-placeholder); }
.account-folder-submenu-panel {
  position:fixed;
  z-index:5000;
  width:190px;
  max-height:min(50vh,320px);
  overflow:auto;
  padding:5px;
  border:1px solid var(--el-border-color-light);
  border-radius:6px;
  background:var(--el-bg-color-overlay);
  box-shadow:var(--el-box-shadow-light);
}
.folder-submenu-option {
  display:flex;
  align-items:center;
  gap:8px;
  width:100%;
  min-height:32px;
  padding:0 9px;
  border:0;
  border-radius:4px;
  color:var(--el-text-color-regular);
  background:transparent;
  font:inherit;
  text-align:left;
  cursor:pointer;
}
.folder-submenu-option:hover,.folder-submenu-option:focus-visible {
  color:var(--el-dropdown-menuItem-hover-color);
  background:var(--el-dropdown-menuItem-hover-fill);
  outline:none;
}
.folder-submenu-option svg { flex:0 0 18px; }
.folder-submenu-option span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
@media (pointer:coarse) {
  .account-folder-submenu-panel { max-height:40vh; }
}
</style>
<style scoped lang="scss">
.account-box {
  border-right: 1px solid var(--el-border-color-lighter) !important;
  background-color: var(--el-bg-color);
  height: 100%;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.head-opt {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 42px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  padding: 3px 10px;
  flex-shrink: 0;

  .search-input {
    flex: 1;
    min-width: 0;
    height: 34px;
    :deep(.el-input__wrapper) {
      min-height: 34px;
      padding: 0 9px;
      box-shadow: none !important;
      background: var(--base-fill);
      border-radius: var(--xi-radius-sm);
      transition: none;
      &:hover, &.is-focus {
        background: var(--base-fill);
        box-shadow: none !important;
      }
    }
    :deep(.el-input__inner) {
      font-size: 13px;
    }
    :deep(.el-input__prefix-inner) { color: var(--el-text-color-secondary); }
  }
}

.scrollbar {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  :deep(.el-scrollbar__wrap) { overscroll-behavior-y: contain; }
}

.account-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 8px;
  height: 32px;
  cursor: pointer;
  border-radius: var(--xi-radius-sm);
  margin: 1px 6px;
  transition: all 0.15s ease;
  gap: 4px;

  &:hover {
    background: var(--base-fill);
    .row-actions { opacity: 1; }
  }

  &.row-active {
    background: var(--el-color-primary-light-9);
    .row-email { font-weight: 600; color: var(--el-color-primary); }
    .row-actions { opacity: 1; }
  }

  .row-left {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    flex: 1;

    .row-icon {
      flex: 0 0 26px;
      width: 26px;
      height: 26px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
      border: 0;
      border-radius: 4px;
      background: transparent;
      color: inherit;
      flex-shrink: 0;
      transition: background 0.15s;
      &:focus-visible { outline: 2px solid var(--el-color-primary-light-5); outline-offset: 1px; }
      &:hover { background: var(--el-fill-color); }
      .icon-inbox { color: #f59e0b; }
    }

    .row-email {
      display: block;
      font-size: 12.5px;
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      color: var(--el-text-color-regular);
      line-height: 1.5;
      padding-block: 1px;

      .row-email-track { display: block; width: 100%; overflow: hidden; }
      .row-email-copy {
        display: block;
        width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .row-email-copy[aria-hidden="true"] { display: none; }
      &.is-overflowing .row-email-track {
        display: inline-flex;
        width: max-content;
        animation: mailbox-address-marquee var(--email-marquee-duration, 5s) linear infinite;
      }
      &.is-overflowing .row-email-copy {
        display: block;
        width: auto;
        overflow: visible;
        text-overflow: clip;
        flex: none;
        padding-right: 24px;
      }
    }

    .pin-flag {
      flex-shrink: 0;
      color: var(--el-color-primary);
      opacity: 0.7;
    }
  }

  .row-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
    opacity: 0;
    transition: opacity 0.15s;

    &:focus-within { opacity: 1; }
  }

  &:focus-within .row-actions { opacity: 1; }

  @media (pointer: coarse) {
    min-height: 38px;
    .row-icon { flex-basis: 32px; width: 32px; height: 32px; }
    .row-actions { opacity: 1; }
  }
}

.dark .account-row .row-actions .xi-icon-button {
  &:hover, &:focus-visible { background: rgb(255 255 255 / 4%); }
  @media (hover: none) {
    &:hover:not(:focus-visible) { background: transparent; }
  }
}

@keyframes mailbox-address-marquee {
  to { transform: translateX(-50%); }
}

@media (prefers-reduced-motion: reduce) {
  .row-email.is-overflowing .row-email-track { animation: none; }
}

@media (max-width: 767px) {
  .head-opt { min-height: 44px; gap: 6px; padding: 3px 8px; }
  .head-opt .search-input { height: 34px; }
  .head-opt .search-input :deep(.el-input__wrapper) { min-height: 34px; }
  .account-row { min-height: 38px; }
}

.skeleton-row {
  height: 34px;
  display: flex;
  align-items: center;
  margin: 1px 6px;
}

.row-menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  line-height: 1;

  svg {
    flex: 0 0 18px;
    width: 18px;
    height: 18px;
  }
}

.foot-tip {
  text-align: center;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
  padding: 8px 0 6px;
}

.empty-search {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 24px 0;
  color: var(--el-text-color-placeholder);
  font-size: 12px;
}

.empty {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 20px 0;
}

.btn {
  width: 100%;
}

.container {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.add-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-bottom: 4px;
}

.add-field {
  display: flex;
  flex-direction: column;
  gap: 6px;

  .field-label {
    font-size: 12px;
    color: var(--el-text-color-secondary);
    font-weight: 500;
  }
}

.rand-icon {
  cursor: pointer;
  color: var(--el-text-color-placeholder);
  transition: color 0.15s;
  &:hover { color: var(--el-color-primary); }
}

.email-preview {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 6px 10px;
  background: var(--el-fill-color-light);
  border-radius: var(--el-border-radius-base);
  font-size: 12.5px;
  color: var(--el-color-primary);
  font-family: monospace;
  border: 1px solid var(--el-border-color-lighter);
  width: 100%;
  text-align: left;
  cursor: pointer;

  &:hover { border-color: var(--el-color-primary-light-5); background: var(--el-color-primary-light-9); }
  &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
  > svg { flex-shrink: 0; }

  .email-preview-text {
    flex: 1;
    min-width: 0;
    word-break: break-all;
  }

  .email-preview-copy {
    flex-shrink: 0;
    cursor: pointer;
    color: var(--el-text-color-secondary);
    transition: color 0.15s;

    &:hover { color: var(--el-color-primary); }
  }
}

:deep(.el-dialog) {
  width: 400px !important;
  @media (max-width: 440px) {
    width: calc(100% - 40px) !important;
    margin-right: 20px !important;
    margin-left: 20px !important;
  }
}


.add-email-turnstile { margin-top: 15px; }
.turnstile-show { opacity: 1; }
.turnstile-hide {
  opacity: 0;
  pointer-events: none;
  position: fixed;
}
</style>

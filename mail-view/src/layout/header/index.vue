<template>
  <div class="header" :class="{ 'not-send': !hasPerm('email:send'), 'is-navigation-shell': !hasAsideNav, 'is-embedded': embedded }">
    <div v-if="!embedded" class="header-left">
      <hanburger v-if="hasAsideNav" @click="changeAside" />
      <span class="breadcrumb-item">{{ $t(route.meta.title) }}</span>
    </div>

    <button v-perm="'email:send'" type="button" class="compose-btn" :aria-label="$t('composeMail')" :title="$t('composeMail')" @click="openSend">
      <Icon class="compose-icon" icon="mingcute:edit-2-line" width="18" height="18" aria-hidden="true" />
      <span v-if="embedded" class="compose-label">{{ $t('composeMail') }}</span>
    </button>

    <div class="toolbar">
      <LanguageSwitcher />

      <button v-if="uiStore.dark" class="tool-btn" @click="openDark($event)" aria-label="Light mode">
        <Icon icon="mingcute:sun-fill" width="18" height="18" />
      </button>
      <button v-else class="tool-btn" @click="openDark($event)" aria-label="Dark mode">
        <Icon icon="mingcute:moon-line" width="17" height="17" />
      </button>

      <button class="tool-btn notice-trigger" @click="openNotice" :aria-label="$t(uiStore.noticeUnread ? 'noticeUnread' : 'noticeTitle')"
              :title="$t(uiStore.noticeUnread ? 'noticeUnread' : 'noticeTitle')">
        <Icon icon="mingcute:notification-line" width="18" height="18" />
        <span v-if="uiStore.noticeUnread" class="notice-dot" aria-hidden="true"></span>
      </button>

      <el-dropdown ref="userinfoRef" @visible-change="e => userInfoShow = e" popper-class="detail-dropdown"
                   placement="bottom-end" :popper-options="rightEdgePopper" max-height="calc(100dvh - 80px)">
        <button type="button" class="avatar-btn" :aria-label="$t('accountMenu')" @click="userInfoHide">
          <div class="avatar-circle">
            <UserAvatar :seed="avatarSeed" :size="32" />
          </div>
          <Icon class="chevron" icon="mingcute:down-small-fill" width="16" height="16" />
        </button>
        <template #dropdown>
          <el-dropdown-menu class="user-dropdown-menu">
            <div class="user-panel">
            <div class="panel-avatar">
              <UserAvatar :seed="avatarSeed" :size="48" />
              <button type="button" class="avatar-shuffle" :aria-label="$t('avatarShuffle')" :title="$t('avatarShuffleHint')" @click.stop="shuffleAvatar"><Icon icon="mingcute:refresh-2-line" width="13" height="13" /></button>
            </div>
            <div class="panel-name">{{ userStore.user.name }}</div>
            <el-tooltip v-if="userStore.user.displayId" :content="$t('displayId')" placement="top" popper-class="account-field-tooltip" :show-after="200" :enterable="false" :trigger-keys="[]">
              <div class="panel-id" @click="copyEmail(userStore.user.displayId)">
                {{ userStore.user.displayId }}
                <Icon icon="mingcute:copy-2-line" width="11" height="11" class="panel-id-copy" />
              </div>
            </el-tooltip>
            <el-tooltip :content="$t('loginEmail')" placement="top" popper-class="account-field-tooltip" :show-after="200" :enterable="false" :trigger-keys="[]">
              <div class="panel-email" @click="copyEmail(userStore.user.email)">
                {{ userStore.user.email }}
              </div>
            </el-tooltip>
            <div class="panel-role">
              <el-tag size="small" effect="plain">{{ userStore.user.role.name }}</el-tag>
            </div>
            <div class="panel-stats">
              <div class="stat-row">
                <span class="stat-label">{{ $t('sendCount') }}</span>
                <span class="stat-value">
                  <span v-if="sendCount" style="margin-right: 4px">{{ sendCount }}</span>
                  <el-tag size="small">{{ sendType }}</el-tag>
                </span>
              </div>
              <div class="stat-row">
                <span class="stat-label">{{ $t('accountCount') }}</span>
                <span class="stat-value">
                  <el-tag size="small" v-if="settingStore.settings.manyEmail || settingStore.settings.addEmail">{{ $t('disabled') }}</el-tag>
                  <span v-else-if="accountCount && hasPerm('account:add')">{{ $t('totalUserAccount', {msg: accountCount}) }}</span>
                  <el-tag size="small" v-else-if="!accountCount && hasPerm('account:add')">{{ $t('unlimited') }}</el-tag>
                  <el-tag size="small" v-else-if="!hasPerm('account:add')">{{ $t('unauthorized') }}</el-tag>
                </span>
              </div>
            </div>
            <div class="panel-logout">
              <el-button type="primary" size="small" :loading="logoutLoading" @click="clickLogout" style="width: 100%;">
                {{ $t('logOut') }}
              </el-button>
            </div>
            </div>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </div>
</template>

<script setup>
import router from "@/router";
import hanburger from '@/components/hamburger/index.vue'
import {logout} from "@/request/login.js";
import {Icon} from "@iconify/vue";
import {rightEdgePopper} from '@/config/toolbar-popper.js'
import {useUiStore} from "@/store/ui.js";
import {useUserStore} from "@/store/user.js";
import {useEmailStore} from '@/store/email.js';
import {useAccountStore} from '@/store/account.js';
import {useWriterStore} from '@/store/writer.js';
import {useRoute} from "vue-router";
import {computed, ref} from "vue";
import UserAvatar from '@/components/UserAvatar.vue';
import {useAvatarPreference} from '@/composables/useAvatarPreference.js';
import {useSettingStore} from "@/store/setting.js";
import {hasPerm} from "@/perm/perm.js"
import {useI18n} from "vue-i18n";
import LanguageSwitcher from '@/components/LanguageSwitcher.vue';
import {useServerStore} from "@/store/server.js"

defineProps({ embedded: { type: Boolean, default: false } })

const {t} = useI18n();
const route = useRoute();
const settingStore = useSettingStore();
const serverStore = useServerStore();
const userStore = useUserStore();
const { seed: avatarSeed, shuffle: shuffleAvatar } = useAvatarPreference();
const uiStore = useUiStore();
const logoutLoading = ref(false)
const userInfoShow = ref(false)
const userinfoRef = ref({})
const hasAsideNav = computed(() => ['default', 'compact'].includes(settingStore.settings?.layoutMode || 'default'))

const accountCount = computed(() => userStore.user.role.accountCount)

const sendType = computed(() => {
  if (settingStore.settings.send === 1) return t('disabled')
  if (!hasPerm('email:send')) return t('unauthorized')
  if (userStore.user.role.sendType === 'ban') return t('sendBanned')
  if (userStore.user.role.sendType === 'internal') return t('sendInternal')
  if (!userStore.user.role.sendCount) return t('unlimited')
  if (userStore.user.role.sendType === 'day') return t('daily')
  if (userStore.user.role.sendType === 'count') return t('total')
})

const sendCount = computed(() => {
  if (!hasPerm('email:send')) return null
  if (userStore.user.role.sendType === 'ban') return null
  if (userStore.user.role.sendType === 'internal') return null
  if (!userStore.user.role.sendCount) return null
  if (settingStore.settings.send === 1) return null
  return userStore.user.sendCount + '/' + userStore.user.role.sendCount
})

function userInfoHide(e) {
  if (userInfoShow.value) userinfoRef.value.handleClose()
  else userinfoRef.value.handleOpen()
}

async function copyEmail(email) {
  try {
    await navigator.clipboard.writeText(email);
    ElMessage({ message: t('copySuccessMsg'), type: 'success', plain: true })
  } catch (err) {
    ElMessage({ message: t('copyFailMsg'), type: 'error', plain: true })
  }
}

function openNotice() { uiStore.showNotice() }

function openDark(e) {
  const nextIsDark = !uiStore.dark
  const root = document.documentElement

  if (!document.startViewTransition) {
    switchDark(nextIsDark, root);
    return
  }

  const x = e.clientX
  const y = e.clientY
  const maxX = Math.max(x, window.innerWidth - x)
  const maxY = Math.max(y, window.innerHeight - y)
  const endRadius = Math.hypot(maxX, maxY)

  root.setAttribute('data-theme-to', nextIsDark ? 'dark' : 'light')
  root.style.setProperty('--vt-x', `${x}px`)
  root.style.setProperty('--vt-y', `${y}px`)
  root.style.setProperty('--vt-end-radius', `${endRadius + 10}px`)

  const transition = document.startViewTransition(() => {
    switchDark(nextIsDark, root);
  })

  transition.finished.finally(() => {
    root.removeAttribute('data-theme-to')
  })
}

function switchDark(nextIsDark, root) {
  root.setAttribute('class', nextIsDark ? 'dark' : '')
  const metaTag = document.getElementById('theme-color-meta');
  const isMobile = !window.matchMedia("(pointer: fine) and (hover: hover)").matches;
  metaTag.setAttribute('content', nextIsDark ? (isMobile ? '#141414' : '#000000') : (isMobile ? '#FFFFFF' : '#F1F1F1'));
  uiStore.dark = nextIsDark
}

function openSend() { uiStore.writerRef.open() }
function changeAside() { uiStore.asideShow = !uiStore.asideShow }

function clickLogout() {
  logoutLoading.value = true
  logout().then(() => {
    serverStore.clearToken(serverStore.activeServerId)
    useEmailStore().$reset(); useAccountStore().$reset(); useWriterStore().$reset(); userStore.$reset();
    localStorage.removeItem('email'); localStorage.removeItem('writer');
    sessionStorage.removeItem('xi-mail:oauth:state');
    window.location.replace('/login');
  }).finally(() => {
    logoutLoading.value = false
  })
}

</script>

<style>
.detail-dropdown {
  color: var(--el-text-color-primary) !important;
  background: var(--el-bg-color) !important;
}
.detail-dropdown .el-dropdown-menu {
  background: var(--el-bg-color) !important;
  border: 1px solid var(--el-border-color-lighter) !important;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12) !important;
  padding: 0 !important;
}
.user-dropdown-menu {
  background: var(--el-bg-color) !important;
  padding: 0 !important;
  border: none !important;
}
.user-dropdown-menu .user-panel {
  background: var(--el-bg-color) !important;
  color: var(--el-text-color-primary) !important;
}
</style>

<style lang="scss" scoped>
/* ══════════════════════════════════════════════════════════════════════════════
   Header: Eastern Aesthetic / 东方美学顶栏
   ──────────────────────────────────────────────────────────────────────────────
   - Clean, minimal design with generous whitespace
   - Refined interactions and subtle transitions
   - Jade-accent compose button
   ══════════════════════════════════════════════════════════════════════════════ */
:deep(.el-popper.is-pure) {
  border-radius: var(--xi-radius);
  box-shadow: var(--xi-shadow-lg);
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
}

:deep(.el-dropdown__popper) {
  background: var(--el-bg-color) !important;
}

:deep(.el-dropdown__popper .el-dropdown-menu) {
  background: var(--el-bg-color) !important;
}

.header {
  display: flex;
  align-items: center;
  height: 100%;
  gap: 12px;
  padding: 0 8px 0 0;
}

.header.not-send .compose-btn {
  display: none;
}

.header.is-navigation-shell {
  padding-left: 18px;
}

.header.is-embedded {
  padding: 0 12px 0 8px;
  gap: 6px;
}

.header-left {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.breadcrumb-item {
  display: flex;
  align-items: center;
  min-height: 36px;
  line-height: 20px;
  font-weight: 600;
  font-size: 15px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  letter-spacing: -0.01em;
}

.compose-btn {
  width: 32px;
  height: 32px;
  border-radius: var(--xi-radius);
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--el-color-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.15s ease;
  flex-shrink: 0;

  &:hover {
    background: var(--el-fill-color-light);
  }

  &:active {
    background: var(--el-color-primary-light-9);
  }
  &:focus-visible { outline: 2px solid var(--el-color-primary-light-5); outline-offset: 3px; }
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}

.is-embedded .toolbar { gap: 2px; }

.is-embedded .avatar-btn { margin-left: 2px; }

.tool-btn {
  width: 36px;
  height: 36px;
  border-radius: var(--xi-radius);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  background: transparent;
  border: none;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);

  &:hover {
    background: var(--base-fill);
    color: var(--el-color-primary);
  }
}

.notice-trigger { position:relative; }
.notice-dot {
  position:absolute; top:calc(50% - 11px); left:calc(50% + 4px);
  width:7px; height:7px; border-radius:50%; background:#ef4444;
  box-shadow:0 0 0 1.5px var(--el-bg-color); pointer-events:none;
}
.lang-btn {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.3px;
}

.lang-label {
  font-size: 12px;
  font-weight: 700;
  font-family: inherit;
  line-height: 1;
  letter-spacing: 0.4px;
}

.avatar-btn {
  display: flex;
  align-items: center;
  gap: 3px;
  cursor: pointer;
  padding: 3px;
  border-radius: var(--xi-radius);
  border: none;
  background: transparent;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  margin-left: 6px;

  &:hover {
    background: var(--base-fill);
  }
}

.avatar-circle {
  width: 32px;
  height: 32px;
  border-radius: var(--xi-radius);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.chevron {
  color: var(--el-text-color-placeholder);
  margin-right: 4px;
  transition: transform 0.2s ease;
}

/* ── User panel ── */
.user-panel {
  width: 260px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
}

.panel-avatar {
  position: relative;
  width: 48px;
  height: 48px;
  border-radius: var(--xi-radius-lg);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 6px;
}
.avatar-shuffle { position:absolute; right:-6px; bottom:-4px; display:flex; align-items:center; justify-content:center; width:22px; height:22px; padding:0; border:1px solid var(--el-border-color-light); border-radius:50%; background:var(--el-bg-color-overlay); color:var(--el-text-color-secondary); cursor:pointer; }
.avatar-shuffle:hover { color:var(--el-color-primary); border-color:var(--el-color-primary); }
.avatar-shuffle:focus-visible { outline:2px solid var(--el-color-primary); outline-offset:2px; }

.panel-name {
  font-weight: 600;
  font-size: 15px;
  max-width: 220px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  text-align: center;
  letter-spacing: -0.01em;
}

.panel-email {
  font-size: 13px;
  color: var(--regular-text-color);
  cursor: pointer;
  max-width: 220px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  transition: color 0.2s ease;
  padding: 2px 8px;
  border-radius: var(--xi-radius-sm);

  &:hover {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }
}

.panel-id {
  position: relative;
  display: flex;
  align-items: center;
  font-size: 13px;
  line-height: 1.5;
  color: var(--regular-text-color);
  margin-top: 4px;
  margin-bottom: 2px;
  cursor: pointer;
  transition: color 0.15s ease;

  .panel-id-copy { position: absolute; inset-inline-start: calc(100% + 5px); opacity: 0; transition: opacity 0.15s ease; }

  &:hover {
    color: var(--el-color-primary);
    .panel-id-copy { opacity: 1; }
  }
}

:global(.account-field-tooltip) {
  pointer-events: none;
}

.panel-role {
  margin-top: 8px;
}

.panel-stats {
  width: 100%;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--el-border-color-lighter);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.stat-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
}

.stat-label {
  color: var(--regular-text-color);
}

.stat-value {
  display: flex;
  align-items: center;
}

.panel-logout {
  width: 100%;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.el-tooltip__trigger:first-child:focus-visible {
  outline: unset;
}
</style>


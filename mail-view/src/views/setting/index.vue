<template>
  <div class="box">
    <div class="settings-layout">
      <div class="settings-column">
        <div class="container profile-container">
          <div class="title"><Icon icon="mingcute:idcard-line" width="18" height="18" />{{$t('profile')}}</div>
          <div class="profile-layout">
            <div class="profile-identity">
              <div class="setting-avatar">
                <UserAvatar :seed="avatarSeed" :size="58" />
                <button type="button" class="avatar-shuffle" :aria-label="$t('avatarShuffle')" :title="$t('avatarShuffleHint')" @click="shuffleAvatar"><Icon icon="mingcute:refresh-2-line" width="14" height="14" /></button>
              </div>
              <div class="profile-name">
                <span v-if="setNameShow" class="edit-name-input">
                  <el-input v-model="accountName" :aria-label="$t('senderName')" :placeholder="$t('senderNamePlaceholder')" :maxlength="80" clearable @keyup.enter="setName" />
                  <el-button link type="primary" :loading="setNameLoading" @click="setName">{{$t('save')}}</el-button>
                </span>
                <span v-else class="user-name">
                  <strong>{{ userStore.user.name || userStore.user.email }}</strong>
                  <button v-if="userStore.user.account?.accountId" type="button" class="edit-name" @click="showSetName">{{$t('change')}}</button>
                </span>
                <p v-if="userStore.user.account?.accountId" class="sender-name-hint">{{$t('senderNameHint')}}</p>
              </div>
              <el-tooltip :content="$t('clickToCopy')" placement="top" :show-after="200" :trigger-keys="[]">
                <button type="button" class="profile-email copyable" @click="copyText(userStore.user.email)">
                  {{ userStore.user.email }}
                  <Icon icon="mingcute:copy-2-line" width="13" height="13" class="copy-icon" />
                </button>
              </el-tooltip>
            </div>
            <div class="profile-details">
              <div class="item">
                <div>{{$t('displayId')}}</div>
                <div>
                  <el-tooltip v-if="userStore.user.displayId" :content="$t('clickToCopy')" placement="top" :show-after="200" :trigger-keys="[]">
                    <button type="button" class="display-id-value copyable" @click="copyText(userStore.user.displayId)">
                      {{ userStore.user.displayId }}
                      <Icon icon="mingcute:copy-2-line" width="13" height="13" class="copy-icon" />
                    </button>
                  </el-tooltip>
                  <span v-else>–</span>
                </div>
              </div>
              <div class="item">
                <div>{{$t('password')}}</div>
                <div><el-button type="primary" @click="pwdShow = true">{{$t('changePwdBtn')}}</el-button></div>
              </div>
            </div>
          </div>
        </div>
        <div class="del-email" v-perm="'my:delete'">
          <div class="delete-copy">
            <div class="title">{{$t('deleteUser')}}</div>
            <p>{{$t('delAccountMsg')}}</p>
          </div>
          <el-button type="danger" plain @click="deleteConfirm">{{$t('deleteUserBtn')}}</el-button>
        </div>
      </div>
      <div class="settings-column">
        <TwoFactorSettings />
        <div class="container oauth-connections" v-if="showOAuthAccounts">
          <div class="title"><Icon icon="mingcute:key-2-line" width="18" height="18" />{{ $t('oauthAccounts') }}</div>
          <p class="oauth-description">{{ $t('oauthAccountsNote') }}</p>
          <div v-if="oauthLoading" class="oauth-description">{{ $t('oauthLoadingText') }}</div>
          <div v-for="provider in enabledOAuthProviders" :key="provider.provider" class="oauth-connection-row">
            <span class="oauth-logo"><img v-if="providerLogo(provider.provider)" :src="providerLogo(provider.provider)" :alt="provider.name" width="28" height="28" /><Icon v-else icon="mingcute:key-2-line" width="22" height="22" /></span>
            <div><strong>{{ provider.name }}</strong><small>{{ provider.binding ? provider.binding.displayName || $t('oauthBound') : $t('oauthUnbound') }}</small></div>
            <el-button v-if="provider.binding" size="small" :loading="oauthBusy === provider.provider" @click="unbindProvider(provider)">{{ $t('oauthUnbind') }}</el-button>
            <el-button v-else size="small" type="primary" plain :loading="oauthBusy === provider.provider" @click="bindProvider(provider)">{{ $t('oauthBind') }}</el-button>
          </div>
          <el-button v-if="oauthLoadFailed" size="small" @click="loadOAuth">{{ $t('oauthRetry') }}</el-button>
        </div>
      </div>
    </div>
    <el-dialog v-model="pwdShow" :title="$t('changePassword')" width="340">
      <div class="update-pwd">
        <el-input type="password" :placeholder="$t('oldPassword')" v-model="form.oldPwd" autocomplete="off"/>
        <el-input type="password" :placeholder="$t('newPassword')" v-model="form.password" autocomplete="off"/>
        <PasswordRequirements :value="form.password"/>
        <el-input type="password" :placeholder="$t('confirmPassword')" v-model="form.newPwd" autocomplete="off"/>
        <el-button type="primary" :loading="setPwdLoading" @click="submitPwd">{{$t('save')}}</el-button>
      </div>
    </el-dialog>
  </div>
</template>
<script setup>
import {computed, reactive, ref, defineOptions, onMounted} from 'vue'
import {Icon} from "@iconify/vue";
import UserAvatar from '@/components/UserAvatar.vue';
import {useAvatarPreference} from '@/composables/useAvatarPreference.js';
import {resetPassword, userDelete} from "@/request/my.js";
import {isStrongPassword} from '@/utils/password.js';
import PasswordRequirements from '@/components/PasswordRequirements.vue';
import TwoFactorSettings from '@/components/TwoFactorSettings.vue';
import {useUserStore} from "@/store/user.js";
import router from "@/router/index.js";
import {accountSetName} from "@/request/account.js";
import {useAccountStore} from "@/store/account.js";
import {useI18n} from "vue-i18n";
import {useServerStore} from "@/store/server.js";
import {oauthBindings, oauthUnbind} from '@/request/ouath.js';
import {startOAuth} from '@/utils/oauth.js';
import {OAUTH_PROVIDERS} from '@/config/oauth-providers.js';
import {hasPerm} from '@/perm/perm.js';

const { t } = useI18n()
const accountStore = useAccountStore()
const userStore = useUserStore();
const serverStore = useServerStore();
const { seed: avatarSeed, shuffle: shuffleAvatar } = useAvatarPreference();
const setPwdLoading = ref(false)
const setNameShow = ref(false)
const setNameLoading = ref(false)
const accountName = ref(null)
const providerLogo = id => OAUTH_PROVIDERS.find(provider => provider.id === id)?.logo
const oauthProviders = ref([])
const oauthLoading = ref(false)
const oauthBusy = ref('')
const oauthLoadFailed = ref(false)
const enabledOAuthProviders = computed(() => oauthProviders.value.filter(provider => provider.enabled))
const showOAuthAccounts = computed(() => hasPerm('oauth:manage') && (oauthLoading.value || oauthLoadFailed.value || enabledOAuthProviders.value.length > 0))
async function loadOAuth() {
  oauthLoading.value = true; oauthLoadFailed.value = false
  try { oauthProviders.value = await oauthBindings() }
  catch { oauthLoadFailed.value = true }
  finally { oauthLoading.value = false }
}
onMounted(() => { if (hasPerm('oauth:manage')) loadOAuth() })
async function bindProvider(provider) {
  oauthBusy.value = provider.provider
  try { await startOAuth(provider.provider, 'bind') }
  catch { /* The request interceptor displays the error. */ }
  finally { oauthBusy.value = '' }
}
async function unbindProvider(provider) {
  try { await ElMessageBox.confirm(t('oauthUnbindConfirm'), { confirmButtonText: t('confirm'), cancelButtonText: t('cancel'), type: 'warning' }) }
  catch { return }
  oauthBusy.value = provider.provider
  try { await oauthUnbind(provider.provider); await loadOAuth(); ElMessage.success(t('oauthUnboundSuccess')) }
  catch { /* The request interceptor displays the error. */ }
  finally { oauthBusy.value = '' }
}

defineOptions({
  name: 'setting'
})

async function copyText(text) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    ElMessage({ message: t('copySuccessMsg'), type: 'success', plain: true })
  } catch (err) {
    ElMessage({ message: t('copyFailMsg'), type: 'error', plain: true })
  }
}

function showSetName() {
  accountName.value = userStore.user.name || ''
  setNameShow.value = true
}

function setName() {
  if (setNameLoading.value) return
  const name = accountName.value.trim()
  if (!name) {
    ElMessage({message: t('emptyUserNameMsg'), type: 'error', plain: true})
    return
  }
  if (name === userStore.user.name) {
    setNameShow.value = false
    return
  }
  setNameLoading.value = true
  accountSetName(userStore.user.account.accountId,name).then(saved => {
    userStore.user.name = saved.name
    userStore.user.account.name = saved.name
    if (accountStore.currentAccount.accountId === userStore.user.account.accountId) {
      accountStore.currentAccount.name = saved.name
    }
    setNameShow.value = false
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    })

    accountStore.changeUserAccountName = saved.name

  }).catch(() => {}).finally(() => { setNameLoading.value = false })
}

const pwdShow = ref(false)
const form = reactive({
  oldPwd: '',
  password: '',
  newPwd: '',
})

const deleteConfirm = () => {
  ElMessageBox.confirm(t('delAccountConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    userDelete().then(() => {
      serverStore.clearToken(serverStore.activeServerId);
      router.replace('/login');
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true,
      })
    })
  })
}


function submitPwd() {

  if (!form.oldPwd) {
    ElMessage({
      message: t('emptyOldPwdMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!form.password) {
    ElMessage({
      message: t('emptyPwdMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!isStrongPassword(form.password)) {
    ElMessage({
      message: t('pwdWeakMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (form.password !== form.newPwd) {
    ElMessage({
      message: t('confirmPwdFailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  setPwdLoading.value = true
  resetPassword(form.password, form.oldPwd).then(() => {
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    })
    pwdShow.value = false
    setPwdLoading.value = false
    form.oldPwd = ''
    form.password = ''
    form.newPwd = ''
  }).catch(() => {
    setPwdLoading.value = false
  })

}

</script>
<style scoped lang="scss">
.sender-name-hint {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.box {
  width: 100%; max-width: 1180px; margin: 0 auto; padding: 24px;
  .title { display: flex; align-items: center; gap: 9px; font-size: 16px; font-weight: 600; letter-spacing: -.01em; }
  .title > svg { color: var(--el-text-color-secondary); }
  .container { min-width: 0; padding: 18px; border: 1px solid var(--el-border-color-lighter); border-radius: 12px; background: var(--el-bg-color); font-size: 13px; display: grid; align-content: start; gap: 14px; }
  .profile-layout { display:grid; gap:14px; }
  .profile-identity { min-width:0; display:grid; grid-template-columns:64px minmax(0,1fr); align-items:center; column-gap:22px; padding-bottom:14px; border-bottom:1px solid var(--el-border-color-lighter); }
  .setting-avatar { position:relative; grid-row:1 / span 2; width:64px; height:64px; display:grid; place-items:center; }
  .setting-avatar :deep(.user-avatar) { border-radius:50%; }
  .avatar-shuffle { position:absolute; right:0; bottom:0; display:grid; place-items:center; width:24px; height:24px; padding:0; border:1px solid var(--el-border-color-light); border-radius:50%; background:var(--el-bg-color-overlay); color:var(--el-text-color-secondary); cursor:pointer; transition:color .15s,border-color .15s,background .15s; }
  .avatar-shuffle:hover { color:var(--el-color-primary); border-color:var(--el-color-primary); background:var(--el-color-primary-light-9); }
  .avatar-shuffle:focus-visible { outline:2px solid var(--el-color-primary); outline-offset:2px; }
  .profile-name { min-width:0; align-self:end; margin-bottom:4px; color:var(--el-text-color-primary); font-size:15px; line-height:1.4; }
  .profile-email { min-width:0; max-width:100%; justify-self:start; align-self:start; padding:0; border:0; background:transparent; color:var(--el-text-color-secondary); font-size:12px; line-height:1.5; text-align:left; cursor:pointer; }
  .profile-details { min-width:0; display:grid; gap:10px; }
  .profile-details .item { min-width:0; display:grid; grid-template-columns:72px minmax(0,1fr); align-items:center; gap:12px; min-height:28px;
    > div:first-child { color:var(--el-text-color-secondary); font-size:12px; }
    > div:last-child { min-width:0; }
  }
  .user-name { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .user-name > strong { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; font-weight:600; }
  .edit-name { color: var(--el-color-primary); cursor: pointer; font-weight: 500; white-space: nowrap; font-size: 12px; flex-shrink: 0; }
  .edit-name-input { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .edit-name-input .el-input { min-width: 0; flex: 1; }
  .display-id-value { padding:0; border:0; background:transparent; color:var(--regular-text-color); font:inherit; line-height:1.5; text-align:left; }
  .copyable { cursor: pointer; display: inline-flex; align-items: center; gap: 6px; max-width: 100%; overflow-wrap: anywhere;
    .copy-icon { opacity: 0; flex-shrink: 0; }
    &:hover { color: var(--el-color-primary); .copy-icon { opacity: 1; } }
  }
  .container.oauth-connections { gap: 8px; }
  .oauth-description { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.8; margin: 0; }
  .oauth-connection-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 6px 10px; border: 1px solid var(--el-border-color-lighter); border-radius: 9px; }
  .oauth-connection-row > div { flex: 1; min-width: 0; }
  .oauth-connection-row strong { display: block; font-size: 13px; line-height: 18px; font-weight: 500; }
  .oauth-connection-row small { display: block; font-size: 11px; line-height: 16px; color: var(--el-text-color-secondary); overflow-wrap: anywhere; }
  .oauth-logo { display: grid; place-items: center; width: 32px; height: 32px; background: var(--el-fill-color-light); border-radius: 8px; flex-shrink: 0; }
  .oauth-logo img { width: 24px; height: 24px; object-fit: contain; }
  .del-email { min-width: 0; padding: 16px 18px; border: 1px solid var(--el-border-color-lighter); border-radius: 12px; display: flex; align-items: center; justify-content: space-between; gap: 16px; background: var(--el-bg-color); }
  .del-email > .el-button { flex-shrink: 0; }
  .delete-copy p { font-size: 12px; color: var(--el-text-color-secondary); line-height: 1.6; margin: 6px 0 0; }
}
.settings-layout { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); align-items:start; gap:18px; }
.settings-column { min-width:0; display:flex; flex-direction:column; gap:18px; }
.settings-column :deep(.two-factor-settings) { min-width:0; border-radius:12px; padding:18px; }
.update-pwd { display: flex; flex-direction: column; gap: 15px; }
@media (max-width: 1023px) {
  .box { padding:16px; }
  .settings-layout { grid-template-columns:minmax(0,1fr); }
}
@media (max-width: 600px) {
  .settings-layout, .settings-column { gap:12px; }
  .settings-column :deep(.two-factor-settings) { padding:14px; }
  .box { padding:12px;
    .container { padding: 14px; }
    .profile-identity { column-gap:18px; }
    .del-email { padding:14px; flex-direction:column; align-items:flex-start; gap:12px; }
  }
}
</style>

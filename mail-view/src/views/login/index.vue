<template>
  <div :class="['login-page', 'template-' + loginTemplate]" v-loading="oauthLoading" :element-loading-text="$t('loadingIndicator')">
    <div v-if="loginTemplate === 'custom' && customBackgroundUrl" class="custom-background" :style="{ backgroundImage: `url(${JSON.stringify(customBackgroundUrl)})` }" aria-hidden="true"></div>
    <TwoFactorChallenge :challenge="twoFactorChallenge" @verified="finishTwoFactor" @cancel="twoFactorChallenge = ''" />
    <!-- Each scene has its own composition; authentication stays shared. -->
    <header v-if="loginTemplate === 'minimal'" class="minimal-masthead">
      <div class="minimal-brand">
        <BrandMark :size="25" />
        <span>{{ settingStore.settings.title }}</span>
      </div>
      <span class="minimal-edition">{{ $t('simpleAndFocused') }}</span>
    </header>

    <div class="card-wrapper" ref="sceneRoot" :class="{ 'is-revealing': revealing }">
      <template v-if="loginTemplate === 'editorial'">
        <header class="editorial-masthead">
          <BrandMark :size="30" />
          <h1>{{ settingStore.settings.title }}</h1>
          <time>{{ editionDate }}</time>
        </header>
        <div class="editorial-print scene-art" aria-hidden="true" v-html="press"></div>
      </template>
      <div v-else-if="loginTemplate === 'window'" class="night-sky scene-art" aria-hidden="true" v-html="harbour"></div>
      <div v-else-if="loginTemplate === 'grid'" class="grid-print scene-art" aria-hidden="true" v-html="composition"></div>
      <div v-else-if="loginTemplate === 'envelope'" class="envelope-pocket" aria-hidden="true">
        <div class="wax-seal"><BrandMark :size="27" /></div>
      </div>
      <template v-else-if="loginTemplate === 'passport'">
        <section class="passport-cover">
          <div class="passport-emblem"><BrandMark :size="34" /></div>
          <h1>{{ settingStore.settings.title }}</h1>
          <div class="passport-map" aria-hidden="true"></div>
        </section>
        <div class="passport-art scene-art" aria-hidden="true" v-html="transit"></div>
      </template>
      <section v-else-if="loginTemplate === 'verse'" class="verse-panel" :class="{ 'is-register': show !== 'login' }">
        <div class="verse-petals" aria-hidden="true"><i v-for="n in 10" :key="n"></i></div>
        <div class="scene-brand"><BrandMark :size="26" /><span>{{ settingStore.settings.title }}</span></div>
        <div v-if="settingStore.settings.register === 0" class="verse-greeting">
          <h1>{{ $t(show === 'login' ? 'noAccount' : 'hasAccount') }}</h1>
          <button type="button" @click="show = show === 'login' ? 'register' : 'login'">
            {{ $t(show === 'login' ? 'regSwitch' : 'loginSwitch') }}
          </button>
        </div>
      </section>
      <section v-else-if="loginTemplate === 'crew'" class="crew-panel">
        <div class="scene-brand"><BrandMark :size="28" /><span>{{ settingStore.settings.title }}</span></div>
        <MailCrew :privacy="showPwd || (show !== 'login' && showConfirmPwd)" />
      </section>
      <template v-else-if="loginTemplate === 'fatfish'">
        <div class="fish-panel" aria-hidden="true"
          :class="{ 'is-private': showPwd || (show !== 'login' && showConfirmPwd), 'is-busy': loginLoading || registerLoading || oauthLoading }">
          <span class="fish-wave"></span><span class="fish-look"></span>
          <span class="fish-hide"></span><span class="fish-rice"></span>
        </div>
        <FishCompanion />
      </template>
      <div ref="authCard" class="auth-card" :class="{ 'is-register': show !== 'login' }" v-motion :initial="{ opacity: 0, y: 24, scale: 0.98 }" :enter="{ opacity: 1, y: 0, scale: 1, transition: { duration: 400 } }">
        <div v-if="loginTemplate === 'envelope'" class="letter-postage scene-art" aria-hidden="true" v-html="postage"></div>
        <!-- Logo + Title -->
        <div class="card-header">
          <div class="logo-icon">
            <BrandMark :size="30" />
          </div>
          <h1 class="app-name">{{ settingStore.settings.title }}</h1>
        </div>

        <!-- Heading -->
        <div class="card-heading">
          <h2>{{ $t(show === 'login' ? 'authSignIn' : 'authCreate') }}</h2>
          <p>{{ show === 'login' ? $t('loginSubTitle') : $t('regSubTitle') }}</p>
        </div>

        <!-- Server selector (standalone mode with multiple servers) -->
        <div v-if="serverStore.isStandalone && serverStore.servers.length > 1" class="server-selector">
          <el-select v-model="activeServerSelect" size="default" @change="onServerChange">
            <el-option
              v-for="s in serverStore.servers"
              :key="s.id"
              :label="s.name"
              :value="s.id"
            />
          </el-select>
        </div>

        <!-- Tab switcher -->
        <div class="tab-bar" v-if="settingStore.settings.register === 0">
          <button :class="['tab', show === 'login' && 'active']" @click="show = 'login'">{{ $t('loginBtn') }}</button>
          <button :class="['tab', show !== 'login' && 'active']" @click="show = 'register'">{{ $t('regBtn') }}</button>
        </div>

        <!-- Forms -->
        <!-- LOGIN -->
        <div v-if="show === 'login'" key="login" class="fields login-fields">
          <div class="field field-email">
            <label for="login-email">{{ $t('emailAccount') }}</label>
            <div class="input-group" :class="{ 'has-suffix': showLoginSuffix }">
              <div class="input-main">
                <Icon class="input-icon" icon="mingcute:mail-line" width="16" height="16" />
                <input id="login-email" v-model="form.email" type="text" autocomplete="off"
                  :placeholder="(settingStore.settings.loginDomain === 0 && hasDomains) ? $t('loginAccountPlaceholder') : $t('emailAccount')" />
              </div>
              <div v-if="showLoginSuffix" class="input-suffix" @click.stop="openSelect">
                <span :title="suffix">{{ suffix }}</span>
                <Icon icon="mingcute:down-line" width="11" height="11" />
                <el-select v-if="show === 'login'" ref="mySelect" v-model="suffix" class="hidden-select" :popper-class="suffixPopperClass">
                  <el-option v-for="d in domainList" :key="d" :label="d" :value="d" />
                </el-select>
              </div>
            </div>
          </div>

          <div class="field field-password">
            <label for="login-password">{{ $t('password') }}</label>
            <div class="input-main standalone">
              <Icon class="input-icon" icon="mingcute:lock-line" width="16" height="16" />
              <input id="login-password" v-model="form.password" :type="showPwd ? 'text' : 'password'" autocomplete="off" :placeholder="$t('password')" />
              <button class="toggle-pwd" @click="showPwd = !showPwd" type="button" tabindex="-1">
                <Icon :icon="showPwd ? 'mingcute:eye-line' : 'mingcute:eye-close-line'" width="15" height="15" />
              </button>
            </div>
          </div>

          <div v-if="showLoginVerify">
            <div ref="loginVerifyHost"></div>
            <span v-if="loginVerifyError" class="err-text">{{ $t('verifyModuleFailed') }}</span>
          </div>
          <button class="primary-btn" @click="submit" :disabled="loginLoading">
            <Icon v-if="loginLoading" icon="mingcute:loading-fill" class="spin" width="16" height="16" />
            <span v-else>{{ $t('loginBtn') }}</span>
          </button>

          <template v-if="enabledOAuthProviders.length">
            <div class="divider"><span>{{ $t('orDivider') }}</span></div>
            <div class="social-providers" :style="{ '--provider-count': Math.min(enabledOAuthProviders.length, 3) }">
              <button v-for="provider in enabledOAuthProviders" :key="provider.id" class="social-btn" :aria-label="$t('oauthSignInWith', { provider: provider.name })" :disabled="oauthLoading" @click="providerLogin(provider.id)">
                <img :src="provider.logo" alt="" width="18" height="18" />
                <span>{{ provider.name }}</span>
              </button>
            </div>
          </template>
        </div>

        <!-- REGISTER -->
        <div v-else key="register" class="fields register-fields">
          <div class="field field-email">
            <label for="register-email">{{ $t('emailAccount') }}</label>
            <div class="input-group" :class="{ 'has-suffix': showRegisterSuffix }">
              <div class="input-main">
                <Icon class="input-icon" icon="mingcute:mail-line" width="16" height="16" />
                <input id="register-email" v-model="registerForm.email" type="text" autocomplete="off"
                  :placeholder="hasDomains ? 'username' : $t('emailAccount')" />
              </div>
              <div v-if="showRegisterSuffix" class="input-suffix" @click.stop="openSelect">
                <span :title="suffix">{{ suffix }}</span>
                <Icon icon="mingcute:down-line" width="11" height="11" />
                <el-select v-if="show !== 'login'" ref="mySelect" v-model="suffix" class="hidden-select" :popper-class="suffixPopperClass">
                  <el-option v-for="d in domainList" :key="d" :label="d" :value="d" />
                </el-select>
              </div>
            </div>
          </div>

          <div class="field field-password">
            <label for="register-password">{{ $t('password') }}</label>
            <div class="input-main standalone">
              <Icon class="input-icon" icon="mingcute:lock-line" width="16" height="16" />
              <input id="register-password" v-model="registerForm.password" :type="showPwd ? 'text' : 'password'" autocomplete="new-password" :placeholder="$t('pwdRuleHint')" :title="$t('pwdWeakMsg')" />
              <button class="toggle-pwd" @click="showPwd = !showPwd" type="button" tabindex="-1">
                <Icon :icon="showPwd ? 'mingcute:eye-line' : 'mingcute:eye-close-line'" width="15" height="15" />
              </button>
            </div>
          </div>

          <div class="field field-confirm">
            <label for="register-confirm">{{ $t('confirmPwd') }}</label>
            <div class="input-main standalone" :class="{ error: registerForm.confirmPassword && registerForm.password !== registerForm.confirmPassword }">
              <Icon class="input-icon" icon="mingcute:lock-check-line" width="16" height="16" />
              <input id="register-confirm" v-model="registerForm.confirmPassword" :type="showConfirmPwd ? 'text' : 'password'" autocomplete="off" :placeholder="$t('confirmPwd')" />
              <button class="toggle-pwd" @click="showConfirmPwd = !showConfirmPwd" type="button" tabindex="-1">
                <Icon :icon="showConfirmPwd ? 'mingcute:eye-line' : 'mingcute:eye-close-line'" width="15" height="15" />
              </button>
            </div>
          </div>

          <PasswordRequirements :value="registerForm.password" class="register-password-feedback"/>
          <div class="register-address-hint">{{ $t('registerAddressHint') }}</div>
          <div v-if="settingStore.settings.regKey === 0 || settingStore.settings.regKey === 2" class="field field-reg-key">
            <label for="register-code">{{ settingStore.settings.regKey === 0 ? $t('regKey') : $t('regKeyOptional') }}</label>
            <div class="input-main standalone">
              <Icon class="input-icon" icon="mingcute:key-2-line" width="16" height="16" />
              <input id="register-code" v-model="registerForm.code" type="text" autocomplete="off"
                :placeholder="settingStore.settings.regKey === 0 ? $t('regKey') : $t('regKeyOptional')" />
            </div>
            <div class="reg-key-tips">
              <span v-if="currentRegKeyHint" class="reg-key-hint">{{ currentRegKeyHint }}</span>
              <a v-if="settingStore.settings.regKeyLink" class="reg-key-link" :href="settingStore.settings.regKeyLink" target="_blank" rel="noopener noreferrer">
                <Icon icon="mingcute:external-link-line" width="13" height="13" />
                {{ $t('getRegKey') }}
              </a>
            </div>
          </div>

          <div v-show="verifyShow" class="register-turnstile"
            :data-sitekey="settingStore.settings.siteKey"
            data-callback="onTurnstileSuccess"
            data-error-callback="onTurnstileError"
            data-after-interactive-callback="loadAfter"
            data-before-interactive-callback="loadBefore">
            <span class="err-text" v-if="botJsError">{{ $t('verifyModuleFailed') }}</span>
          </div>

          <button class="primary-btn" @click="submitRegister" :disabled="registerLoading">
            <Icon v-if="registerLoading" icon="mingcute:loading-fill" class="spin" width="16" height="16" />
            <span v-else>{{ $t('regBtn') }}</span>
          </button>


        </div>
      </div>

      <!-- Footer below card -->
      <div class="page-footer" v-motion :initial="{ opacity: 0 }" :enter="{ opacity: 1, transition: { delay: 300 } }">
        <a href="https://github.com/PastKing/xi-mail" target="_blank">
          <Icon icon="mingcute:github-line" width="14" height="14" />
          <span>{{ $t('openSource') }}</span>
        </a>
      </div>
      <LanguageSwitcher floating />
    </div>


  </div>
</template>

<script setup>
import BrandMark from '@/components/BrandMark.vue';
import MailCrew from './templates/MailCrew.vue';
import FishCompanion from './templates/FishCompanion.vue';
// Only bundled artwork is inlined so individual parts can move independently.
import press from './templates/press.svg?raw';
import harbour from './templates/harbour.svg?raw';
import composition from './templates/composition.svg?raw';
import transit from './templates/transit.svg?raw';
import postage from './templates/postage.svg?raw';
import { useLoginScene } from './templates/use-login-scene.js';
import LanguageSwitcher from '@/components/LanguageSwitcher.vue';
import TwoFactorChallenge from '@/components/TwoFactorChallenge.vue';
import PasswordRequirements from '@/components/PasswordRequirements.vue';
import router from "@/router";
import {computed, nextTick, onBeforeUnmount, reactive, ref, watch} from "vue";
import {login, register} from "@/request/login.js";
import {isEmail} from "@/utils/verify-utils.js";
import {isStrongPassword} from '@/utils/password.js';
import {useSettingStore} from "@/store/setting.js";
import {useAccountStore} from "@/store/account.js";
import {useUserStore} from "@/store/user.js";
import {useUiStore} from "@/store/ui.js";
import {Icon} from "@iconify/vue";
import {loginUserInfo} from "@/request/my.js";
import {permsToRouter} from "@/perm/perm.js";
import {useI18n} from "vue-i18n";
import {activateLanguage,registrationHint} from '@/i18n/language.js';
import {startOAuth} from '@/utils/oauth.js';
import {OAUTH_PROVIDERS} from '@/config/oauth-providers.js';
import {useServerStore} from "@/store/server.js";
import {websiteConfig,clientConfig} from "@/request/setting.js";
import {normalizeLoginTemplate} from '@/config/login-templates.js';
import {loginBackgroundUrl} from '@/utils/convert.js';

const { t, locale } = useI18n();
const editionDate = computed(() => new Date().toLocaleDateString(locale.value, {
  year: 'numeric', month: 'short', day: 'numeric'
}));
const accountStore = useAccountStore();
const userStore = useUserStore();
const uiStore = useUiStore();
const settingStore = useSettingStore();
const serverStore = useServerStore();
const loginTemplate = computed(() => normalizeLoginTemplate(settingStore.settings?.loginTemplate));
const customBackgroundUrl = computed(() => loginBackgroundUrl(settingStore.settings?.background));
const currentRegKeyHint = computed(() => {
  const s = settingStore.settings;
  if (!s) return '';
  return registrationHint(s.regKeyHint || '');
});
const activeServerSelect = ref(serverStore.activeServerId);
function onServerChange(id) {
  serverStore.setActiveServer(id);
  websiteConfig().then(s => {
    settingStore.settings = s;
    settingStore.domainList = s.domainList;
    suffix.value = s.domainList?.[0] || '';
  }).catch(() => {});
}
const loginLoading = ref(false);
const oauthLoading = ref(false);
const enabledOAuthProviders = computed(() => OAUTH_PROVIDERS.filter(provider => settingStore.settings[provider.id + 'Switch']));
const show = ref('login');
const authCard = ref(null);
// Measure both real forms, never a transient empty card. A second click
// starts from the current interpolated height rather than the last target.
let resizing;
watch(show, async () => {
  const card = authCard.value;
  if (!card?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const before = card.querySelector('.fields').offsetHeight;
  resizing?.cancel();
  await nextTick();
  if (authCard.value !== card) return;
  const fields = card.querySelector('.fields');
  const after = fields.offsetHeight;
  if (before !== after) {
    resizing = fields.animate([{ height: before + 'px' }, { height: after + 'px' }],
      { duration: 240, easing: 'cubic-bezier(.22,.7,.3,1)' });
  }
});
onBeforeUnmount(() => resizing?.cancel());
const showPwd = ref(false);
const showConfirmPwd = ref(false);
const revealing = computed(() => showPwd.value || (show.value !== 'login' && showConfirmPwd.value));
const sceneRoot = useLoginScene(loginTemplate, show, revealing);

const form = reactive({ email: '', password: '' });
const twoFactorChallenge = ref('');
async function finishTwoFactor(token) { twoFactorChallenge.value = ''; await saveToken(token); }
const mySelect = ref();
const suffix = ref('');
const registerForm = reactive({ email: '', password: '', confirmPassword: '', code: null });
const domainList = computed(() => settingStore.domainList || []);
const hasDomains = computed(() => domainList.value.length > 0);
const showLoginSuffix = computed(() => settingStore.settings.loginDomain === 0 && hasDomains.value && !form.email.includes('@'));
const showRegisterSuffix = computed(() => hasDomains.value && !registerForm.email.includes('@'));
const suffixPopperClass = '';
const registerLoading = ref(false);
suffix.value = domainList.value[0] || '';
watch(domainList, domains => { if (!domains.includes(suffix.value)) suffix.value = domains[0] || ''; });

if (serverStore.isStandalone && !settingStore.settings?.title && serverStore.servers.length > 0) {
  websiteConfig().then(s => {
    settingStore.settings = s;
    settingStore.domainList = s.domainList;
    if (s.domainList?.[0]) suffix.value = s.domainList[0];
  }).catch(() => {});
}

const verifyShow = ref(false);
const showLoginVerify = ref(false);
const loginVerifyMode = computed(() => settingStore.settings.loginVerify ?? (settingStore.settings.loginVerification ? 0 : 1));
const loginVerifyHost = ref(null);
const loginVerifyError = ref(false);
let loginWidgetId = null;
let loginVerifyToken = '';

function clearLoginVerification() {
  loginVerifyToken = '';
  if (loginWidgetId !== null) window.turnstile?.remove(loginWidgetId);
  loginWidgetId = null;
  loginVerifyError.value = false;
}

watch(loginVerifyHost, host => { if (!host) clearLoginVerification(); });
watch(() => serverStore.activeServerId, () => {
  showLoginVerify.value = false;
  clearLoginVerification();
});
watch(() => settingStore.settings.siteKey, clearLoginVerification);
onBeforeUnmount(clearLoginVerification);

async function prepareLoginVerification() {
  showLoginVerify.value = true;
  await nextTick();
  if (!loginVerifyHost.value || loginWidgetId !== null) return;
  try {
    loginWidgetId = window.turnstile.render(loginVerifyHost.value, {
      sitekey: settingStore.settings.siteKey,
      action: 'login',
      size: 'flexible',
      callback: token => { loginVerifyError.value = false; loginVerifyToken = token; },
      'expired-callback': () => { loginVerifyToken = ''; },
      'error-callback': () => { loginVerifyToken = ''; loginVerifyError.value = true; },
    });
    loginVerifyError.value = false;
  } catch {
    loginVerifyError.value = true;
  }
}

let verifyToken = '';
let turnstileId = null;
const botJsError = ref(false);
let verifyErrorCount = 0;

window.onTurnstileSuccess = (token) => { verifyToken = token; };
window.onTurnstileError = (e) => {
  if (verifyErrorCount >= 4) return;
  verifyErrorCount++;
  setTimeout(() => {
    nextTick(() => {
      if (!turnstileId) turnstileId = window.turnstile.render('.register-turnstile');
      else window.turnstile.reset(turnstileId);
    });
  }, 1500);
};
window.loadAfter = () => {};
window.loadBefore = () => {};

const openSelect = () => { mySelect.value.toggleMenu(); };

async function providerLogin(provider) {
  oauthLoading.value = true;
  try { await startOAuth(provider); } catch { oauthLoading.value = false; }
}

const submit = async () => {
  if (loginLoading.value) return;
  if (!form.email) { ElMessage({ message: t('emptyEmailMsg'), type: 'error', plain: true }); return; }
  const email = form.email.trim() + (showLoginSuffix.value ? suffix.value : '');
  if (!isEmail(email)) { ElMessage({ message: t('notEmailMsg'), type: 'error', plain: true }); return; }
  if (!form.password) { ElMessage({ message: t('emptyPwdMsg'), type: 'error', plain: true }); return; }
  loginLoading.value = true;
  let submittedWidget = null;
  try {
    if ((loginVerifyMode.value === 0 || showLoginVerify.value) && !loginVerifyToken) {
      await prepareLoginVerification();
      if (loginWidgetId !== null && !loginVerifyError.value) ElMessage.info(t('botVerifyMsg'));
      return;
    }
    const token = loginVerifyToken;
    if (token) submittedWidget = loginWidgetId;
    loginVerifyToken = '';
    const data = await login(email, form.password, token);
    if (data.requiresTwoFactor) {
      form.password = '';
      twoFactorChallenge.value = data.challenge;
    } else await saveToken(data.token);
  } catch (error) {
    if (error?.code === 428) {
      if (!settingStore.settings.siteKey) {
        const activeServerId = serverStore.activeServerId;
        const config = await websiteConfig().catch(() => null);
        if (!config || serverStore.activeServerId !== activeServerId) return;
        settingStore.settings.siteKey = config.siteKey;
      }
      await prepareLoginVerification();
    }
  } finally {
    if (submittedWidget !== null && submittedWidget === loginWidgetId) window.turnstile?.reset(submittedWidget);
    loginLoading.value = false;
  }
};

async function saveToken(token) {
  const sid = serverStore.activeServer?.id || 'local'
  serverStore.setToken(sid, token)
  const user = await loginUserInfo();
  const privateConfig = await clientConfig().catch(() => null);
  if (privateConfig) settingStore.settings = { ...settingStore.settings, ...privateConfig };
  try { await activateLanguage(settingStore.lang, { persist: false, publicOnly: false }); } catch {}
  accountStore.currentAccountId = user.account.accountId || 0;
  accountStore.currentAccount = user.account;
  userStore.user = user;
  settingStore.domainList = user.domainList || settingStore.domainList;
  permsToRouter(user.permKeys).forEach(r => { router.addRoute('layout', r); });
  uiStore.noticeLogin = true;
  await router.replace({ name: 'layout' });
  oauthLoading.value = false;
}

function submitRegister() {
  if (!registerForm.email) { ElMessage({ message: t('emptyEmailMsg'), type: 'error', plain: true }); return; }
  if (showRegisterSuffix.value && registerForm.email.trim().length < settingStore.settings.minEmailPrefix) {
    ElMessage({ message: t('minEmailPrefix', { msg: settingStore.settings.minEmailPrefix }), type: 'error', plain: true }); return;
  }
  const regSuffix = showRegisterSuffix.value ? suffix.value : '';
  const email = registerForm.email.trim() + regSuffix;
  if (!isEmail(email)) { ElMessage({ message: t('notEmailMsg'), type: 'error', plain: true }); return; }
  if (!registerForm.password) { ElMessage({ message: t('emptyPwdMsg'), type: 'error', plain: true }); return; }
  if (!isStrongPassword(registerForm.password)) { ElMessage({ message: t('pwdWeakMsg'), type: 'error', plain: true }); return; }
  if (registerForm.password !== registerForm.confirmPassword) {
    ElMessage({ message: t('confirmPwdFailMsg'), type: 'error', plain: true }); return;
  }
  if (settingStore.settings.regKey === 0 && !registerForm.code) {
    ElMessage({ message: t('emptyRegKeyMsg'), type: 'error', plain: true }); return;
  }
  if (!verifyToken && (settingStore.settings.registerVerify === 0 || (settingStore.settings.registerVerify === 2 && settingStore.settings.regVerifyOpen))) {
    if (!verifyShow.value) {
      verifyShow.value = true;
      nextTick(() => {
        if (!turnstileId) {
          try { turnstileId = window.turnstile.render('.register-turnstile'); }
          catch { botJsError.value = true; }
        } else { window.turnstile.reset('.register-turnstile'); }
      });
    } else if (!botJsError.value) {
      ElMessage({ message: t('botVerifyMsg'), type: 'error', plain: true });
    }
    return;
  }
  registerLoading.value = true;
  register({ email, password: registerForm.password, token: verifyToken, code: registerForm.code })
    .then(({ regVerifyOpen }) => {
      show.value = 'login';
      Object.assign(registerForm, { email: '', password: '', confirmPassword: '', code: '' });
      registerLoading.value = false;
      verifyToken = '';
      settingStore.settings.regVerifyOpen = regVerifyOpen;
      verifyShow.value = false;
      ElMessage({ message: t('regSuccessMsg'), type: 'success', plain: true });
    })
    .catch(res => {
      registerLoading.value = false;
      if (res.code === 400) {
        verifyToken = '';
        settingStore.settings.regVerifyOpen = true;
        if (turnstileId) window.turnstile.reset(turnstileId);
        else nextTick(() => { turnstileId = window.turnstile.render('.register-turnstile'); });
        verifyShow.value = true;
      }
    });
}
</script>

<style>
.el-select-dropdown__item { padding: 0 15px; }

/* ── Dark login templates: readable suffix dropdown ── */
.xi-dark-login-dropdown {
  background: #303b38 !important;
  border-color: #4b5855 !important;
}
.xi-dark-login-dropdown .el-select-dropdown__list {
  padding: 4px 0;
}
.xi-dark-login-dropdown .el-select-dropdown__item {
  color: #dce5d7;
}
.xi-dark-login-dropdown .el-select-dropdown__item.is-hovering {
  background: rgba(255, 255, 255, 0.08) !important;
  color: #e4e9df;
}
.xi-dark-login-dropdown .el-select-dropdown__item.is-selected {
  color: #c4d1bb;
  font-weight: 600;
}
.xi-dark-login-dropdown .el-popper__arrow::before {
  background: #303b38 !important;
  border-color: #4b5855 !important;
}
</style>

<style lang="scss" scoped>
/* ══════════════════════════════════════════════════════════════════════════════
   Login Page: Eastern Aesthetic Base Styles / 东方美学登录页
   ──────────────────────────────────────────────────────────────────────────────
   - Jade-inspired color palette
   - Refined, calm visual design
   - Organic animations
   ══════════════════════════════════════════════════════════════════════════════ */
/* ── Full-page centered layout ── */
.login-page {
  position: relative;
  width: 100%;
  height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  /* Light mode: warm jade-tinted background */
  background:
    radial-gradient(ellipse 80% 60% at 20% 0%, rgba(61,139,132,0.08) 0%, transparent 60%),
    radial-gradient(ellipse 60% 50% at 80% 100%, rgba(90,158,150,0.08) 0%, transparent 60%),
    radial-gradient(ellipse 50% 40% at 50% 50%, rgba(122,179,172,0.05) 0%, transparent 60%),
    #fafaf8;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

:global(.dark) .login-page {
  background:
    radial-gradient(ellipse 80% 60% at 20% 0%, rgba(61,139,132,0.14) 0%, transparent 60%),
    radial-gradient(ellipse 60% 50% at 80% 100%, rgba(90,158,150,0.10) 0%, transparent 60%),
    radial-gradient(ellipse 50% 40% at 50% 50%, rgba(122,179,172,0.06) 0%, transparent 60%),
    #0c0f12;
}

/* ── Background decoration ── */
.bg-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}

/* Subtle grid lines */
.bg-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(61,139,132,0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(61,139,132,0.04) 1px, transparent 1px);
  background-size: 48px 48px;
  mask-image: radial-gradient(ellipse 80% 80% at 50% 50%, black 40%, transparent 100%);
  -webkit-mask-image: radial-gradient(ellipse 80% 80% at 50% 50%, black 40%, transparent 100%);
}

/* Decorative orbs */
.bg-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
}

.bg-orb-1 {
  width: 520px;
  height: 520px;
  background: radial-gradient(circle, rgba(61,139,132,0.18) 0%, transparent 70%);
  top: -180px;
  right: -80px;
  animation: orb-drift-1 18s ease-in-out infinite;
}

.bg-orb-2 {
  width: 400px;
  height: 400px;
  background: radial-gradient(circle, rgba(90,158,150,0.14) 0%, transparent 70%);
  bottom: -120px;
  left: -60px;
  animation: orb-drift-2 22s ease-in-out infinite;
}

.bg-orb-3 {
  width: 260px;
  height: 260px;
  background: radial-gradient(circle, rgba(122,179,172,0.12) 0%, transparent 70%);
  top: 35%;
  right: 18%;
  animation: orb-drift-3 26s ease-in-out infinite;
}

@keyframes orb-drift-1 {
  0%, 100% { transform: translate(0, 0) scale(1); }
  33%       { transform: translate(-20px, 15px) scale(1.03); }
  66%       { transform: translate(10px, -18px) scale(0.98); }
}
@keyframes orb-drift-2 {
  0%, 100% { transform: translate(0, 0) scale(1); }
  33%       { transform: translate(18px, -24px) scale(1.02); }
  66%       { transform: translate(-15px, 12px) scale(0.98); }
}
@keyframes orb-drift-3 {
  0%, 100% { transform: translate(0, 0) scale(1); }
  50%       { transform: translate(-15px, -20px) scale(1.04); }
}

/* Top decorative bar */
.bg-layer::before {
  content: '';
  position: absolute;
  top: 0; left: 0; right: 0;
  height: 2px;
  background: var(--xi-gradient);
  opacity: 0.4;
}

/* ── Card wrapper ── */
.card-wrapper {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  max-height: 100vh;
  overflow-y: auto;
  padding: 28px 18px;
}

/* ── Auth card ── */
.auth-card {
  width: 100%;
  max-width: 400px;
  background: rgba(255, 255, 255, 0.85);
  backdrop-filter: blur(24px) saturate(180%);
  -webkit-backdrop-filter: blur(24px) saturate(180%);
  border: 1px solid rgba(255, 255, 255, 0.6);
  border-radius: var(--xi-radius-lg);
  padding: 32px 32px 28px;
  box-shadow:
    0 0 0 1px rgba(61, 139, 132, 0.04),
    0 4px 28px -4px rgba(61, 139, 132, 0.10),
    0 20px 60px -12px rgba(61, 139, 132, 0.08);

  @media (max-width: 460px) {
    padding: 24px 20px 22px;
    border-radius: var(--xi-radius);
  }
}

:global(.dark) .auth-card {
  background: rgba(18, 22, 26, 0.85);
  backdrop-filter: blur(24px) saturate(150%);
  -webkit-backdrop-filter: blur(24px) saturate(150%);
  border-color: rgba(61, 139, 132, 0.12);
  box-shadow:
    0 0 0 1px rgba(61, 139, 132, 0.08),
    0 4px 28px -4px rgba(0, 0, 0, 0.35),
    0 20px 60px -12px rgba(0, 0, 0, 0.25);
}

/* ── Card header ── */
.card-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 24px;
}

.logo-icon {
  width: 40px;
  height: 40px;
  border-radius: var(--xi-radius);
  background: var(--el-color-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  flex-shrink: 0;
}

.app-name {
  font-size: 17px;
  font-weight: 700;
  color: var(--el-text-color-primary);
  margin: 0;
  letter-spacing: -0.02em;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* ── Card heading ── */
.card-heading {
  margin-bottom: 16px;

  h2 {
    margin: 0 0 3px;
    font-size: 18px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--el-text-color-primary);
  }

  p {
    margin: 0;
    font-size: 12.5px;
    color: var(--el-text-color-secondary);
  }
}

/* ── Server selector ── */
.server-selector {
  margin-bottom: 12px;

  :deep(.el-select) { width: 100%; }
}

/* ── Tab bar ── */
.tab-bar {
  display: flex;
  background: rgba(61, 139, 132, 0.06);
  border-radius: var(--xi-radius);
  padding: 4px;
  margin-bottom: 18px;
}

.tab {
  flex: 1;
  padding: 8px 0;
  font-size: 13.5px;
  font-weight: 520;
  color: var(--el-text-color-secondary);
  background: transparent;
  border: none;
  border-radius: var(--xi-radius-sm);
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);

  &.active {
    background: var(--el-bg-color);
    color: var(--el-color-primary);
    font-weight: 600;
    box-shadow: 0 1px 6px rgba(61, 139, 132, 0.12);
  }
}

/* ── Form fields ── */
.fields {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: 11px;
}

.register-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 12px;

  > * {
    grid-column: 1 / -1;
  }

  > .field-password {
    grid-column: 1;
  }

  > .field-confirm {
    grid-column: 2;
  }

  @media (max-width: 340px) {
    grid-template-columns: 1fr;

    > .field-password,
    > .field-confirm {
      grid-column: 1;
    }
  }
}

.register-address-hint { font-size: 12px; line-height: 1.5; color: var(--el-text-color-secondary); }

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;

  label {
    font-size: 14px;
    font-weight: 500;
    line-height: 1.3;
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
  }
}

.reg-key-tips {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 2px;
}

.reg-key-hint {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}

.reg-key-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 12px;
  color: var(--el-color-primary);
  text-decoration: none;
  transition: opacity 0.2s;

  &:hover {
    opacity: 0.75;
    text-decoration: underline;
  }
}

/* ── Input group (email + suffix) ── */
.input-group {
  display: flex;
  align-items: center;
  border: 1px solid var(--el-border-color);
  border-radius: var(--xi-radius);
  background: var(--el-fill-color-blank);
  transition: border-color 0.2s, box-shadow 0.2s;
  overflow: hidden;

  &:focus-within {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 3px rgba(61, 139, 132, 0.08);
  }

  .input-suffix {
    border-left: 1px solid var(--el-border-color);
  }
}

.input-main {
  flex: 1;
  display: flex;
  align-items: center;
  min-width: 0;

  &.standalone {
    border: 1px solid var(--el-border-color);
    border-radius: var(--xi-radius);
    background: var(--el-fill-color-blank);
    transition: border-color 0.2s, box-shadow 0.2s;
    overflow: hidden;

    &:focus-within {
      border-color: var(--el-color-primary);
      box-shadow: 0 0 0 3px rgba(61, 139, 132, 0.08);
    }

    &.error {
      border-color: var(--el-color-danger);
      box-shadow: 0 0 0 3px var(--el-color-danger-light-8);
    }
  }

  input {
    flex: 1;
    height: 40px;
    padding: 0 12px 0 0;
    font-size: 14px;
    color: var(--el-text-color-primary);
    min-width: 0;

    &::placeholder { color: var(--el-text-color-placeholder); }
  }
}

.input-icon {
  padding: 0 7px 0 11px;
  color: var(--el-text-color-placeholder);
  flex-shrink: 0;
}

.input-suffix {
  position: relative;
  display: flex;
  align-items: center;
  box-sizing: border-box;
  max-width: 54%;
  gap: 3px;
  padding: 0 10px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
  user-select: none;
  background: transparent;
  box-shadow: none;

  > span {
    min-width: 0;
    max-width: 160px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  > svg { flex-shrink: 0; }
}

.hidden-select {
  position: absolute;
  inset: 0;
  opacity: 0;
  pointer-events: none;
  width: 100%;
}

.toggle-pwd {
  padding: 0 10px;
  background: none;
  border: none;
  cursor: pointer;
  color: var(--el-text-color-placeholder);
  display: flex;
  align-items: center;
  transition: color 0.15s;
  flex-shrink: 0;

  &:hover { color: var(--el-text-color-primary); }
}

/* ── Primary button ── */
.primary-btn {
  width: 100%;
  height: 42px;
  border: none;
  border-radius: var(--xi-radius);
  background: var(--xi-gradient);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: var(--xi-shadow-md), 0 0 0 1px rgba(0,0,0,0.06);
  margin-top: 4px;
  letter-spacing: 0.01em;

  &:hover:not(:disabled) {
    transform: translateY(-2px);
    box-shadow: 0 6px 20px rgba(61, 139, 132, 0.30), 0 0 0 1px rgba(0,0,0,0.08);
    background: var(--xi-gradient-hover);
  }

  &:active:not(:disabled) {
    transform: translateY(0);
    box-shadow: var(--xi-shadow-sm);
  }

  &:disabled { opacity: 0.5; cursor: not-allowed; }
}

/* ── Divider ── */
.divider {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--el-text-color-placeholder);
  font-size: 11.5px;

  &::before, &::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--el-border-color-light);
  }
}

/* ── Social button ── */
.social-providers { display: flex; flex-wrap: wrap; gap: 8px; }
.social-providers .social-btn { flex: 1 1 calc(100% / var(--provider-count) - 8px); min-width: 0; padding: 0 6px; gap: 6px; font-size: 12px; }
.social-providers .social-btn img { flex-shrink: 0; object-fit: contain; }
.social-providers .social-btn:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 3px; }
@media (max-width: 360px) {
  .social-providers { gap: 5px; }
  .social-providers .social-btn { height: 54px; flex-direction: column; gap: 4px; padding: 5px 2px; font-size: 11px; }
}
.social-btn {
  width: 100%;
  height: 36px;
  border: 1px solid var(--el-border-color);
  border-radius: 9px;
  background: var(--el-fill-color-blank);
  color: var(--el-text-color-primary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: all 0.15s;

  &:hover {
    background: var(--el-fill-color-light);
    border-color: var(--el-border-color-hover);
    transform: translateY(-1px);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
  }
}

/* ── Footer ── */
.page-footer {
  margin-top: 14px;

  a {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11.5px;
    color: var(--el-text-color-placeholder);
    text-decoration: none;
    transition: color 0.15s;

    &:hover { color: var(--el-text-color-secondary); }
  }
}

/* ── Utility ── */
.err-text { font-size: 12px; color: var(--el-color-danger); }
.spin { animation: spin-anim 0.7s linear infinite; }
@keyframes spin-anim { to { transform: rotate(360deg); } }

/* ── Transitions ── */
@media (prefers-reduced-motion: no-preference) {
  .fields { animation: reveal-fields .24s ease-out; }
}
@keyframes reveal-fields {
  from { opacity: 0; overflow: clip; }
  to { opacity: 1; overflow: clip; }
}

/* ── Bind dialog ── */
.bind-body { display: flex; flex-direction: column; gap: 12px; }
.oauth-bind-note { font-size: 12px; line-height: 1.7; color: var(--el-text-color-secondary); margin-bottom: 4px; }

:deep(.bind-dlg) {
  .el-dialog__body { padding-top: 4px; }
  @media (max-width: 440px) { width: calc(100% - 32px) !important; }
}

:deep(.el-input-group__append) {
  padding: 0 8px;
  background: var(--el-bg-color);
}

/* ── Login page templates — each in its own file ──
   To add/modify a template: edit templates/*.scss
   To add a new template: create templates/xxx.scss
   and import it below, then add the CSS class + Vue logic.
   ── */
// stylelint-disable
/* Login page templates — edit templates/*.scss to customize */
@mixin login-sheet {
  height: 100dvh;
  align-items: flex-start;
  overflow-y: auto;

  // Keep the card centered independently of the footer. Scroll the whole
  // page, including its decorative header, if the form outgrows the screen.
  .card-wrapper {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(64px, 1fr) auto minmax(64px, 1fr);
    justify-items: center;
    width: 100%;
    margin: 0;
    padding: 0 16px;
    // A definite height lets the upper spacer shrink independently of the footer.
    // When the form itself is taller, expand the sheet and scroll the page.
    height: 100%;
    min-height: min-content;
    max-height: none;
    overflow: visible;
  }
  .auth-card { grid-row: 2; min-width: 0; }
  .page-footer { grid-row: 3; align-self: start; margin-top: 18px; }
  .card-wrapper :deep(.language-trigger.is-floating) { position: absolute; bottom: 14px; }
  @media (max-width: 380px) {
    .card-wrapper { padding-inline: 10px; }
    .social-providers { gap: 6px; }
    .social-providers .social-btn { gap: 4px; padding-inline: 2px; font-size: 11px; }
  }
}

@import './templates/minimal';
@import './templates/refined';
@import './templates/editorial';
@import './templates/window';
@import './templates/grid';
@import './templates/envelope';
@import './templates/passport';
@import './templates/illustrated';
@import './templates/fatfish';
@import './templates/compact';
@import './templates/scene';
@import './templates/custom';

/* Keep the registration layout compact even when a template customizes
   the generic .fields container. These rules intentionally follow imports. */
.login-page .register-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 12px;

  > * { grid-column: 1 / -1; min-width: 0; }
  > .field-password { grid-column: 1; }
  > .field-confirm { grid-column: 2; }
  > .field-password, > .field-confirm { justify-content: flex-end; }
  .reg-key-tips:empty { display: none; }
  .register-password-feedback { margin-top: 0; }

  @media (max-height: 700px) {
    row-gap: 6px;
  }
}

@media (max-width: 340px) {
  .login-page .register-fields {
    grid-template-columns: minmax(0, 1fr);

    > .field-password,
    > .field-confirm {
      grid-column: 1;
    }
  }
}
</style>

<template>
  <nav class="hnav" :aria-label="$t('mainNavigation')">
    <div class="hnav-shell">
      <router-link class="brand" :to="{ name: 'email' }" :aria-label="settingStore.settings.title">
        <span class="brand-mark"><BrandMark :size="25" /></span>
        <span class="brand-copy"><strong>{{ settingStore.settings.title }}</strong><small>MAIL</small></span>
      </router-link>
      <div class="hnav-divider-v" />
      <div class="desktop-navigation">
        <div class="main-navigation" role="menubar">
          <button v-for="item in visibleMainNav" :key="item.name" type="button" class="nav-link" :class="{ active: isItemActive(item) }" :aria-label="$t(item.label)" :aria-current="isItemActive(item) ? 'page' : undefined" role="menuitem" @click="navigate(item)">
            <Icon :icon="item.icon" :width="item.size || 17" :height="item.size || 17" /><span>{{ $t(item.label) }}</span>
            <el-badge v-if="item.name === 'transfer' && transferStore.pendingCount > 0" :value="transferStore.pendingCount" class="nav-badge" />
          </button>
        </div>
        <el-dropdown v-if="visibleAdminNav.length" class="manage-menu" trigger="click" placement="bottom-end">
          <button type="button" class="nav-link manage-trigger" :class="{ active: visibleAdminNav.some(isItemActive) }" :aria-label="$t('manage')"><Icon icon="mingcute:grid-2-line" width="17" height="17" /><span>{{ $t('manage') }}</span><Icon icon="mingcute:down-small-line" width="15" height="15" /></button>
          <template #dropdown><el-dropdown-menu class="manage-dropdown"><el-dropdown-item v-for="item in visibleAdminNav" :key="item.name" :class="{ 'is-current': isItemActive(item) }" @click="navigate(item)"><Icon :icon="item.icon" width="17" height="17" /><span>{{ $t(item.label) }}</span></el-dropdown-item></el-dropdown-menu></template>
        </el-dropdown>
      </div>
      <el-dropdown class="mobile-navigation" trigger="click" placement="bottom-start">
        <button type="button" class="mobile-current" :aria-label="$t('mainNavigation')"><Icon :icon="currentItem?.icon || 'mingcute:apps-line'" width="18" height="18" /><span>{{ currentItem ? $t(currentItem.label) : $t('mainNavigation') }}</span><Icon icon="mingcute:down-small-line" width="15" height="15" /></button>
        <template #dropdown><el-dropdown-menu class="mobile-dropdown"><el-dropdown-item v-for="item in allVisibleNav" :key="item.name" :class="{ 'is-current': isItemActive(item) }" @click="navigate(item)"><Icon :icon="item.icon" width="17" height="17" /><span>{{ $t(item.label) }}</span></el-dropdown-item></el-dropdown-menu></template>
      </el-dropdown>
      <Header embedded />
    </div>
  </nav>
</template>

<script setup>
import { computed } from 'vue'
import BrandMark from '@/components/BrandMark.vue'
import Header from '@/layout/header/index.vue'
import router from '@/router/index.js'
import { useRoute } from 'vue-router'
import { Icon } from '@iconify/vue'
import { useSettingStore } from '@/store/setting.js'
import { useNavigationAccess } from '@/layout/nav-config.js'

const settingStore = useSettingStore()
const route = useRoute()
const { transferStore, visibleMainNav, visibleAdminNav } = useNavigationAccess()
const allVisibleNav = computed(() => [...visibleMainNav.value, ...visibleAdminNav.value])
const currentItem = computed(() => allVisibleNav.value.find(isItemActive))
function isItemActive(item) { const name = route.meta.name || ''; return name === item.name || (item.name === 'sys-setting' && name.startsWith('sys-setting')) }
function navigate(item) { router.push({ name: item.name }) }
</script>

<style lang="scss" scoped>
.hnav{height:64px;flex:0 0 64px;position:relative;z-index:20;border-bottom:1px solid var(--el-border-color-lighter);background:var(--el-bg-color);overflow:hidden}
.hnav-shell{display:flex;align-items:center;width:100%;height:100%;min-width:0;gap:20px;padding:0 22px;overflow:hidden}
.brand{display:inline-flex;align-items:center;gap:9px;min-width:148px;color:var(--el-text-color-primary);text-decoration:none}.brand-mark{display:grid;width:30px;height:30px;place-items:center;color:var(--el-color-primary)}.brand-copy{display:flex;flex-direction:column;line-height:1.05}.brand-copy strong{font-size:14px;font-weight:700}.brand-copy small{margin-top:4px;color:var(--el-text-color-placeholder);font-size:9px;font-weight:700;letter-spacing:.16em}
.hnav-divider-v,.hnav-section-divider{width:1px;flex:0 0 1px;background:var(--el-border-color-lighter)}.hnav-divider-v{height:22px}.desktop-navigation{display:flex;align-items:center;gap:8px;min-width:0;flex:1 1 auto}.main-navigation{display:flex;align-items:center;gap:3px;min-width:0}.manage-menu{flex:0 0 auto;padding-left:8px;border-left:1px solid var(--el-border-color-lighter)}
.nav-link,.mobile-current{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:7px;height:38px;padding:0 11px;border:0;border-radius:6px;background:transparent;color:var(--el-text-color-regular);cursor:pointer;font:inherit;font-size:13px;font-weight:500;white-space:nowrap;transition:color .15s ease,background-color .15s ease}.nav-link:hover,.mobile-current:hover{background:var(--el-fill-color-light);color:var(--el-text-color-primary)}.nav-link:focus-visible,.mobile-current:focus-visible{outline:2px solid var(--el-color-primary-light-5);outline-offset:2px}.nav-link.active{background:transparent;color:var(--el-color-primary);font-weight:650}.nav-link.active::after{content:"";position:absolute;left:13px;right:13px;bottom:2px;height:2px;border-radius:2px;background:currentColor;opacity:.8}.manage-trigger{color:var(--el-text-color-regular)}.manage-trigger.active{color:var(--el-color-primary)}.nav-badge{position:absolute;top:-3px;right:2px}
.mobile-navigation{display:none;min-width:0;flex:1 1 auto}.mobile-current{width:auto;max-width:100%;justify-content:flex-start;gap:6px;padding:0 4px;border-radius:0;background:transparent;color:var(--el-text-color-primary);font-size:14px;font-weight:550}.mobile-current:hover,.mobile-current:focus-visible{background:transparent;color:var(--el-color-primary)}.mobile-current span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mobile-current :last-child{flex:0 0 auto;color:var(--el-text-color-placeholder)}:deep(.manage-dropdown),:deep(.mobile-dropdown){min-width:190px;padding:5px}:deep(.manage-dropdown .el-dropdown-menu__item),:deep(.mobile-dropdown .el-dropdown-menu__item){display:flex;align-items:center;gap:9px;height:38px;border-radius:6px}:deep(.manage-dropdown .el-dropdown-menu__item.is-current),:deep(.mobile-dropdown .el-dropdown-menu__item.is-current){background:var(--el-fill-color-light);color:var(--el-color-primary)}
:deep(.header){display:flex;flex:0 0 auto;margin-left:auto}:deep(.header-left){display:none}.compose-label{white-space:nowrap}:deep(.header.is-embedded .compose-btn){display:inline-flex;align-items:center;justify-content:center;gap:6px;width:auto;min-width:0;height:36px;padding:0 3px;border:0;border-radius:0;background:transparent;color:var(--el-text-color-regular);font-size:13px;font-weight:500}:deep(.header.is-embedded .compose-btn:hover){background:transparent;color:var(--el-color-primary)}:deep(.header.is-embedded .compose-btn svg){width:18px;height:18px;fill:currentColor}
@media (max-width:1180px){.hnav-shell{gap:12px;padding-inline:14px}.brand{min-width:130px}.nav-link{padding-inline:8px}}
@media (max-width:1060px){.desktop-navigation{display:none}.mobile-navigation{display:block}.hnav{height:56px;flex-basis:56px}.hnav-shell{gap:8px;padding-inline:12px}.brand{min-width:30px;flex:0 0 30px}.brand-copy{display:none}.hnav-divider-v{display:none}:deep(.header){gap:2px;padding:0}:deep(.toolbar){gap:0}:deep(.tool-btn){width:32px;height:32px}:deep(.avatar-btn){margin-left:0;padding:2px}:deep(.avatar-circle){width:29px;height:29px}:deep(.chevron){margin-right:0}:deep(.header.is-embedded .compose-btn){min-width:34px;width:34px;height:34px;padding:0}:deep(.header.is-embedded .compose-label){display:none}}
@media (max-width:480px){.hnav-shell{gap:7px;padding-inline:10px}.mobile-navigation{flex:1 1 0}.mobile-current{width:100%;max-width:100%}:deep(.header.is-embedded){gap:1px;padding-inline:4px}:deep(.header.is-embedded .compose-btn){margin-right:3px}:deep(.toolbar){gap:0}:deep(.tool-btn){width:28px}:deep(.avatar-btn){margin-left:0}}
@media (max-width:390px){.hnav-shell{gap:5px;padding-inline:7px}:deep(.tool-btn){width:29px}:deep(.avatar-btn){gap:0}}
@media (max-width:360px){:deep(.toolbar > .tool-btn){display:none}}
</style>

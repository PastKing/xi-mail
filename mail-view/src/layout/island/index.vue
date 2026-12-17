<template>
  <header class="island-nav-shell">
    <div v-if="isMobile" class="island-brand"><span>{{ $t(route.meta.title) }}</span></div>
    <router-link v-else class="island-brand" :to="{ name: 'email' }" :aria-label="settingStore.settings.title">
      <BrandMark :size="25" />
      <span>{{ settingStore.settings.title }}</span>
    </router-link>
    <Header embedded />
  </header>

  <nav ref="dock" class="island-rail" :aria-label="$t('mainNavigation')" @keydown.esc="closeMenu">
    <button
      v-for="item in visibleMainNav"
      :key="item.name"
      class="island-item"
      :title="$t(item.label)"
      :aria-label="$t(item.label)"
      :aria-current="isActive(item) ? 'page' : undefined"
      @click="navigate(item)"
    >
      <span class="item-icon">
        <Icon :icon="item.icon" width="20" height="20" />
        <span v-if="item.badge === 'transfer' && transferStore.pendingCount > 0" class="island-dot" />
      </span>
      <span class="item-label">{{ $t(isMobile && item.shortLabel ? item.shortLabel : item.label) }}</span>
    </button>

    <template v-if="visibleAdminNav.length">
      <span class="island-separator" />
      <button
        ref="moreButton"
        class="island-item island-more"
        :class="{ active: visibleAdminNav.some(isActive), open: launcherOpen }"
        :aria-label="$t('moreNavigation')"
        :aria-expanded="launcherOpen"
        :title="$t('moreNavigation')"
        @click="launcherOpen = !launcherOpen"
      >
        <Icon icon="mingcute:grid-2-line" width="20" height="20" />
        <span class="item-label">{{ $t('moreNavigation') }}</span>
      </button>
      <Transition name="launcher">
        <section v-if="launcherOpen" class="island-launcher" :aria-label="$t('manage')"
                 :style="{ '--columns': Math.min(visibleAdminNav.length, 3) }">
          <div class="launcher-grid">
            <button
              v-for="item in visibleAdminNav" :key="item.name"
              :aria-current="isActive(item) ? 'page' : undefined"
              @click="navigate(item)"
            >
              <Icon :icon="item.icon" width="20" height="20" />
              <span>{{ $t(item.label) }}</span>
            </button>
          </div>
        </section>
      </Transition>
    </template>
  </nav>
</template>

<script setup>
import BrandMark from '@/components/BrandMark.vue'
import Header from '@/layout/header/index.vue'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Icon } from '@iconify/vue'
import router from '@/router/index.js'
import { useSettingStore } from '@/store/setting.js'
import { useNavigationAccess } from '@/layout/nav-config.js'

const route = useRoute()
const settingStore = useSettingStore()
const { transferStore, visibleMainNav, visibleAdminNav } = useNavigationAccess()
const mobileQuery = window.matchMedia('(max-width: 767px)')
const isMobile = ref(mobileQuery.matches)
const dock = ref(null)
const moreButton = ref(null)
const launcherOpen = ref(false)

function isActive(item) {
  const name = route.meta.name || ''
  return name === item.name || (item.name === 'sys-setting' && name.startsWith('sys-setting-'))
}

function navigate(item) {
  launcherOpen.value = false
  if (!isActive(item)) router.push({ name: item.name })
}

function closeMenu() {
  if (!launcherOpen.value) return
  launcherOpen.value = false
  moreButton.value?.focus()
}

function dismissOutside(event) {
  if (launcherOpen.value && !dock.value?.contains(event.target)) launcherOpen.value = false
}

function syncMobile(event) {
  isMobile.value = event.matches
}

watch(() => route.fullPath, () => { launcherOpen.value = false })
watch(visibleAdminNav, items => { if (!items.length) launcherOpen.value = false })
onMounted(() => {
  mobileQuery.addEventListener('change', syncMobile)
  document.addEventListener('pointerdown', dismissOutside, true)
  document.addEventListener('focusin', dismissOutside)
})
onBeforeUnmount(() => {
  mobileQuery.removeEventListener('change', syncMobile)
  document.removeEventListener('pointerdown', dismissOutside, true)
  document.removeEventListener('focusin', dismissOutside)
})
</script>

<style scoped lang="scss">
.island-nav-shell {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  flex: none;
  height: 52px;
  padding: 0 18px;

  :deep(.header.is-embedded) {
    justify-self: end;
    padding: 0;
    gap: 8px;
  }
  :deep(.compose-label) { display: none; }
}

.island-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  justify-self: start;
  max-width: 100%;
  color: var(--el-text-color-primary);
  text-decoration: none;
  font-weight: 600;
  font-size: 17px;
  letter-spacing: -.02em;
  .xi-brand-mark { color: var(--el-color-primary); }

  > span:last-child {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.island-rail, .island-launcher {
  background: var(--el-bg-color-overlay);
  box-shadow: 0 0 0 1px var(--el-border-color-lighter), 0 3px 10px rgba(22, 29, 42, .08);
  button {
    background: transparent;
    border: 0;
    font: inherit;
    color: var(--el-text-color-regular);
    cursor: pointer;
    transition: background-color .18s, color .18s;

    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
    @media (hover: hover) {
      &:hover { background: var(--el-fill-color-light); color: var(--el-text-color-primary); }
    }
    &[aria-current="page"], &.active, &.open {
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
    }
  }
}

.island-rail {
  position: fixed;
  bottom: var(--island-bottom);
  inset-inline: 0;
  margin-inline: auto;
  box-sizing: border-box;
  width: fit-content;
  max-width: calc(100vw - 24px);
  height: var(--island-height);
  z-index: 105;
  display: flex;
  align-items: center;
  padding: 5px 8px;
  gap: 2px;
  border-radius: 32px;
  box-shadow: 0 0 0 1px var(--el-border-color-lighter), 0 5px 20px rgba(22,29,42,.14);

  @supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    background: color-mix(in srgb, var(--el-bg-color-overlay) 53%, transparent);
    -webkit-backdrop-filter: blur(9px) saturate(145%);
    backdrop-filter: blur(9px) saturate(145%);
  }
}

.island-item {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  height: 100%;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  width: 78px;
  padding: 0 4px;
  border-radius: 24px;
  -webkit-tap-highlight-color: transparent;

  .item-label {
    display: block;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    line-height: 1.2;
    font-weight: 500;
  }

  @media (hover:hover) and (prefers-reduced-motion:no-preference) {
    .item-icon { transition: transform .18s ease; }
    &:hover .item-icon { transform: translateY(-2px); }
  }
}

.item-icon {
  position: relative;
  display: flex;
  flex: none;
}

.island-dot {
  position: absolute;
  top: -2px;
  right: -3px;
  width: 7px;
  height: 7px;
  border: 1px solid var(--el-bg-color-overlay);
  border-radius: 50%;
  background: var(--el-color-danger);
}

.island-separator {
  height: 18px;
  width: 1px;
  background: var(--el-border-color-light);
  margin: 0 2px;
}

.island-launcher {
  position: absolute;
  bottom: calc(100% + 10px);
  right: 0;
  width: min(calc(var(--columns) * 96px + 16px), 100vw - 32px);
  max-height: calc(100dvh - var(--island-bottom) - var(--island-height) - 24px);
  box-sizing: border-box;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 8px;
  border-radius: 20px;
  box-shadow: 0 0 0 1px var(--el-border-color-lighter), 0 8px 28px rgba(22, 29, 42, .13);

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    font-size: 13px;
    line-height: 1.3;
    border-radius: 13px;
    padding: 8px 4px;
    overflow-wrap: anywhere;
    svg { flex: none; }
  }
}

.launcher-grid {
  display: grid;
  grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
  gap: 4px;
  button { min-height: 64px; flex-direction: column; }
}
.launcher-enter-active, .launcher-leave-active { transition: opacity .15s, transform .15s; }
.launcher-enter-from, .launcher-leave-to { opacity: 0; transform: translateY(5px); }

@media (max-width: 767px) {
  .island-nav-shell {
    padding: 0 8px 0 16px;
    height: 50px;
    gap: 4px;
    :deep(.header.is-embedded) { gap: 2px; }
  }
  .island-brand {
    font-size: 15px;
  }
  .island-rail {
    padding: 4px 6px;
    gap: 0;
  }
  .island-separator { display: none; }
  .island-item {
    width: 66px;
    gap: 3px;
    padding: 0;

    .item-label {
      max-width: calc(100% - 4px);
      font-size: 10px;
    }
  }
}

@media (max-height: 480px) {
  .island-item .item-label { display: none; }
  .island-item { width: 54px; }
  .island-nav-shell { height: 42px; }
}

@media (prefers-reduced-motion: reduce) {
  .island-rail button, .launcher-enter-active, .launcher-leave-active { transition: none; }
}
</style>

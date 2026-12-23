<template>
  <div :class="accountShow && hasPerm('account:query') ? 'main-box-show' : 'main-box-hide'">
    <div :class="accountShow && hasPerm('account:query') ? 'block-show' : 'block-hide'" @click="uiStore.accountShow = false"></div>
    <account :class="accountShow && hasPerm('account:query') ? 'show' : 'hide'" />
    <router-view class="main-view" v-slot="{ Component, route }">
      <keep-alive :include="['email','all-email','send','sys-setting','star','user','role','analysis','reg-key','draft']">
        <component :is="Component" :key="route.meta.name || route.name"/>
      </keep-alive>
    </router-view>
  </div>

  <NoticeCenter />
</template>

<script setup>
import account from '@/layout/account/index.vue'
import { useUiStore } from "@/store/ui.js";
import { useSettingStore } from "@/store/setting.js";
import { computed, onBeforeUnmount, onMounted } from "vue";
import { useRoute } from 'vue-router'
import { hasPerm } from "@/perm/perm.js"
import NoticeCenter from './NoticeCenter.vue'

const settingStore = useSettingStore()
const uiStore = useUiStore();
const route = useRoute()
let innerWidth = window.innerWidth

const accountShow = computed(() => {
  return uiStore.accountShow && settingStore.settings.manyEmail === 0
})

onMounted(() => {
  window.addEventListener('resize', handleResize)
  handleResize()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
})

const handleResize = () => {
  if (['content','email','send'].includes(route.meta.name)) {
    if (innerWidth !== window.innerWidth) {
      innerWidth = window.innerWidth;
      uiStore.accountShow = window.innerWidth >= 767;
    }
  }
}
</script>

<style lang="scss" scoped>
.block-show {
  position: fixed;
  @media (max-width: 767px) {
    position: absolute;
    right: 0;
    border: 0;
    height: 100%;
    width: 100%;
    background: #000000;
    opacity: 0.5;
    z-index: 10;
    transition: opacity 0.25s;
  }
}

.block-hide {
  position: fixed;
  pointer-events: none;
  transition: all 0.25s;
}

.show {
  transition: transform 0.15s ease, opacity 0.15s ease;
  @media (max-width: 767px) {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 100;
    width: 260px;
  }
}

.hide {
  transition: transform 0.15s ease, opacity 0.15s ease;
  position: fixed;
  transform: translateX(-100%);
  opacity: 0;
  @media (max-width: 1024px) {
    width: 260px;
    z-index: 100;
  }
  @media (max-width: 767px) {
    position: absolute;
    inset: 0 auto 0 0;
  }
}

.main-box-show,
.main-box-hide {
  position: relative;
  min-height: 0;
  min-width: 0;
  grid-template-rows: minmax(0, 1fr);
}

.main-box-show {
  display: grid;
  grid-template-columns: 260px 1fr;
  flex: 1;
  overflow: hidden;
  @media (max-width: 767px) {
    grid-template-columns: 1fr;
  }
}

.main-box-hide {
  display: grid;
  grid-template-columns: 1fr;
  flex: 1;
  overflow: hidden;
}

.main-view {
  background: var(--el-bg-color);
  overflow: auto;
}
</style>

<style>
.notice-body {
  font-size: 14px;
  line-height: 1.5;
  color: var(--el-text-color-regular);
  overflow-wrap: anywhere;
}
.notice-body :is(p,ul,ol,pre,table,blockquote) { margin: 0 0 5px; }
.notice-body :is(h1,h2,h3,h4,h5,h6) {
  margin: 8px 0 4px;
  line-height: 1.3;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.notice-body h1 { font-size: 22px; }
.notice-body h2 { font-size: 19px; }
.notice-body h3 { font-size: 17px; }
.notice-body h4 { font-size: 16px; }
.notice-body h5 { font-size: 15px; }
.notice-body h6 { font-size: 14px; color: var(--el-text-color-regular); }
.notice-body :is(h1,h2,h3,h4,h5,h6) + :is(h1,h2,h3,h4,h5,h6) { margin-top: 4px; }
.notice-body :first-child { margin-top: 0; }
.notice-body :last-child { margin-bottom: 0; }
.notice-body a[href] { color: var(--el-color-primary); }
.notice-body svg { max-width:100%; max-height:128px; vertical-align:middle; }
.notice-body a:has(>svg:only-child) { display:inline-flex; align-items:center; }
.notice-body pre { padding:6px 9px; white-space:pre-wrap; border-radius:6px; background:var(--el-fill-color-light); }
.notice-body code { font-size:.93em; overflow-wrap:anywhere; }
.notice-body table { display:block; overflow-x:auto; max-width:100%; border-collapse:collapse; }
.notice-body th,.notice-body td { border:1px solid var(--el-border-color); padding:4px 8px; text-align:start; }
.notice-body th { background:var(--el-fill-color-light); font-weight:600; }
.notice-body ul,
.notice-body ol { padding-left: 1.4em; }
.notice-body ul > li { list-style:disc outside; }
.notice-body ol > li { list-style:decimal outside; }
.notice-body img {
  max-width: 100%;
  height: auto;
}
.notice-body blockquote {
  padding-left: 10px;
  border-left: 3px solid var(--el-border-color);
  color: var(--el-text-color-secondary);
}
.notice-body hr {
  border: 0;
  border-top: 1px solid var(--el-border-color-lighter);
  margin: 8px 0;
}
</style>

<template>
  <div class="sys-setting-section">
    <div class="settings-card appearance-card">
      <div class="card-title">{{ $t('appearance') }}</div>
      <div class="card-content appearance-content">
        <!-- Color themes -->
        <div class="appearance-block">
          <div><span>{{ $t('colorTheme') }}</span></div>
          <div class="theme-swatches">
            <button
              v-for="theme in colorThemes"
              :key="theme.id"
              :class="['swatch', { active: setting.colorTheme === theme.id }]"
              :style="{ background: theme.background }"
              :title="theme.label"
              :aria-label="theme.label"
              type="button"
              :aria-pressed="setting.colorTheme === theme.id"
              @click="applyColorTheme(theme.id)"
            >
              <Icon v-if="setting.colorTheme === theme.id" icon="mingcute:check-fill" width="14" height="14" color="#fff" />
            </button>
            <label class="custom-swatch" :class="{ active: isCustomTheme(setting.colorTheme) }" :style="isCustomTheme(setting.colorTheme) ? { background: customColor } : undefined" :title="$t('customColor')">
              <Icon v-if="!isCustomTheme(setting.colorTheme)" icon="mingcute:palette-line" width="17" height="17" />
              <Icon v-else icon="mingcute:check-fill" width="14" height="14" color="#fff" />
              <input
                type="color"
                :value="customColor"
                :aria-label="$t('customColor')"
                @input="customColor = $event.target.value"
                @change="applyCustomColor($event.target.value)"
              />
            </label>
          </div>
        </div>

        <div class="appearance-block">
          <div><span>{{ $t('loadingAnimation') }}</span></div>
          <div class="loader-options" role="group" :aria-label="$t('loadingAnimation')">
            <button v-for="style in loadingStyles" :key="style.id" type="button" class="loader-option"
                    :aria-pressed="style.id === (setting.loadingStyle || 'orbit')" :disabled="isSaving('loadingStyle')"
                    @click="chooseLoader(style.id)">
              <span class="loader-sample"><Loading :preview="style.id" :size="16" /></span>
              {{ $t(style.label) }}
            </button>
          </div>
        </div>

        <!-- Layout mode -->
        <div class="appearance-block">
          <div><span>{{ $t('layoutMode') }}</span></div>
          <div class="layout-options">
            <button
              v-for="mode in layoutModes"
              :key="mode.id"
              :class="['layout-opt', { active: setting.layoutMode === mode.id }]"
              type="button"
              :aria-pressed="setting.layoutMode === mode.id"
              @click="applyLayoutMode(mode.id)"
            >
              <div v-if="mode.id === 'default'" class="layout-preview lp-default">
                <div class="lp-sidebar">
                  <div class="lp-sb-item lp-sb-full"></div>
                  <div class="lp-sb-item lp-sb-full"></div>
                  <div class="lp-sb-item lp-sb-full"></div>
                </div>
                <div class="lp-content">
                  <div class="lp-top-bar"></div>
                  <div class="lp-body"></div>
                </div>
              </div>
              <div v-else-if="mode.id === 'compact'" class="layout-preview lp-compact">
                <div class="lp-sidebar lp-sidebar-sm">
                  <div class="lp-sb-item lp-sb-dot"></div>
                  <div class="lp-sb-item lp-sb-dot"></div>
                  <div class="lp-sb-item lp-sb-dot"></div>
                </div>
                <div class="lp-content">
                  <div class="lp-top-bar"></div>
                  <div class="lp-body"></div>
                </div>
              </div>
              <div v-else-if="mode.id === 'island'" class="layout-preview lp-island">
                <div class="lp-island-rail">
                  <i></i><i></i><i></i><i></i>
                </div>
                <div class="lp-island-workspace">
                  <div class="lp-island-header"></div>
                  <div class="lp-island-body"></div>
                </div>
              </div>
              <div v-else class="layout-preview lp-top">
                <div class="lp-full-col">
                  <div class="lp-hbar">
                    <span class="lp-h-brand"><i></i><b></b></span>
                    <span class="lp-h-links"><i class="active"></i><i></i><i></i></span>
                    <span class="lp-h-user"></span>
                  </div>
                  <div class="lp-top-bar"></div>
                  <div class="lp-body lp-top-body"><i></i><i></i></div>
                </div>
              </div>
              <span class="tpl-label">{{ mode.label }}</span>
            </button>
          </div>
        </div>

        <!-- Login templates -->
        <div class="appearance-block">
          <div><span>{{ $t('loginTemplate') }}</span></div>
          <div class="template-previews">
            <button
              v-for="tpl in loginTemplates"
              :key="tpl.id"
              :class="['tpl-card', { active: normalizeLoginTemplate(setting.loginTemplate) === tpl.id }]"
              type="button"
              :aria-pressed="normalizeLoginTemplate(setting.loginTemplate) === tpl.id"
              @click="applyLoginTemplate(tpl.id)"
            >
              <div v-if="tpl.id === 'minimal'" class="tpl-preview tpl-minimal"><div class="tpl-card-inner tpl-minimal-card"></div></div>
              <div v-else-if="tpl.id === 'editorial'" class="tpl-preview tpl-editorial"><i></i><b></b><span></span></div>
              <div v-else-if="tpl.id === 'window'" class="tpl-preview tpl-window"><i></i><b></b></div>
              <div v-else-if="tpl.id === 'grid'" class="tpl-preview tpl-grid"><i></i><b></b><span></span></div>
              <div v-else-if="tpl.id === 'envelope'" class="tpl-preview tpl-envelope">
                <div class="tpl-envelope-flap"></div>
                <div class="tpl-envelope-label"></div>
                <div class="tpl-envelope-stamp"></div>
              </div>
              <div v-else-if="tpl.id === 'passport'" class="tpl-preview tpl-passport">
                <div class="tpl-passport-seam"></div>
                <div class="tpl-passport-emblem"></div>
                <div class="tpl-passport-lines"></div>
              </div>
              <span class="tpl-label">{{ tpl.label }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import {computed, defineOptions, ref} from "vue";
import {Icon} from "@iconify/vue";
import {useI18n} from "vue-i18n";
import {LOGIN_TEMPLATES, normalizeLoginTemplate} from '@/config/login-templates.js';
import {useSysSetting} from "../use-sys-setting.js";
import {applyColorTheme as setColorTheme} from '@/utils/color-theme.js';
import Loading from '@/components/loading/index.vue';
import {applyLoadingStyle, loadingStyles} from '@/config/loading-styles.js';

defineOptions({
  name: 'sys-setting-appearance'
})

const {t} = useI18n()
const {setting, editSetting, isSaving} = useSysSetting()
async function chooseLoader(style) {
  if (style === (setting.value.loadingStyle || 'orbit')) return
  setting.value.loadingStyle = style
  if (await editSetting({loadingStyle: style}, false)) applyLoadingStyle(style)
}
const customColor = ref(isCustomTheme(setting.value.colorTheme) ? setting.value.colorTheme : '#6366f1')

const colorThemes = [
  { id: 'indigo',  background: 'linear-gradient(135deg, #6366f1, #4f46e5)', label: 'Indigo'  },
  { id: 'rose',    background: 'linear-gradient(135deg, #f43f5e, #e11d48)', label: 'Rose'    },
  { id: 'emerald', background: 'linear-gradient(135deg, #10b981, #059669)', label: 'Emerald' },
  { id: 'amber',   background: 'linear-gradient(135deg, #f59e0b, #d97706)', label: 'Amber'   },
  { id: 'sky',     background: 'linear-gradient(135deg, #0ea5e9, #0284c7)', label: 'Sky'     },
  { id: 'purple',  background: 'linear-gradient(135deg, #a855f7, #9333ea)', label: 'Purple'  },
]

const layoutModes = computed(() => [
  { id: 'default', label: t('layoutDefault') },
  { id: 'compact', label: t('layoutCompact') },
  { id: 'top',     label: t('layoutTop') },
  { id: 'island',  label: t('layoutIsland') },
])

const loginTemplates = computed(() => LOGIN_TEMPLATES.map(template => ({ id: template.id, label: t(template.label) })))

function applyColorTheme(id) {
  setColorTheme(id)
  setting.value.colorTheme = id
  editSetting({colorTheme: id})
}

function isCustomTheme(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

function applyCustomColor(value) {
  if (!isCustomTheme(value)) return
  customColor.value = value.toLowerCase()
  setting.value.colorTheme = customColor.value
  setColorTheme(customColor.value)
  editSetting({colorTheme: customColor.value})
}

function applyLayoutMode(id) {
  setting.value.layoutMode = id
  editSetting({layoutMode: id})
}

function applyLoginTemplate(id) {
  setting.value.loginTemplate = id
  editSetting({loginTemplate: id})
}
</script>

<style scoped lang="scss">
.loader-options { display: flex; flex-wrap: wrap; gap: 6px; }
.loader-option {
  display: inline-flex; align-items: center; gap: 6px; min-height: 34px;
  padding: 4px 10px 4px 6px; font: inherit; font-size: 13px; cursor: pointer;
  border: 1px solid var(--el-border-color-lighter); border-radius: 7px;
  background: transparent; color: var(--el-text-color-regular);
  &:hover, &[aria-pressed="true"] { border-color: var(--el-color-primary-light-5); color: var(--el-color-primary); }
  &[aria-pressed="true"] { background: var(--el-color-primary-light-9); }
  &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
  &:not(:hover):not(:focus-visible)[aria-pressed="false"] :deep(.xi-loader),
  &:not(:hover):not(:focus-visible)[aria-pressed="false"] :deep(.xi-loader > i),
  &:not(:hover):not(:focus-visible)[aria-pressed="false"] :deep(.xi-loader::after) { animation-play-state: paused; }
}
.loader-sample { width: 32px; display: inline-flex; justify-content: center; align-items: center; }
.appearance-content {
  display: flex !important;
  flex-direction: column;
  gap: 0 !important;
  padding-top: 0 !important;
}

.appearance-block {
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr);
  align-items: center;
  gap: 14px;
  min-width: 0;
  padding: 14px 0;
  border-bottom: 1px solid var(--el-border-color-extra-light);

  &:last-child { border-bottom: 0; }

  > div:first-child {
    font-size: 14px;
    font-weight: 500;
    color: var(--el-text-color-primary);
  }

  > div:last-child {
    justify-content: flex-start;
    justify-self: start;
    width: fit-content;
    max-width: 100%;
    min-width: 0;
    flex-shrink: 1;
  }
}

.theme-swatches {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.swatch {
  position: relative;
  width: 32px;
  height: 32px;
  flex: 0 0 32px;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: border-color 0.15s, transform 0.15s;
  outline: none;

  &:hover { transform: scale(1.06); }

  &.active {
    border-color: var(--el-bg-color);
    outline: 2px solid var(--el-color-primary);
    outline-offset: 1px;
  }
}

.custom-swatch {
  position: relative;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: 0 0 32px;
  overflow: hidden;
  border: 1px solid var(--el-border-color);
  border-radius: 50%;
  color: var(--el-text-color-secondary);
  background: conic-gradient(#f43f5e,#f59e0b,#10b981,#0ea5e9,#a855f7,#f43f5e);
  cursor: pointer;

  &.active {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }

  svg { filter: drop-shadow(0 1px 1px #0005); color: white; }
  input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
  &:focus-within { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
}

.template-previews {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
}

.appearance-block button:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 4px;
}

.tpl-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  background: none;
  border: none;
  cursor: pointer;
  padding: 0;
  outline: none;
  width: 100px;
  flex: 0 0 100px;

  .tpl-preview {
    width: 100px;
    height: 58px;
    border-radius: 8px;
    overflow: hidden;
    border: 2px solid var(--el-border-color-lighter);
    transition: all 0.2s ease;
    position: relative;
  }

  &.active .tpl-preview {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
  }

  &:hover .tpl-preview {
    border-color: var(--el-color-primary-light-5);
    transform: translateY(-2px);
  }
}

.tpl-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}

/* layout mode selector */
.layout-options {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
}

.layout-opt {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  background: none;
  border: none;
  cursor: pointer;
  padding: 0;
  outline: none;
  width: 100px;
  flex: 0 0 100px;

  .layout-preview {
    width: 100px;
    height: 58px;
    border-radius: 8px;
    overflow: hidden;
    border: 2px solid var(--el-border-color-lighter);
    transition: all 0.2s ease;
    display: flex;
    background: var(--el-fill-color-light);
  }

  &.active .layout-preview {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
  }

  &:hover .layout-preview {
    border-color: var(--el-color-primary-light-5);
    transform: translateY(-2px);
  }
}

.lp-sidebar {
  width: 28px;
  background: #1a1a22;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 5px;
}

.lp-sidebar-sm {
  width: 14px;
  align-items: center;
  padding: 8px 3px;
}

.lp-sb-item { border-radius: 2px; background: #3f3f52; }
.lp-sb-full { height: 5px; width: 100%; }
.lp-sb-dot  { height: 5px; width: 5px; border-radius: 50%; }

.lp-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 5px;
  gap: 4px;
}

.lp-top-bar {
  height: 6px;
  background: var(--el-border-color-lighter);
  border-radius: 2px;
}

.lp-body {
  flex: 1;
  background: var(--el-fill-color-extra-light);
  border-radius: 2px;
}

.lp-top { flex-direction: column; }

.lp-full-col {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  padding: 5px;
  gap: 4px;
}

.lp-hbar {
  height: 12px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 3px;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 0 4px;
  flex-shrink: 0;
}

.lp-h-brand {
  display: flex;
  align-items: center;
  gap: 2px;
  width: 22px;
  flex: 0 0 22px;

  i { width: 5px; height: 5px; border-radius: 2px; background: var(--el-color-primary); }
  b { width: 12px; height: 2px; border-radius: 2px; background: var(--el-text-color-placeholder); }
}

.lp-h-links {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: 1;

  i { width: 13px; height: 2px; border-radius: 2px; background: var(--el-border-color); }
  i.active { background: var(--el-color-primary); }
}

.lp-h-user {
  width: 6px;
  height: 6px;
  flex: 0 0 6px;
  border-radius: 50%;
  background: var(--el-fill-color-dark);
}

.lp-top-body {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  padding: 1px 0 0;
  background: transparent;

  i {
    min-height: 12px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 3px;
    background:
      linear-gradient(var(--el-fill-color-dark), var(--el-fill-color-dark)) 3px 3px / 12px 2px no-repeat,
      repeating-linear-gradient(0deg, transparent 0 3px, var(--el-fill-color) 3px 4px) 3px 8px / calc(100% - 6px) calc(100% - 10px) no-repeat,
      var(--el-bg-color);
  }
}

.lp-island {
  gap: 5px;
  padding: 5px;
  background: var(--el-fill-color-extra-light) !important;
}

.lp-island-rail {
  width: 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 5px 3px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 3px;
  background: var(--el-bg-color);
  box-shadow: 0 1px 3px rgba(0,0,0,.05);

  i {
    width: 5px;
    height: 5px;
    border-radius: 1px;
    background: var(--el-text-color-placeholder);

    &:first-child {
      background: var(--el-color-primary);
      box-shadow: -3px 0 0 -2px var(--el-color-primary);
    }
  }
}

.lp-island-workspace {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 5px;
  background: var(--el-bg-color);
  box-shadow: 0 2px 5px rgba(0,0,0,.06);
}

.lp-island-header {
  height: 6px;
  border-radius: 2px;
  background: var(--el-fill-color);
}

.lp-island-body {
  flex: 1;
  border-radius: 3px;
  background: var(--el-fill-color-extra-light);
}

/* minimal preview */
.tpl-minimal {
  background: #f4f5f7;

  .tpl-minimal-card {
    position: absolute;
    top: 17px;
    left: 16px;
    width: 48px;
    height: 34px;
    background:
      linear-gradient(#c7cac7 3px, transparent 3px) 0 0 / 32px 12px no-repeat,
      linear-gradient(#e2e4e1 1px, transparent 1px) 0 13px / 42px 9px repeat-y;
    border: 0;
    border-radius: 0;
    box-shadow: none;
  }
}

/* physical envelope preview */
.tpl-envelope {
  background: #c7b999;

  .tpl-envelope-flap {
    position: absolute;
    inset: 0;
    clip-path: polygon(0 0, 50% 62%, 100% 0);
    background: #d9cdb2;
    border-top: 1px solid #8d8067;
  }

  .tpl-envelope-label {
    position: absolute;
    width: 52px;
    height: 28px;
    left: 22px;
    top: 25px;
    border: 1px dashed #8f8269;
    background:
      linear-gradient(#a49a85 1px, transparent 1px) 7px 8px / 37px 7px repeat-y,
      #eee8d8;
    transform: rotate(1deg);
  }

  .tpl-envelope-stamp {
    position: absolute;
    width: 13px;
    height: 16px;
    right: 8px;
    top: 8px;
    border: 2px dotted var(--el-color-primary);
    background: #eee8d8;
  }
}

/* postal passport preview */
.tpl-passport {
  background: #e2d6b8;
  box-shadow: inset 0 0 0 5px #263f50;

  .tpl-passport-seam {
    position: absolute;
    top: 5px;
    bottom: 5px;
    left: 43%;
    width: 5px;
    border-inline: 1px solid #a99d80;
    background: repeating-linear-gradient(0deg, transparent 0 4px, #a99d80 4px 5px);
  }

  .tpl-passport-emblem {
    position: absolute;
    width: 21px;
    height: 27px;
    left: 11px;
    top: 15px;
    border-radius: 50%;
    background: #263f50;
  }

  .tpl-passport-lines {
    position: absolute;
    top: 13px;
    right: 9px;
    width: 42px;
    height: 38px;
    background: linear-gradient(#8d8775 1px, transparent 1px) 0 0 / 100% 8px repeat-y;
  }
}
/* Thumbnails mirror the three new page compositions. */
.tpl-editorial { background: #f6f1e6; }
.tpl-editorial::before { content: ''; position: absolute; left: 8px; right: 8px; top: 10px; border-top: 3px double #29271f; }
.tpl-editorial i { position: absolute; top: 23px; left: 10px; width: 27px; height: 19px; border-block: 4px solid #29271f; }
.tpl-editorial b { position: absolute; left: 10px; bottom: 6px; width: 12px; height: 12px; border: 1px solid #8a8172; border-radius: 50%; }
.tpl-editorial span { position: absolute; top: 23px; right: 10px; width: 32px; height: 29px; background: repeating-linear-gradient(0deg, transparent 0 8px, #cfc6b5 8px 9px); }
.tpl-window { background: #111a2b; }
.tpl-window::before { content: ''; position: absolute; width: 28px; height: 28px; border-radius: 50%; left: 9px; top: 10px; background: #dddbc7; }
.tpl-window::after { content: ''; position: absolute; width: 28px; height: 28px; border-radius: 50%; left: 16px; top: 5px; background: #111a2b; }
.tpl-window i { position: absolute; z-index: 1; inset: 9px 23px; border: 1px solid #e3dfd1; border-radius: 3px; background: #f5f2e9; }
.tpl-window b { position: absolute; z-index: 2; inset: 21px 31px 16px; background: repeating-linear-gradient(0deg, transparent 0 6px, #a6a99e 6px 7px); }
.tpl-grid { background: #eeeae1; }
.tpl-grid i { position: absolute; left: 10px; top: 14px; width: 33px; height: 38px; border: 1px solid #34332c; background: #fbf9f2; }
.tpl-grid b { position: absolute; right: 10px; top: 17px; width: 20px; height: 20px; border-radius: 50%; background: #c4513a; }
.tpl-grid span { position: absolute; right: 10px; top: 39px; width: 20px; height: 14px; background: #d5aa57; }

@media (max-width: 900px) {
  .appearance-block { grid-template-columns: 96px minmax(0, 1fr); gap: 10px; }
}

@media (max-width: 540px) {
  .appearance-block { grid-template-columns: minmax(0, 1fr); align-items: start; gap: 9px; padding: 12px 0; }
  .theme-swatches { gap: 9px; }
  .template-previews, .layout-options { gap: 10px; }
  .tpl-card, .layout-opt { gap: 6px; }
}
</style>

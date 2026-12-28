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
                <div class="lp-island-header"></div>
                <div class="lp-island-workspace">
                  <div class="lp-island-body"></div>
                </div>
                <div class="lp-island-rail"><i></i><i></i><i></i><i></i><i></i><i></i></div>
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
              <div v-else-if="tpl.id === 'verse'" class="tpl-preview tpl-verse"><i></i></div>
              <div v-else-if="tpl.id === 'crew'" class="tpl-preview tpl-crew"><i></i><b></b><span></span></div>
              <div v-else-if="tpl.id === 'custom'" class="tpl-preview tpl-custom" :style="customBackgroundUrl ? { backgroundImage: `url(${JSON.stringify(customBackgroundUrl)})` } : {}">
                <Icon v-if="!customBackgroundUrl" icon="mingcute:pic-line" width="22" height="22" />
                <div class="tpl-custom-card"></div>
              </div>
              <div v-else class="tpl-preview" :class="'tpl-' + tpl.id"><i></i></div>
              <span class="tpl-label">{{ tpl.label }}</span>
            </button>
          </div>
          <div v-if="setting.loginTemplate === 'custom'" class="custom-background-editor">
            <input
              ref="backgroundInput"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              hidden
              @change="uploadBackground"
            />
            <div class="custom-background-copy">
              <strong>{{ $t('customBackgroundTitle') }}</strong>
              <span>{{ $t('customBackgroundHint') }}</span>
            </div>
            <div class="custom-background-actions">
              <el-button type="primary" :loading="backgroundLoading" :disabled="isSaving('loginTemplate')" @click="backgroundInput?.click()">
                <Icon icon="mingcute:upload-2-line" width="15" height="15" />
                {{ customBackgroundUrl ? $t('replaceImage') : $t('uploadImage') }}
              </el-button>
              <el-button v-if="customBackgroundUrl" :disabled="backgroundLoading || isSaving('loginTemplate')" @click="removeBackground">
                {{ $t('removeImage') }}
              </el-button>
            </div>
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
import {deleteBackground, setBackground} from "@/request/setting.js";
import {compressImage, fileToBase64} from "@/utils/file-utils.js";
import {loginBackgroundUrl} from "@/utils/convert.js";
import {ElMessage} from "element-plus";
import {applyColorTheme as setColorTheme} from '@/utils/color-theme.js';
import Loading from '@/components/loading/index.vue';
import {applyLoadingStyle, loadingStyles} from '@/config/loading-styles.js';

defineOptions({
  name: 'sys-setting-appearance'
})

const {t} = useI18n()
const {setting, editSetting, isSaving, applyExternalSettings} = useSysSetting()
const backgroundInput = ref(null)
const backgroundLoading = ref(false)
const customBackgroundUrl = computed(() => setting.value.loginTemplate === 'custom' ? loginBackgroundUrl(setting.value.background) : '')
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
async function uploadBackground(event) {
  const input = event.target
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  if (!allowedTypes.includes(file.type)) {
    ElMessage({message: t('backgroundTypeError'), type: 'warning', plain: true})
    return
  }
  if (file.size > 10 * 1024 * 1024) {
    ElMessage({message: t('backgroundSizeError'), type: 'warning', plain: true})
    return
  }

  backgroundLoading.value = true
  try {
    const compressed = file.type === 'image/gif'
      ? file
      : await compressImage(file, {convertSize: 1024 * 1024, quality: 0.82})
    const key = await setBackground(await fileToBase64(compressed, true))
    applyExternalSettings({background: key})
    ElMessage({message: t('backgroundUploadSuccess'), type: 'success', plain: true})
  } catch {
    ElMessage({message: t('saveFail'), type: 'error', plain: true})
  } finally {
    backgroundLoading.value = false
  }
}

async function removeBackground() {
  backgroundLoading.value = true
  try {
    await deleteBackground()
    applyExternalSettings({background: ''})
    ElMessage({message: t('backgroundRemoveSuccess'), type: 'success', plain: true})
  } catch {
    ElMessage({message: t('saveFail'), type: 'error', plain: true})
  } finally {
    backgroundLoading.value = false
  }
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

  > div:nth-child(2) {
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
  position: relative;
  flex-direction: column;
  padding: 4px 4px 0;
  gap: 4px;
  background: color-mix(in srgb, var(--el-color-primary) 6%, var(--el-fill-color-extra-light)) !important;
}

.lp-island-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 2px;

  &::before, &::after {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--el-color-primary);
  }
  &::after { background: var(--el-text-color-placeholder); }
}

.lp-island-rail {
  position: absolute;
  bottom: 4px;
  display: flex;
  align-self: center;
  align-items: center;
  gap: 3px;
  padding: 3px 4px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--el-bg-color-overlay) 53%, transparent);
  backdrop-filter: blur(2px);
  box-shadow: 0 1px 4px rgba(0,0,0,.13);

  i {
    width: 4px;
    height: 4px;
    border-radius: 4px;
    background: var(--el-text-color-placeholder);

    &:first-child {
      background: var(--el-color-primary);
      width: 7px;
    }
  }
}

.lp-island-workspace {
  flex: 1;
  display: flex;
  padding: 4px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 5px;
  background: var(--el-bg-color);
  box-shadow: 0 2px 5px rgba(0,0,0,.06);
}

.lp-island-body {
  flex: 1;
  border-radius: 3px;
  background: repeating-linear-gradient(var(--el-fill-color-light) 0 4px, transparent 4px 7px);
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

.tpl-editorial, .tpl-passport, .tpl-grid, .tpl-window, .tpl-envelope {
  i {
    display: block;
    position: absolute;
    right: 9px;
    top: 16px;
    width: 31px;
    height: 24px;
    border-bottom: 5px solid #29383b;
    background: repeating-linear-gradient(#b9b5aa 0 2px,transparent 2px 7px);
  }
}
.tpl-editorial {
  background: #f7f3e8 url('../../login/templates/press.svg') 7px 13px / 38px auto no-repeat;
  &::before { content: ''; position: absolute; inset: 8px 6px auto; border-top: 3px double #29271f; }
  i { top: 19px; }
}
.tpl-window {
  background: #101c38 url('../../login/templates/harbour.svg') center / cover;
  i { border-color: #ffcf88; box-shadow: 0 0 0 6px #0f1c33; background-color: #0f1c33; }
}
.tpl-grid {
  background: #f5f3e9 url('../../login/templates/composition.svg') 51px center / 39px no-repeat;
  i { left: 9px; }
}
.tpl-envelope {
  background: #a6bdb8;
  &::before { content: ''; position: absolute; inset: 12px 9px 5px; background: #e7cda7; }
  i {
    inset: 5px 23px 9px; width: auto; height: auto; border: 0;
    background: #fffdf5 url('../../login/templates/postage.svg') right top / 19px no-repeat;
    &::after { content: ''; position: absolute; bottom: -4px; left: 20px; background: #a63d32; border-radius: 50%; width: 9px; height: 9px; }
  }
}
.tpl-passport {
  background: url('../../login/templates/transit.svg') 7px center / 38px no-repeat, linear-gradient(90deg, #e4ead8 46%, #c1bda5 47%, #f5f1e3 49%);
  box-shadow: inset 0 0 0 5px #174647;
}
.tpl-verse {
  background: #fce3db;
  &::before { content: ''; position: absolute; inset: 6px 10px; background: white; border-radius: 4px; }
  &::after { content: ''; position: absolute; inset: 6px 10px 6px 50%; border-radius: 4px; background: url('../../login/templates/dusk.svg') center / cover; }
}
.tpl-verse i, .tpl-crew i, .tpl-fatfish i {
  position: absolute;
  top: 32px;
  left: 16px;
  width: 25px;
  height: 5px;
  border-radius: 3px;
  background: #d44459;
  box-shadow: 0 -8px #eee, 0 -16px #eee;
}
.tpl-fatfish {
  background: #b6ebff url('../../login/templates/lagoon.svg') center / cover;
  &::after {
    content: '';
    position: absolute;
    width: 46%;
    aspect-ratio: 1;
    left: 4%;
    top: 10%;
    background: url('../../login/templates/fatfish.webp') 0 0 / 200% 200% no-repeat;
  }
  i { left: 60%; background: #1979cd; }
  &::before { content: ''; position: absolute; inset: 6px 6px 6px 53%; border-radius: 4px; background: white; }
}
.tpl-crew {
  background: linear-gradient(90deg, #f0eef9 50%, #fff 50%);
  i { left: 60px; background: #272436; }
  b, span { position: absolute; bottom: 12px; }
  b { left: 12px; width: 14px; height: 26px; background: #7650e5; border-radius: 2px; box-shadow: 11px 5px 0 -2px #272436; }
  span { left: 6px; width: 18px; height: 10px; background: #ff8647; border-radius: 12px 12px 0 0; box-shadow: 21px -2px 0 -1px #ffcc47; }
}

@media (max-width: 900px) {
  .appearance-block { grid-template-columns: 96px minmax(0, 1fr); gap: 10px; }
}

@media (max-width: 540px) {
  .appearance-block { grid-template-columns: minmax(0, 1fr); align-items: start; gap: 9px; padding: 12px 0; }
  .theme-swatches { gap: 9px; }
  .template-previews, .layout-options { gap: 10px; }
  .tpl-card, .layout-opt { gap: 6px; }
}
.tpl-custom {
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #8aa6a2, #293b3a);
  background-position: center;
  background-size: cover;
  color: rgba(255, 255, 255, .85);

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: rgba(8, 14, 15, .2);
  }

  .tpl-custom-card {
    position: absolute;
    z-index: 1;
    right: 9px;
    top: 13px;
    width: 34px;
    height: 38px;
    border: 1px solid rgba(255, 255, 255, .7);
    border-radius: 4px;
    background: rgba(255, 255, 255, .72);
    box-shadow: 0 4px 12px rgba(0, 0, 0, .2);
  }
}

.custom-background-editor {
  grid-column: 2;
  justify-self: start;
  box-sizing: border-box;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  width: 100%;
  max-width: 680px;
  min-width: 0;
  padding: 14px 16px;
  border: 1px dashed var(--el-border-color);
  border-radius: 10px;
  background: var(--el-fill-color-extra-light);
}

.custom-background-copy {
  display: flex;
  flex: 1 1 240px;
  min-width: 0;
  flex-direction: column;
  gap: 3px;

  strong { font-size: 13px; color: var(--el-text-color-primary); }
  span { font-size: 12px; line-height: 1.5; color: var(--el-text-color-secondary); }
}

.custom-background-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-width: 100%;
  flex-shrink: 0;

  :deep(.el-button + .el-button) { margin-left: 0; }

  :deep(.el-button span) { gap: 5px; }
}

@media (max-width: 600px) {
  .custom-background-editor { align-items: stretch; flex-direction: column; }
  .custom-background-copy { flex: 1 1 auto; }
  .custom-background-actions { width: 100%; }
  .custom-background-actions :deep(.el-button) { flex: 1; }
}
@media (max-width: 540px) {
  .custom-background-editor { grid-column: 1; }
}
</style>

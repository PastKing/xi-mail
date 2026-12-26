<template>
  <el-dialog v-model="visible" :title="t('avatarEdit')" width="664px" align-center append-to-body
             class="avatar-editor" destroy-on-close>
    <div class="avatar-studio">
      <div class="avatar-preview">
        <div class="avatar-portrait">
          <UserAvatar :avatar="draft" :size="156" />
        </div>
        <div class="avatar-actions">
          <button type="button" class="avatar-random" @click="draft = generate(draft)">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <g transform="rotate(-14 12 12)"><rect x="3" y="3" width="18" height="18" rx="4"/>
                <path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" stroke-linecap="round" stroke-width="2.8"/>
              </g>
            </svg>{{ t('avatarShuffle') }}
          </button>
          <small>{{ t('avatarLocal') }}</small>
        </div>
      </div>
      <div class="avatar-tools">
        <div class="avatar-tabs">
          <button v-for="tab in tabs" :key="tab.label" type="button" :aria-pressed="active === tab"
                  @click="selectTab(tab)">{{ t(tab.label) }}</button>
        </div>
        <div ref="fields" class="avatar-fields">
          <template v-if="active === tabs[0]">
            <div class="avatar-examples">
              <button v-for="(item,index) in examples" :key="index" type="button" class="avatar-example"
                      :aria-label="t('avatarExample')+' '+(index+1)" :aria-pressed="sameAvatar(item)"
                      @click="draft = {...item}">
                <UserAvatar :avatar="item" :size="68" />
              </button>
            </div>
            <button type="button" class="avatar-link" @click="examples = avatarExamples(draft, false)">
              <Icon icon="mingcute:refresh-2-line" width="15" />{{ t('avatarMore') }}
            </button>
          </template>
          <template v-for="key in active.keys" :key="key">
            <div v-if="showField(key)" class="avatar-field" :data-field="key" role="group" :aria-label="label(key)">
              <span>{{ label(key) }}</span>
              <div v-if="palettes[key]" class="avatar-swatches">
                <button v-for="(value,index) in avatarOptions[key]" :key="value" type="button"
                        :aria-label="label(key)+' '+(value === 'transparent' ? t('avatarClear') : index+1)"
                        :aria-pressed="draft[key] === value" :class="{'is-clear':value === 'transparent'}"
                        :style="{'--swatch':palettes[key][index]}" @click="draft[key] = value"></button>
              </div>
              <div v-else-if="pictures.includes(key)" class="avatar-choices">
                <button v-for="(value,index) in choices(key)" :key="value" type="button"
                        :aria-label="optionLabel(key,index)" :title="optionLabel(key,index)"
                        :aria-pressed="draft[key] === value || (value === 'none' && draft[key] === 'naked')"
                        @click="draft[key] = value">
                  <UserAvatar :avatar="thumbnail(key,value)" :size="46" />
                </button>
              </div>
              <el-switch v-else-if="typeof draft[key] === 'boolean'" v-model="draft[key]" :aria-label="label(key)" />
              <el-select v-else v-model="draft[key]" :aria-label="label(key)">
                <el-option v-for="(value,index) in avatarOptions[key]" :key="value" :value="value" :label="optionLabel(key,index)" />
              </el-select>
            </div>
          </template>
        </div>
      </div>
    </div>
    <template #footer>
      <el-button text class="avatar-restore" @click="draft = {...original}">{{ t('avatarDefault') }}</el-button>
      <el-button @click="visible = false">{{ t('cancel') }}</el-button>
      <el-button type="primary" @click="save">{{ t('save') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import {ref, shallowRef} from 'vue';
import {useI18n} from 'vue-i18n';
import {Icon} from '@iconify/vue';
import UserAvatar from '@/components/UserAvatar.vue';
import {avatarOptions, skinColors} from '@/utils/avatar.js';
import {avatarExamples} from '@/utils/avatar-examples.js';

const props = defineProps({avatar: Object, original: Object, generate: Function});
const emit = defineEmits(['save']);
const {t} = useI18n();
const visible = ref(false), draft = ref({}), fields = ref(null);
const examples = shallowRef([]);
const tabs = [
  {label:'avatarExamples', keys:[]},
  {label:'avatarLook', keys:['hair','hairColor','skin','background','mask']},
  {label:'avatarFace', keys:['eye','eyebrows','withLashes','mouth','lipColor','facialHair']},
  {label:'avatarOutfit', keys:['clothing','clothingColor','clothingGraphic','body','braStraps']},
  {label:'avatarExtras', keys:['accessory','hat','hatColor','faceMask','faceMaskColor']},
];
const active = shallowRef(tabs[0]);
const fabric = ['#fff','#85c5e5','#633749','#89d86f','#d67070','#e8a5c8'];
const palettes = {
  skin: Object.values(skinColors).map(pair => pair[0]), background: avatarOptions.background,
  hairColor: ['#fedc58','#d96e27','#592d3d','#fff','#a56941','#85c5e5','#d69ac7','#4ab749','#dd3e3e','#b256a1'],
  lipColor: ['#dd3e3e','#b256a1','#d69ac7','#5ccbf1','#4ab749'],
  clothingColor: fabric, hatColor: fabric, faceMaskColor: fabric,
};
const pictures = ['hair','clothing','accessory','hat'];
const names = {
  hair: ['Bald','Afro','Balding','Bob','Bun','Buzz','Long','Pixie','Short'],
  eye: ['Smile','Dizzy','Happy','Heart','Twitch','Normal','Simple','Squint','Wink'],
  eyebrows: ['None','Normal','Serious','Lowered','Angry','Concerned'],
  mouth: ['Grin','Lips','Sad','Serious','Open','Tongue'],
  facialHair: ['None','Stubble','Beard'], body: ['Chest','Curved'],
  clothing: ['Shirt','DressShirt','Tank','VNeck','Dress','None'],
  clothingGraphic: ['None','Vue','Nuxt','Redwood','React','Gatsby','GraphQL'],
  accessory: ['None','Round','Tiny','Shades'], hat: ['None','Beanie','Turban'],
};
const label = key => t('avatar' + key[0].toUpperCase() + key.slice(1));
function optionLabel(key,index) {
  const name = names[key][index];
  return key === 'clothingGraphic' && index ? name : t('avatar' + name);
}
function showField(key) {
  if (key === 'braStraps') return draft.value.body === 'breasts';
  if (key === 'clothingGraphic') return !['none','naked'].includes(draft.value.clothing);
  if (key === 'hatColor') return draft.value.hat !== 'none';
  if (key === 'lipColor') return draft.value.mouth === 'lips';
  if (key === 'faceMaskColor') return draft.value.faceMask;
  return true;
}
// The two unstyled clothing values render identically in Beanheads Vue.
function choices(key) {
  return avatarOptions[key].filter(value => value !== 'naked');
}
function thumbnail(key, value) {
  const options = {...draft.value, [key]:value, background:'transparent', mask:false};
  if (key === 'hair') options.hat = 'none';
  return options;
}
function sameAvatar(item) {
  return Object.keys(avatarOptions).every(key => item[key] === draft.value[key]);
}
function selectTab(tab) {
  active.value = tab;
  if (fields.value) fields.value.scrollTop = 0;
}
function open() {
  draft.value = {...props.avatar};
  examples.value = avatarExamples(props.avatar);
  selectTab(tabs[0]);
  visible.value = true;
}
function save() {
  emit('save', draft.value);
  visible.value = false;
}
defineExpose({open});
</script>

<style lang="scss">
.el-dialog.avatar-editor {
  max-width:calc(100vw - 24px);
  max-height:calc(100dvh - 24px);
  display:flex;
  flex-direction:column;
  padding:20px 24px 16px;
  border-radius:16px;
  .el-dialog__header { padding-bottom:16px; }
  .el-dialog__title { font-size:17px; font-weight:600; }
  .el-dialog__body { min-height:0; display:flex; }
  .el-dialog__footer { display:flex; align-items:center; gap:10px; padding-top:16px; }
  .el-button + .el-button { margin-left:0; }
  .el-button { border-radius:8px; }
  .avatar-restore { margin-right:auto; padding-inline:0; color:var(--el-text-color-secondary); }
  .avatar-restore:hover, .avatar-link:hover { color:var(--el-color-primary); background:transparent; }
  .avatar-studio { width:100%; display:grid; grid-template-columns:202px minmax(0,1fr); gap:24px; min-height:0; }
  .avatar-preview {
    display:flex; flex-direction:column; align-items:center; justify-content:center; gap:28px;
    background:var(--el-fill-color-light); border-radius:13px;
  }
  .avatar-portrait { display:flex; align-items:center; justify-content:center; }
  .user-avatar:not(.avatar-cutout) { border-radius:50%; }
  .avatar-actions { text-align:center; }
  .avatar-actions small { display:block; margin-top:10px; color:var(--el-text-color-secondary); font-size:12px; }
  .avatar-random, .avatar-link { display:inline-flex; align-items:center; gap:6px; font-size:13px; cursor:pointer; color:var(--el-text-color-regular); }
  .avatar-random {
    padding:8px 14px; border:1px solid var(--el-border-color-light); border-radius:20px;
    color:var(--el-text-color-primary); background:var(--el-bg-color-overlay);
    &:hover { color:var(--el-color-primary); border-color:var(--el-color-primary-light-5); }
  }
  .avatar-tools { display:flex; flex-direction:column; min-height:0; min-width:0; }
  .avatar-tabs { flex:none; display:flex; border-bottom:1px solid var(--el-border-color-lighter); }
  .avatar-tabs button {
    flex:1; min-width:0; font-size:14px; color:var(--el-text-color-regular); padding:6px 1px 10px;
    cursor:pointer; overflow-wrap:anywhere; position:relative;
    &[aria-pressed=true] { color:var(--el-color-primary); font-weight:600; }
    &[aria-pressed=true]::after { content:''; position:absolute; width:26px; height:3px; background:currentColor; border-radius:3px; left:50%; transform:translateX(-50%); bottom:-1px; }
  }
  .avatar-fields {
    height:318px; min-height:0; overflow:auto; overscroll-behavior:contain;
    display:flex; flex-direction:column; gap:14px; padding:14px 4px 4px;
  }
  .avatar-examples, .avatar-choices {
    display:grid; gap:8px;
    button {
      min-width:0; cursor:pointer; display:grid; place-items:center; border-radius:10px;
      border:1px solid transparent; background:var(--el-fill-color-lighter); padding:3px;
      &:hover { background:var(--el-fill-color); }
      &[aria-pressed=true], &:focus-visible { border-color:var(--el-color-primary); background:var(--el-color-primary-light-9); }
    }
    .user-avatar { max-width:100%; height:auto; }
  }
  .avatar-examples { grid-template-columns:repeat(4,minmax(0,1fr)); flex:none; }
  .avatar-link { align-self:center; padding:4px 10px; }
  .avatar-field {
    display:grid; grid-template-columns:72px minmax(0,1fr); gap:8px; align-items:center; min-height:30px; flex:none;
    > span { color:var(--el-text-color-regular); line-height:1.4; font-size:13px; overflow-wrap:anywhere; }
    .el-switch { justify-self:start; }
  }
  .avatar-choices { grid-template-columns:repeat(5,minmax(0,1fr)); gap:6px; }
  .avatar-field[data-field=clothing] .avatar-choices { grid-template-columns:repeat(3,minmax(0,1fr)); }
  .avatar-swatches {
    display:flex; align-items:center; flex-wrap:wrap; gap:6px 2px;
    button {
      cursor:pointer; display:grid; place-items:center; width:25px; height:27px; border-radius:50%; color:var(--el-color-primary);
      &::before { content:''; width:20px; height:20px; border-radius:50%; background:var(--swatch); box-shadow:inset 0 0 0 1px #80808038; }
      &.is-clear::before { background:linear-gradient(135deg,transparent 46%,var(--el-text-color-secondary) 47% 53%,transparent 54%); }
      &:hover::before, &:focus-visible::before, &[aria-pressed=true]::before { outline:2px solid currentColor; outline-offset:2px; }
      &:hover:not([aria-pressed=true])::before { outline-color:var(--el-color-primary-light-5); }
    }
  }
  @media (max-width:660px) and (min-height:501px), (max-width:540px) {
    padding:16px;
    .el-dialog__header { padding-bottom:12px; }
    .avatar-studio { display:flex; flex-direction:column; gap:12px; }
    .avatar-preview { padding:10px; flex:none; flex-direction:row; gap:20px; }
    .avatar-preview .user-avatar { width:92px; height:92px; }
    .avatar-actions small { margin-top:6px; }
    .avatar-field { grid-template-columns:62px minmax(0,1fr); gap:6px; }
    .avatar-choices { gap:4px; }
    .avatar-choices button { padding:1px; }
    .avatar-tabs button { font-size:13px; }
    .avatar-examples { gap:6px; }
    .avatar-fields { gap:10px; height:310px; padding-top:12px; }
    .el-dialog__footer { padding-top:12px; }
    .el-dialog__footer .el-button { padding-inline:9px; }
    .avatar-swatches {
      display:grid; grid-template-columns:repeat(11,minmax(0,28px)); gap:3px 0;
      button {
        width:100%; height:28px;
        &::before { width:18px; height:18px; }
        &:hover::before, &:focus-visible::before, &[aria-pressed=true]::before { outline-offset:1px; }
      }
    }
  }
  @media (max-width:374px) {
    .avatar-swatches { grid-template-columns:repeat(6,minmax(0,32px)); }
  }
  @media (max-height:500px) {
    padding:12px 16px;
    .el-dialog__header { padding-bottom:8px; }
    .el-dialog__footer { padding-top:8px; }
    .avatar-studio { grid-template-columns:150px minmax(0,1fr); gap:14px; }
    .avatar-preview { gap:8px; }
    .avatar-preview .user-avatar { width:78px; height:78px; }
    .avatar-actions small { display:none; }
  }
}
</style>

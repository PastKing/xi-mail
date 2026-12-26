<template>
  <Beanhead
    v-bind="features"
    v-avatar-mask="avatar.mask"
    class="user-avatar"
    :class="{ 'avatar-cutout': avatar.mask || avatar.background === 'transparent' }"
    :width="size"
    :height="size"
    :style="{ backgroundColor: avatar.mask ? 'transparent' : avatar.background, '--skin': palette[0], '--skin-shadow': palette[1], '--avatar-disc': avatar.background === 'transparent' ? '#85c5e5' : avatar.background }"
    aria-hidden="true"
    focusable="false"
  />
</template>

<script setup>
import {computed, useId} from 'vue';
import {Beanhead} from 'beanheads-vue';
import {skinColors} from '@/utils/avatar.js';
const props = defineProps({avatar:{type:Object,required:true},size:{type:Number,default:32}});
const palette = computed(() => skinColors[props.avatar.skin]);
// The library hardcodes id="mask". Keep each preview's mask local to its SVG.
const maskId = 'avatar-' + useId();
function scopeMask(svg, binding) {
  if (!binding.value) return;
  svg.querySelector('mask')?.setAttribute('id', maskId);
  svg.querySelector('g[mask]')?.setAttribute('mask', 'url(#' + maskId + ')');
}
const vAvatarMask = {mounted: scopeMask, updated: scopeMask};
// Beanheads shares skin state across instances. Use a single base and
// recolor only its two skin fills per SVG, so previews never change the header.
const features = computed(() => {
  const { background, ...options } = props.avatar;
  return { ...options, skin: 'light' };
});
</script>

<style scoped>
.user-avatar { display:block; flex-shrink:0; overflow:hidden; border-radius:inherit; }
.user-avatar.avatar-cutout { border-radius:0; }
.user-avatar :deep(g[mask] > circle:first-child) { fill:var(--avatar-disc); }
.user-avatar :deep([fill="#fdd2b2" i]) { fill:var(--skin); }
.user-avatar :deep([fill="#f3ab98" i]) { fill:var(--skin-shadow); }
</style>

<template>
  <Beanhead
    v-bind="features"
    class="user-avatar"
    :width="size"
    :height="size"
    :style="{ backgroundColor: avatar.background }"
    aria-hidden="true"
    focusable="false"
  />
</template>

<script setup>
import {computed} from 'vue';
import {Beanhead} from 'beanheads-vue';
import {createAvatar} from '@/utils/avatar.js';
const props = defineProps({seed:{type:String,required:true},size:{type:Number,default:32}});
const avatar = computed(() => createAvatar(props.seed));
const features = computed(() => {
  const { background, ...options } = avatar.value;
  return options;
});
</script>

<style scoped>
.user-avatar { display:block; flex-shrink:0; overflow:hidden; border-radius:inherit; }
</style>

<template>
  <span class="notice-status" :class="'is-'+type">{{ $t(label) }}</span>
</template>

<script setup>
import {computed} from 'vue'
import {noticeTypes} from '@/utils/notice.js'
const props = defineProps({type:String})
const label = computed(() => noticeTypes.find(([key]) => key === props.type)?.[1] || 'noticeDefault')
</script>

<style scoped>
.notice-status { display:inline-flex; align-items:center; gap:5px; white-space:nowrap; font-size:12px; line-height:20px; color:var(--el-text-color-secondary); }
.notice-status::before { content:''; width:6px; height:6px; border-radius:50%; background:currentColor; }
.is-ongoing { color:var(--el-color-primary); }
.is-success { color:var(--el-color-success); }
.is-warning { color:var(--el-color-warning); }
.is-error { color:var(--el-color-danger); }
</style>

<template>
  <span class="xi-loader" :data-preview="preview" :style="{fontSize: size + 'px'}"
        :role="preview ? undefined : 'status'" :aria-label="preview ? undefined : $t('loadingIndicator')"
        :aria-hidden="preview ? 'true' : undefined"><i v-for="n in 4" :key="n"></i></span>
</template>

<script setup>
defineProps({
  size: { type: Number, default: 30 },
  preview: String,
})
</script>

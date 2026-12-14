<template>
  <el-dropdown-menu>
    <el-dropdown-item v-if="hasPerm('role:set')" @click="emit('edit', role)">
      <span class="role-menu-item">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m15 5 2-2a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20l-6 1 1-6L15 5Zm0 0 4 4" />
        </svg>
        {{ $t(contextual ? 'changeRoleTitle' : 'change') }}
      </span>
    </el-dropdown-item>
    <el-dropdown-item v-if="hasPerm('role:set')" :disabled="!!role.isDefault" @click="emit('setDefault', role)">
      <span class="role-menu-item">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9Z" />
        </svg>
        {{ $t('roleSetDefault') }}
      </span>
    </el-dropdown-item>
    <el-dropdown-item v-if="hasPerm('role:delete')" :disabled="!!role.isDefault" @click="emit('remove', role)">
      <span class="role-menu-item">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 6h18M9 6V3h6v3M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7" />
        </svg>
        {{ $t(contextual ? 'roleDeleteTitle' : 'delete') }}
      </span>
    </el-dropdown-item>
  </el-dropdown-menu>
</template>

<script setup>
import { hasPerm } from '@/perm/perm.js'

defineProps({ role: {type: Object, required: true}, contextual: Boolean })
const emit = defineEmits(['edit', 'setDefault', 'remove'])
</script>

<style scoped>
.role-menu-item { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
.role-menu-item svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>

<template>
  <div class="perm-box">
    <div class="header-actions page-action-strip">
      <el-tooltip v-if="hasPerm('role:add')" :content="$t('addItem')" placement="bottom" :trigger-keys="[]"><button type="button" class="xi-icon-button" :aria-label="$t('addItem')" @click="openAddRole"><Icon icon="mingcute:add-line" width="18" height="18" /></button></el-tooltip>
      <el-tooltip :content="$t('refresh')" placement="bottom" :trigger-keys="[]"><button type="button" class="xi-icon-button" :aria-label="$t('refresh')" @click="refresh"><Icon icon="mingcute:refresh-2-line" width="18" height="18" /></button></el-tooltip>
    </div>
    <el-scrollbar class="perm-scrollbar" @scroll="closeRoleMenu">
      <div class="loading" :class="tableLoading ? 'loading-show' : 'loading-hide'"
           :style="first ? 'background: transparent' : ''">
        <loading/>
      </div>

      <!-- 桌面端：表格 -->
      <el-table v-if="!isMobile" :data="roles" style="height: 100%;" :empty-text="''"
                @cell-contextmenu="onRoleContext" :row-class-name="roleRowClass">
        <el-table-column width="10"/>
        <el-table-column :label="$t('role')" prop="name" min-width="200">
          <template #default="props">
            <div class="role-name">
              <span>{{ props.row.name }}</span>
              <span v-if="props.row.isDefault"><el-tag class="def-tag">{{ $t('default') }}</el-tag></span>
            </div>
          </template>
        </el-table-column>
        <el-table-column :label="$t('order')" width="80" prop="sort"/>
        <el-table-column :label="$t('permLevel')" width="80" prop="level"/>
        <el-table-column v-if="desShow" :label="$t('description')" min-width="200" prop="description">
          <template #default="props">
            <div class="description"><span>{{ props.row.description }}</span></div>
          </template>
        </el-table-column>
        <el-table-column v-if="canManageRoles" :label="$t('tabSetting')" width="90">
          <template #default="props">
            <el-dropdown trigger="click" placement="bottom-end" :popper-options="rightEdgePopper">
              <el-button size="small" type="primary">{{ $t('action') }}</el-button>
              <template #dropdown>
                <RoleMenu :role="props.row" v-on="roleActions" />
              </template>
            </el-dropdown>
          </template>
        </el-table-column>
      </el-table>

      <!-- 移动端：卡片列表 -->
      <div v-else class="role-card-list">
        <div v-for="row in roles" :key="row.roleId" class="role-card"
             :class="roleRowClass({row})" @contextmenu="openRoleMenu(row, $event)">
          <div class="role-card-main">
            <div class="role-card-name">
              <span>{{ row.name }}</span>
              <el-tag v-if="row.isDefault" class="def-tag" size="small">{{ $t('default') }}</el-tag>
            </div>
            <div class="role-card-meta">
              <span class="meta-item">
                <span class="meta-label">{{ $t('permLevel') }}</span>
                <span class="meta-value">{{ row.level }}</span>
              </span>
              <span v-if="row.description" class="meta-item meta-desc">{{ row.description }}</span>
            </div>
          </div>
          <div v-if="canManageRoles" class="role-card-actions">
            <el-dropdown trigger="click" placement="bottom-end" :popper-options="rightEdgePopper">
              <el-button size="small" type="primary">{{ $t('action') }}</el-button>
              <template #dropdown>
                <RoleMenu :role="row" v-on="roleActions" />
              </template>
            </el-dropdown>
          </div>
        </div>
        <div v-if="!tableLoading && roles.length === 0" class="role-empty">{{ $t('noMessagesFound') }}</div>
      </div>
    </el-scrollbar>
    <el-dropdown v-if="canManageRoles" ref="contextMenu" virtual-triggering :virtual-ref="menuAnchor"
                 trigger="contextmenu" placement="bottom-start" :show-arrow="false"
                 :popper-options="contextMenuOptions"
                 @visible-change="menuVisible = $event">
      <template #dropdown>
        <RoleMenu v-if="menuRole" :role="menuRole" contextual v-on="roleActions" />
      </template>
    </el-dropdown>
    <el-dialog top="5vh" class="dialog" v-model="roleFormShow" @closed="resetForm" :width="dialogWidth">
      <template #header>
        <span style="font-size: 18px">{{ dialogType.title }}</span>
        <el-popover
            width="min(340px, calc(100vw - 20px))"
            :popper-options="rightEdgePopper"
            :popper-style="{ maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto' }"
            :title="t('featDesc')"
            placement="bottom"
        >
          <template #reference>
            <Icon class="warning" icon="mingcute:information-line" width="18" height="18"/>
          </template>
          <div style="font-weight: bold;;margin-bottom: 2px;">{{ t('emailInterception') }}</div>
          <div>{{ t('emailInterceptionDesc') }}</div>
          <div style="font-weight: bold;;margin-top: 10px;margin-bottom: 2px;">{{ t('availableDomains') }}</div>
          <div>
            {{ t('availableDomainsDesc') }}
          </div>
        </el-popover>
      </template>
      <div class="dialog-box">
        <el-input class="dialog-input" v-model="form.name" type="text" :maxlength="12" :placeholder="$t('roleName')"
                  autocomplete="off"/>
        <el-input class="dialog-input" v-model="form.description" :maxlength="30" type="text"
                  :placeholder="$t('description')" autocomplete="off"/>
        <el-input-tag class="dialog-input" tag-type="warning" v-model="form.banEmail"
                      @add-tag="banEmailAddTag" type="text" :placeholder="$t('emailInterception')" autocomplete="off"/>
        <div class="role-domain-policy dialog-input">
          <div class="role-domain-heading"><span>{{ $t('availableDomains') }}</span>
            <el-select v-model="form.availDomainMode" :aria-label="$t('roleDomainMode')">
              <el-option :label="$t('roleDomainWhitelist')" value="whitelist" />
              <el-option :label="$t('roleDomainBlacklist')" value="blacklist" />
            </el-select>
          </div>
          <p>{{ $t(form.availDomainMode === 'blacklist' ? 'roleDomainBlacklistHint' : 'roleDomainWhitelistHint') }}</p>
          <el-select
            v-model="form.availDomain"
            :aria-label="$t('availableDomains')"
            multiple
            filterable
            default-first-option
            collapse-tags
            collapse-tags-tooltip
            :max-collapse-tags="3"
            :reserve-keyword="false"
            :tag-type="form.availDomainMode === 'blacklist' ? 'warning' : 'success'"
            :placeholder="$t(form.availDomainMode === 'blacklist' ? 'roleDomainExcluded' : 'roleDomainAllowed')"
        >
          <el-option
              v-for="item in domainOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
          />
        </el-select>
        </div>
        <div class="dialog-input labeled-input">
          <span class="input-label">{{ $t('order') }}</span>
          <el-input-number :min="0" :max="9999" v-model.number="form.sort"
                           controls-position="right" autocomplete="off"/>
        </div>
        <div class="dialog-input labeled-input">
          <div class="label-with-desc">
            <span class="input-label">{{ $t('permLevel') }}</span>
            <span class="input-desc">{{ $t('permLevelDesc') }}</span>
          </div>
          <el-input-number :min="1" :max="9999" v-model.number="form.level"
                           controls-position="right" autocomplete="off"/>
        </div>
        <el-radio-group v-model="expand" size="small" @change="expandChange" class="perm-expand">
          <el-radio-button :label="$t('expand')" :value="true"/>
          <el-radio-button :label="$t('collapse')" :value="false"/>
        </el-radio-group>
        <el-tree
            :expand-on-click-node="false"
            :check-on-click-node="false"
            ref="tree"
            :data="treeList"
            show-checkbox
            node-key="permId"
            :default-expand-all="expand"
            :props="{
              label: 'name'
            }"
        >
          <template #default="{ node, data }">
            <div>
              <span>{{ node.label }}</span>
              <span class="send-num" v-if="data.permKey === 'email:send'" @click.stop>
                <el-input-number v-if="form.sendType === 'day' || form.sendType === 'count'" v-model="form.sendCount" controls-position="right" :min="0" :max="99999" size="small"
                                 :placeholder="$t('total')">
                </el-input-number>
                  <el-select v-model="form.sendType" placeholder="Select" size="small"
                             :style="`width: ${ locale === 'zh' ? 65 : 85 }px;margin-left: 5px;`">
                    <el-option :label="$t('total')" value="count"/>
                    <el-option :label="$t('daily')" value="day"/>
                    <el-option :label="$t('internal')" value="internal"/>
                    <el-option :label="$t('btnBan')" value="ban"/>
                  </el-select>
              </span>
              <span class="send-num" v-if="data.permKey === 'account:add'" @click.stop>
                <el-input-number v-model="form.accountCount" controls-position="right" :min="0" :max="99999"
                                 size="small" :placeholder="$t('total')">
                </el-input-number>
              </span>
            </div>
          </template>
        </el-tree>
        <el-button class="btn" type="primary" :loading="permLoading" @click="roleFormClick"
        >{{ $t('save') }}
        </el-button>
      </div>
    </el-dialog>
  </div>
</template>
<script setup>
import {Icon} from "@iconify/vue";
import {defineOptions, nextTick, reactive, ref, computed} from "vue";
import {roleAdd, roleDelete, rolePermTree, roleRoleList, roleSet, roleSetDef} from "@/request/role.js";
import loading from '@/components/loading/index.vue';
import RoleMenu from './RoleMenu.vue';
import { rightEdgePopper } from '@/config/toolbar-popper.js';
import {hasPerm} from '@/perm/perm.js';
import {useRoleStore} from "@/store/role.js";
import {useUserStore} from "@/store/user.js";
import {useSettingStore} from "@/store/setting.js";
import {isEmail, isDomain} from "@/utils/verify-utils.js";
import {useI18n} from "vue-i18n";

defineOptions({
  name: 'role'
})

const settingStore = useSettingStore();
const {t, locale} = useI18n();
const userStore = useUserStore();
const roleStore = useRoleStore();
const roleFormShow = ref(false)
const treeList = reactive([])
const roles = ref([])
const canManageRoles = computed(() => hasPerm('role:set') || hasPerm('role:delete'))
const roleActions = { edit: openRoleSet, setDefault: setDef, remove: delRole }
const contextMenu = ref(null)
const menuRole = ref(null)
const menuVisible = ref(false)
const menuPosition = ref(new DOMRect())
const menuAnchor = { getBoundingClientRect: () => menuPosition.value }
const contextMenuOptions = {
  strategy: 'fixed',
  modifiers: [
    {name: 'offset', options: {offset: [0, 0]}},
    {name: 'preventOverflow', options: {padding: 8, altAxis: true}},
    {name: 'flip', options: {padding: 8, fallbackPlacements: ['bottom-end', 'top-start', 'top-end']}},
  ],
}

function roleRowClass({row}) {
  return menuVisible.value && row.roleId === menuRole.value?.roleId ? 'role-menu-active' : ''
}

function onRoleContext(row, column, cell, event) {
  openRoleMenu(row, event)
}

async function openRoleMenu(role, event) {
  if (!canManageRoles.value) return
  event.preventDefault()
  menuRole.value = role
  menuPosition.value = new DOMRect(event.clientX, event.clientY)
  await nextTick()
  contextMenu.value?.handleOpen()
}

function closeRoleMenu() {
  contextMenu.value?.handleClose()
}

const tree = ref({})
const permLoading = ref(false)
const tableLoading = ref(false)
const desShow = ref(true)
const isMobile = ref(false)
const dialogWidth = computed(() => window.innerWidth < 500 ? '95%' : window.innerWidth < 768 ? '85%' : '50%')
const first = ref(true)

const dialogType = reactive({
  title: '',
  type: ''
})

const form = reactive({
  name: null,
  description: null,
  banEmail: [],
  sendType: 'count',
  sendCount: 0,
  accountCount: 0,
  sort: 0,
  level: 100,
  isDefault: 0,
  availDomain: [],
  availDomainMode: 'whitelist',
})

const domainOptions = computed(() => [...new Set([
  ...(settingStore.domainList || []).map(domain => domain.replace(/^@/, '')),
  ...form.availDomain,
])].map(domain => ({label:domain, value:domain})))

const expand = ref(false)

let chooseRole = {}

refresh()

rolePermTree().then(tree => {
  treeList.push(...tree)
})

function banEmailAddTag(val) {
  const emails = Array.from(new Set(
      val.split(/[,，]/).map(item => item.trim()).filter(item => item)
  ));

  form.banEmail.splice(form.banEmail.length - 1, 1)

  emails.forEach(email => {
    if ((isEmail(email) || isDomain(email) || email === '*') && !form.banEmail.includes(email)) {
      form.banEmail.push(email)
    }
  })
}


function roleFormClick() {
  if (dialogType.type === 'add') {
    addRole()
  } else {
    setRole()
  }
}

function setDef(role) {
  if (role.isDefault || !hasPerm('role:set')) return
  roleSetDef(role.roleId).then(() => {
    ElMessage({
      message: t('saveSuccessMsg'),
      type: "success",
      plain: true
    })
    getRoleList()
  })
}

async function delRole(role) {
  if (role.isDefault || !hasPerm('role:delete')) return
  try {
    await ElMessageBox.confirm(t('roleDeleteConfirm', {name: role.name}), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      type: 'warning'
    })
  } catch (action) {
    if (action === 'cancel' || action === 'close') return
    throw action
  }
  await roleDelete(role.roleId)
  ElMessage({message: t('delSuccessMsg'), type: 'success', plain: true})
  getRoleList()
  userStore.refreshUserList()
  roleStore.refreshSelect()
}

function expandChange(e) {
  if (e) {
    const nodes = tree.value?.store.nodesMap;
    for (const key in nodes) {
      nodes[key].expanded = true;
    }
  } else {
    const nodes = tree.value?.store.nodesMap;
    for (const key in nodes) {
      nodes[key].expanded = false;
    }
  }

}

function setRole() {

  if (!form.name) {
    ElMessage({
      message: t('emptyRoleNameMsg'),
      type: "error",
      plain: true
    })
    return
  }

  const params = {...form, roleId: chooseRole.roleId}
  const checkedId = tree.value.getCheckedKeys()
  const halfId = tree.value.getHalfCheckedKeys()
  params.permIds = [...checkedId, ...halfId]

  permLoading.value = true
  roleSet(params).then(() => {
    ElMessage({
      message: t('saveSuccessMsg'),
      type: "success",
      plain: true
    })

    const names = roles.value.map(role => role.name)

    if (!names.includes(params.name)) {
      roleStore.refreshSelect()
    }

    roleFormShow.value = false
    getRoleList()
  }).finally(() => {
    permLoading.value = false
  })
}

function resetForm() {
  form.name = null
  form.description = null
  form.sort = 0
  form.level = 100
  form.sendType = 'count'
  form.sendCount = 0
  form.accountCount = 0
  form.banEmail = []
  form.availDomain = []
  form.availDomainMode = 'whitelist'
  tree.value.setCheckedKeys([])
}

function openRoleSet(role) {
  chooseRole = role
  dialogType.title = t('changeRoleTitle')
  dialogType.type = 'set'
  roleFormShow.value = true
  form.sort = role.sort
  form.level = role.level || 100
  form.name = role.name
  form.description = role.description
  form.sendType = role.sendType
  form.sendCount = role.sendCount
  form.accountCount = role.accountCount
  form.banEmail = [...(role.banEmail || [])]
  form.availDomain = [...(role.availDomain || [])]
  form.availDomainMode = role.availDomainMode || 'whitelist'
  nextTick(() => {
    tree.value.setCheckedKeys(role.permIds)
  })
}


function openAddRole() {
  dialogType.title = t('addRoleTitle')
  dialogType.type = 'add'
  roleFormShow.value = true
}

function addRole() {
  const params = {...form}
  const checkedId = tree.value.getCheckedKeys()
  const halfId = tree.value.getHalfCheckedKeys()
  params.permIds = [...checkedId, ...halfId]

  permLoading.value = true
  roleAdd(params).then(() => {
    ElMessage({
      message: t('addSuccessMsg'),
      type: "success",
      plain: true
    })
    roleFormShow.value = false
    getRoleList()
    roleStore.refreshSelect()
  }).finally(() => {
    permLoading.value = false
  })
}


function refresh() {
  closeRoleMenu()
  tableLoading.value = true
  getRoleList()
}

function getRoleList() {
  roleRoleList().then(list => {
    roles.value = list
  }).finally(() => {
    tableLoading.value = false
    setTimeout(() => {
      first.value = false
    }, 200)
  })
}

function adjustWidth() {
  closeRoleMenu()
  const w = window.innerWidth
  desShow.value = w > 767
  isMobile.value = w <= 640
}

adjustWidth()

window.onresize = () => {
  adjustWidth()
};


</script>
<style scoped lang="scss">
.role-domain-heading { display:flex; align-items:center; justify-content:space-between; gap:12px; font-size:14px; color:var(--el-text-color-primary); }
.role-domain-heading > .el-select { width:112px; flex:0 0 112px; }
.role-domain-policy > p { margin:7px 0 10px; color:var(--el-text-color-secondary); font-size:12px; line-height:1.6; }

.perm-box {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  width: 100%;

  .perm-scrollbar {
    flex: 1;
    min-height: 0;
  }
}

.role-card-list {
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.role-card.role-menu-active,
:deep(.el-table tr.role-menu-active > td.el-table__cell) {
  background: var(--el-color-primary-light-9);
}

.role-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-bg-color);
  gap: 12px;

  .role-card-main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .role-card-name {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 500;
    color: var(--el-text-color-primary);

    span:first-child {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .role-card-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .meta-item {
    display: flex;
    align-items: center;
    gap: 3px;
  }

  .meta-label {
    color: var(--el-text-color-placeholder);
  }

  .meta-value {
    font-weight: 500;
    color: var(--el-text-color-regular);
  }

  .meta-desc {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 160px;
  }

  .role-card-actions {
    flex-shrink: 0;
  }
}

.role-empty {
  text-align: center;
  padding: 40px 0;
  color: var(--el-text-color-secondary);
  font-size: 14px;
}

.send-num {
  margin-left: 10px;

  .el-input-number {
    width: 95px;
  }
}

.def-tag {
  margin-left: 10px;
  height: 20px;
}

.header-actions {
  flex-shrink: 0;
  padding: 10px 16px;
  display: flex;
  align-items: center;
  gap: var(--mobile-toolbar-gap, 12px);
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 18px;

  .search {
    :deep(.el-input-group) {
      height: 28px;
    }

    :deep(.el-input__inner) {
      height: 28px;
    }
  }

}

.warning {
  position: relative;
  left: 5px;
  top: 2px;
  color: gray;
  cursor: pointer;
}

:deep(.description) {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.loading {
  height: calc(100% - 41px);
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  position: absolute;
  background: var(--loadding-background);
  z-index: 2;
}

.loading-show {
  transition: all 200ms ease 200ms;
  opacity: 1;
}

.loading-hide {
  pointer-events: none;
  transition: var(--loading-hide-transition);
  opacity: 0;
}

.role-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.description {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}


:deep(.el-segmented--small .el-segmented__item) {
  border-radius: 8px !important;
  overflow: hidden;
}

.dialog-box {
  .dialog-input {
    margin-bottom: 15px !important;
  }
}

.labeled-input {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;

  .el-input-number {
    width: 150px;
    flex-shrink: 0;
  }
}

.label-with-desc {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.input-label {
  font-size: 14px;
  white-space: nowrap;
}

.input-desc {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.3;
}

.perm-expand {
  margin-bottom: 5px;
  --el-border-radius-base: 4px;
  position: relative;
  bottom: 5px;
}


:deep(.el-dialog) {
  margin-bottom: 20px !important;
  width: 460px !important;
  @media (max-width: 500px) {
    width: calc(100% - 40px) !important;
    margin-right: 20px !important;
    margin-left: 20px !important;

  }
}

:deep(.el-scrollbar__view) {
  height: 100%;
}

.btn {
  width: 100%;
  margin-top: 15px;
}
</style>

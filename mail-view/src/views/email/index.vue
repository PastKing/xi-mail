<template>
 <div class="personal-mail-page">
  <emailScroll ref="scroll"
               :cancel-success="cancelStar"
               :star-success="addStar"
               :getEmailList="getEmailList"
               :emailDelete="emailDelete"
               :star-add="starAdd"
               :star-cancel="starCancel"
               :time-sort="params.timeSort"
               :email-read="emailRead"
               :show-unread="true"
               @jump="jumpContent"
  >
    <template #tools>
      <MailSearchBar v-model="searchFilters" @search="applySearch" />
      <el-tooltip :content="$t('sortByTime')" placement="top">
        <button type="button" class="xi-icon-button" :aria-label="$t('sortByTime')" @click="changeTimeSort"><Icon :icon="params.timeSort ? 'mingcute:sort-ascending-line' : 'mingcute:sort-descending-line'" width="18" height="18" /></button>
      </el-tooltip>
    </template>

  </emailScroll>
 </div>
</template>

<script setup>
import {useAccountStore} from "@/store/account.js";
import {useEmailStore} from "@/store/email.js";
import {useSettingStore} from "@/store/setting.js";
import emailScroll from "@/components/email-scroll/index.vue"
import MailSearchBar from '@/components/MailSearchBar.vue';
import {emailList, emailDelete, emailLatest, emailRead} from "@/request/email.js";
import {starAdd, starCancel} from "@/request/star.js";
import {defineOptions, h, onMounted, onUnmounted, reactive, ref, watch} from "vue";
import {sleep} from "@/utils/time-utils.js";
import {notifyNewEmail, requestNotifyPermission} from "@/utils/email-notify.js";
import router from "@/router/index.js";
import {Icon} from "@iconify/vue";
import { useRoute } from 'vue-router'

defineOptions({
  name: 'email'
})

const route = useRoute();
const emailStore = useEmailStore();
const accountStore = useAccountStore();
const settingStore = useSettingStore();
const scroll = ref({})
const searchFilters = ref({});
function applySearch() { scroll.value.refreshList?.(); }
let disposed = false;
onUnmounted(() => { disposed = true; });
const params = reactive({
  timeSort: 0,
})

onMounted(() => {
  emailStore.emailScroll = scroll;
  if (notifyOpen()) {
    requestNotifyPermission()
  }
  latest()
})


watch(() => accountStore.currentAccountId, () => {
  scroll.value.refreshList();
})

function changeTimeSort() {
  params.timeSort = params.timeSort ? 0 : 1
  scroll.value.refreshList();
}

function jumpContent(email) {
  emailStore.contentData.email = email
  emailStore.contentData.delType = 'logic'
  emailStore.contentData.showUnread = true
  emailStore.contentData.showStar = true
  emailStore.contentData.showReply = true
  router.push('/message')
}


function notifyOpen() {
  return settingStore.settings.newEmailNotify === 0
}

async function latest() {
  while (!disposed) {

    let autoRefresh = settingStore.settings.autoRefresh;
    await sleep(autoRefresh > 1 ? autoRefresh * 1000 : 3000);
    if (disposed) return;

    if (route.name !== 'email') {
      continue;
    }

    // 页面不可见时降频：开启新邮件通知则最长 60 秒轮询一次，否则暂停请求
    if (document.hidden) {
      let waited = 0;
      while (!disposed && document.hidden && waited < 60000) {
        await sleep(1000);
        waited += 1000;
      }
      if (document.hidden && !notifyOpen()) {
        continue;
      }
    }

    const snapshot = scroll.value?.latestEmail
    if (!snapshot) continue

    if (!scroll.value.firstLoad && autoRefresh > 1) {
      try {
        const accountId = accountStore.currentAccountId
        const allReceive = snapshot.allReceive
        const curTimeSort = params.timeSort
        const filters = { ...searchFilters.value }, filterKey = JSON.stringify(filters);
        if (accountId !== snapshot.reqAccountId) continue
        const result = await emailLatest(snapshot.emailId, accountId, allReceive, filters)
        if (disposed || filterKey !== JSON.stringify(searchFilters.value) || accountId !== accountStore.currentAccountId ||
          params.timeSort !== curTimeSort || allReceive !== accountStore.currentAccount?.allReceive) continue

        const added = scroll.value.applyPoll(snapshot, result)
        if (notifyOpen()) {
          for (const email of added) notifyNewEmail(email, { onClick: () => jumpContent(email) })
        }
      } catch (e) {
        if (e.code === 401 || e.code === 403) {
          settingStore.settings.autoRefresh = 0;
        }
        console.error(e)
      }
    }
  }
}

function addStar(email) {
  emailStore.starScroll?.addItem(email)
}

function cancelStar(email) {
  emailStore.starScroll?.deleteEmail([email.emailId])
}

function getEmailList(emailId, size) {
  const accountId =  accountStore.currentAccountId;
  const allReceive = accountStore.currentAccount?.allReceive;
  return emailList(accountId, allReceive, emailId, params.timeSort, size, 0, searchFilters.value).then(data => {
    if (data.latestEmail) { data.latestEmail.reqAccountId = accountId; data.latestEmail.allReceive = allReceive; }
    return data;
  })
}

</script>
<style>
.icon {
  cursor: pointer;
}
</style>

<template>
  <div class="send" v-show="show">
    <div class="write-box">
      <div class="title">
        <div class="title-left">
          <span class="title-text"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15.8 3.2 1-1a2.2 2.2 0 0 1 3.1 0l1.9 1.9a2.2 2.2 0 0 1 0 3.1l-1 1-5-5Zm-1.4 1.4 5 5L8.6 20.4l-5.7 1.3 1.3-5.7L14.4 4.6Z" /></svg></span>
          <span>{{ form.sendType === 'reply' ? $t('reply') : form.sendType === 'forward' ? $t('forward') : $t('composeMail') }}</span>
        </div>
        <button type="button" class="xi-icon-button" :aria-label="$t('close')" :title="$t('close')" @click="close">
          <Icon icon="mingcute:close-line" width="20" height="20"/>
        </button>
      </div>
      <div class="container">
        <div class="sender-row">
          <span class="sender-label">{{ $t('sender') }}</span>
          <el-select v-model="form.accountId" class="sender-select" popper-class="sender-select-popper" filterable :filter-method="filterSenders" :aria-label="$t('sender')" :placeholder="$t('senderSearchPlaceholder')" :disabled="senderNameLoading || accountsLoading" :loading="accountsLoading" :no-match-text="$t('senderNoMatches')" @visible-change="senderVisibleChange" @change="changeSender">
            <template #label="{label}"><span class="sender-selected"><span class="sender-selected-label" :title="form.sendEmail">{{ form.sendEmail || label }}</span><span v-if="form.name && form.name !== form.sendEmail" class="sender-selected-name">{{ form.name }}</span></span></template>
            <el-option v-for="item in filteredSenderOptions" :key="item.accountId" :value="item.accountId" :label="item.email">
              <div class="sender-option"><Icon icon="mingcute:mail-line" width="18" height="18" /><div class="sender-option-text"><span class="sender-option-email">{{ item.email }}</span><span v-if="item.name && item.name !== item.email" class="sender-option-name">{{ item.name }}</span></div><Icon v-if="form.accountId === item.accountId" class="sender-option-check" icon="mingcute:check-line" width="18" height="18" /></div>
            </el-option>
          </el-select>
          <el-tooltip v-if="internalOnly" :content="$t('senderInternalOnlyDesc')"><span class="sender-internal-tag">{{ $t('senderInternalOnly') }}</span></el-tooltip>
          <div class="recipient-extra-actions" :aria-label="$t('recipientOptions')">
            <el-checkbox class="separate-send" :model-value="form.manyType === 'divide'" @change="form.manyType = $event ? 'divide' : null">{{ $t('separateSend') }}</el-checkbox>
            <button type="button" :class="{ active: showCcField }" :title="showCcField ? $t('collapseCc') : $t('addCc')" :aria-expanded="showCcField" @click="showCc = !showCc">
              {{ $t('cc') }}<span v-if="!showCcField && form.cc.length"> · {{ form.cc.length }}</span>
            </button>
            <button type="button" :class="{ active: showBccField }" :title="showBccField ? $t('collapseBcc') : $t('addBcc')" :aria-expanded="showBccField" @click="showBcc = !showBcc">
              {{ $t('bcc') }}<span v-if="!showBccField && form.bcc.length"> · {{ form.bcc.length }}</span>
            </button>
          </div>
        </div>
        <div class="recipient-stack">
          <el-input-tag class="recipient-field" @paste="pasteRecipients" @add-tag="addTagChange" tag-type="primary" @input="inputChange" size="default" v-model="form.receiveEmail" >
            <template #prefix>
              <div class="item-title" >{{ $t('recipient') }}</div>
              <el-select
                  ref="mySelect"
                  class="write-select"
                  popper-class="write-select"
                  :show-arrow="false"
                  :no-match-text="' '"
                  :no-data-text="' '"
                  @visible-change="selectStatusChange"
                  @change="selectChange"
              >
                <el-option
                    v-for="item in selectRecipientList"
                    :key="item"
                    :label="item"
                    :value="item"
                    style="color: #999896;"
                />
              </el-select>
            </template>
            <template #suffix>
              <div style="display: flex;margin-right: 3px;">
                <Icon icon="mingcute:user-add-2-line" width="20" height="20" class="add-contact" @click.stop="openContacts" />
              </div>
            </template>
          </el-input-tag>

          <el-input-tag v-if="showCcField" class="recipient-field" :model-value="form.cc" @update:model-value="form.cc = $event" @add-tag="value => addRecipientTags(value, 'cc')" tag-type="primary" size="default">
            <template #prefix><div class="item-title">{{ $t('cc') }}</div></template>
          </el-input-tag>
          <el-input-tag v-if="showBccField" class="recipient-field" :model-value="form.bcc" @update:model-value="form.bcc = $event" @add-tag="value => addRecipientTags(value, 'bcc')" tag-type="primary" size="default">
            <template #prefix><div class="item-title">{{ $t('bcc') }}</div></template>
          </el-input-tag>
        </div>
        <el-input id="compose-sender-name" class="sender-name-field recipient-field" v-model="form.name" :placeholder="$t('senderNamePlaceholder')" :title="$t('composeSenderNameHint')" :maxlength="80" clearable :disabled="senderNameLoading || accountsLoading" @blur="saveSenderName(false)">
          <template #prefix><div class="item-title">{{ $t('senderName') }}</div></template>
        </el-input>
        <el-input class="subject-field" v-model="form.subject" :aria-label="t('subject')" :placeholder="t('subject')" />
        <tinyEditor :def-value="defValue" ref="editor" @change="change" @focus="focusChange" />
        <div class="button-item">
          <button type="button" class="xi-icon-button att-add" :aria-label="$t('addAttachment')" :title="$t('addAttachment')" @click="chooseFile"><Icon icon="mingcute:attachment-2-line" width="18" height="18" /></button>
          <button type="button" class="xi-icon-button att-clear" :aria-label="$t('clear')" :title="$t('clear')" @click="clearContent"><Icon icon="mingcute:eraser-line" width="18" height="18" /></button>
          <div class="att-list">
            <div class="att-item" v-for="(item,index) in form.attachments" :key="index">
              <Icon v-bind="getIconByName(item.filename)"/>
              <span class="att-filename">{{ item.filename }}</span>
              <span class="att-size">{{ formatBytes(item.size) }}</span>
              <Icon style="cursor: pointer;" icon="mingcute:close-line" @click="delAtt(index)"
                    width="18" height="18"/>
            </div>
          </div>
          <el-button type="primary" @click="sendEmail" v-if="form.sendType === 'reply'">{{ $t('reply') }}</el-button>
          <el-button type="primary" @click="sendEmail" v-else-if="form.sendType === 'forward'">{{ $t('forward') }}</el-button>
          <el-button type="primary" @click="sendEmail" v-else>{{ $t('send') }}</el-button>
        </div>
      </div>
    </div>
    <el-dialog top="10vh" v-model="showContacts" @closed="clearSelectContact" :title="t('recentContacts')">
      <el-table ref="contactsTabRef" row-key="email" :data="contacts" style="height: 445px">
        <el-table-column type="selection" width="32" />
        <el-table-column property="email" :label="t('emailAccount')" >
          <template #default="props">
            <div class="email-row">{{ props.row.email }}</div>
          </template>
        </el-table-column>
        <el-table-column width="55" label="" >
          <template #default>
            <div style="display: flex;">
              <Icon icon="mingcute:user-3-line" style="color: var(--el-text-color-primary)" width="20" height="20" color="#606266" />
            </div>
          </template>
        </el-table-column>
      </el-table>
      <div class="contacts-bottom">
        <el-button type="default" @click="deleteContact">{{t('clear')}}</el-button>
        <el-button type="primary" @click="chooseContact">{{t('selectContacts')}}</el-button>
      </div>
    </el-dialog>
  </div>
</template>
<script setup>
import tinyEditor from '@/components/tiny-editor/index.vue'
import {h, nextTick, onMounted, onUnmounted, reactive, ref, toRaw, computed} from "vue";
import {Icon} from "@iconify/vue";
import {useUserStore} from "@/store/user.js";
import {emailSend, emailSendSeparately, ensureEmailContent} from "@/request/email.js";
import {parseRecipientText} from "@/utils/recipient-utils.js";
import {isEmail} from "@/utils/verify-utils.js";
import {composeRecipientError} from "@/enhancements/send-options.js";
import {useAccountStore} from "@/store/account.js";
import {useEmailStore} from "@/store/email.js";
import {fileToBase64, formatBytes} from "@/utils/file-utils.js";
import {getIconByName} from "@/utils/icon-utils.js";
import sendPercent from "@/components/send-percent/index.vue"
import {toOssDomain,formatPrivateImages} from "@/utils/convert.js";
import {formatDetailDate} from "@/utils/day.js";
import {useSettingStore} from "@/store/setting.js";
import {userDraftStore} from "@/store/draft.js";
import {useWriterStore} from "@/store/writer.js";
import db from "@/db/db.js";
import dayjs from "dayjs";
import {useI18n} from "vue-i18n";
import router from "@/router/index.js";
import {ElMessageBox} from "element-plus";
import {accountList as fetchAccountList, accountSetName} from "@/request/account.js";
import {useServerStore} from "@/store/server.js";

defineExpose({
  open,
  openReply,
  openForward,
  openDraft
})

const {t} = useI18n()
const writerStore = useWriterStore();
const draftStore = userDraftStore()
const settingStore = useSettingStore()
const emailStore = useEmailStore();
const accountStore = useAccountStore()
const editor = ref({})
const userStore = useUserStore();
const show = ref(false);
const percent = ref(0)
let sending = false
const defValue = ref('')
const contactsTabRef = ref({})
const showContacts = ref(false)
const mySelect = ref()
let selectStatus = false
const backReply = reactive({
  receiveEmail: [],
  cc: [],
  bcc: [],
  subject: '',
  content: '',
  sendType: ''
})
const form = reactive({
  sendEmail: '',
  receiveEmail: [],
  cc: [],
  bcc: [],
  accountId: -1,
  name: '',
  subject: '',
  content: '',
  sendType: '',
  text: '',
  manyType: null,
  emailId: 0,
  attachments: [],
  draftId: null,
})

const selectRecipientList = ref([])
const accountOptions = ref([])
const savedSenderName = ref('')
const senderNameLoading = ref(false)
const accountsLoaded = ref(false)
const accountsLoading = ref(false)
const senderQuery = ref('')
const showCc = ref(false)
const showBcc = ref(false)
const showCcField = computed(() => showCc.value)
const showBccField = computed(() => showBcc.value)

// 只列出能对外发件的邮箱；一个都没有时保留全部邮箱，此时只能发给站内邮箱
const sendableAccounts = computed(() => accountOptions.value.filter(item => item.canSend))
const internalOnly = computed(() => accountsLoaded.value && sendableAccounts.value.length === 0)
const senderOptions = computed(() => sendableAccounts.value.length > 0 ? sendableAccounts.value : accountOptions.value)
const filteredSenderOptions = computed(() => {
  const query = senderQuery.value.trim().toLowerCase()
  return senderOptions.value.filter(item => `${item.email || ''} ${item.name || ''}`.toLowerCase().includes(query))
})
function filterSenders(query) { senderQuery.value = query }
function senderVisibleChange(visible) {
  if (!visible) senderQuery.value = ''
  else if (!accountsLoaded.value) loadAccounts()
}

const contacts = computed(() => writerStore.sendRecipientRecord.map(item => ({email: item})))

function openContacts() {
  showContacts.value = true
  nextTick(() => {
    form.receiveEmail.forEach(item => {
      if (writerStore.sendRecipientRecord.includes(item)) {
        contactsTabRef.value.toggleRowSelection({email: item});
      }
    })
  })
}

function deleteContact() {
  ElMessageBox.confirm(t('confirmDeletionOfContacts'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    const contactList = contactsTabRef.value.getSelectionRows().map(item => item.email);
    form.receiveEmail = form.receiveEmail.filter(item => !contactList.includes(item));
    writerStore.sendRecipientRecord = writerStore.sendRecipientRecord.filter(item => !contactList.includes(item));
  })
}

function chooseContact() {

  const contactList = contactsTabRef.value.getSelectionRows().map(item => item.email);
  contactList.forEach(item => {
    const selected = [form.receiveEmail, form.cc, form.bcc].flat().some(email => email.toLowerCase() === item.toLowerCase())
    if (!selected) {
      form.receiveEmail.push(item);
    }
  })

  form.receiveEmail = form.receiveEmail.filter(item => {
    return contactList.includes(item) || !writerStore.sendRecipientRecord.includes(item);
  });

  showContacts.value = false
}

function clearSelectContact() {
  contactsTabRef.value.clearSelection();
}

function selectChange(value) {
  addRecipientTags(value, 'receiveEmail')
}

function selectStatusChange(status) {
  selectStatus = status
}

async function loadAccounts() {
  if (accountsLoading.value) return
  accountsLoading.value = true
  savedSenderName.value = form.name || ''
  accountsLoaded.value = false
  try {
    // 先用当前账户填充，保证选择框立即有值显示
    if (form.sendEmail) {
      accountOptions.value = [{ accountId: form.accountId, email: form.sendEmail, name: form.name }]
    }
    // 一次性拉取足够多的账户（API直接返回数组）
    const list = await fetchAccountList(0, 200, null)
    if (Array.isArray(list) && list.length > 0) {
      accountOptions.value = list
      // 如果当前 accountId 不在列表中，追加进去
      const exists = list.some(a => a.accountId === form.accountId)
      if (!exists && form.sendEmail) {
        accountOptions.value = [{ accountId: form.accountId, email: form.sendEmail, name: form.name }, ...list]
      }
      changeSender(form.accountId)
    }
  } catch (e) {
    if (form.sendEmail) {
      accountOptions.value = [{ accountId: form.accountId, email: form.sendEmail, name: form.name }]
    }
  } finally {
    accountsLoading.value = false
  }
  accountsLoaded.value = true

  // 当前邮箱不能对外发件时，默认换成第一个能发的邮箱
  const sendable = sendableAccounts.value
  if (sendable.length > 0 && !sendable.some(item => item.accountId === form.accountId)) {
    changeSender(sendable[0].accountId)
  }
}

function changeSender(accountId) {
  const account = accountOptions.value.find(a => a.accountId === accountId)
  if (account) {
    form.sendEmail = account.email
    form.accountId = account.accountId
    form.name = account.name || ''
    savedSenderName.value = form.name
  }
}

async function saveSenderName(notify = true) {
  if (senderNameLoading.value || accountsLoading.value) return false
  const name = (form.name || '').trim()
  if (name === savedSenderName.value) return true
  senderNameLoading.value = true
  try {
    const saved = await accountSetName(form.accountId, name)
    form.name = saved.name
    savedSenderName.value = saved.name
    const account = accountOptions.value.find(item => item.accountId === form.accountId)
    if (account) account.name = saved.name
    if (accountStore.currentAccount.accountId === form.accountId) accountStore.currentAccount.name = saved.name
    if (userStore.user.account?.accountId === form.accountId) {
      userStore.user.name = saved.name
      userStore.user.account.name = saved.name
    }
    accountStore.changeAccountName = {accountId: form.accountId, name: saved.name}
    if (notify) ElMessage({message: t('saveSuccessMsg'), type: 'success', plain: true})
    return true
  } catch {
    return false
  } finally {
    senderNameLoading.value = false
  }
}

const openSelect = () => {
  mySelect.value.toggleMenu()
}

function inputChange(value) {

  selectRecipientList.value = writerStore.sendRecipientRecord.filter(item => value && !form.receiveEmail.includes(item) && item.startsWith(value)).slice(0, 10);

  if (!selectStatus && selectRecipientList.value.length > 0) {
    openSelect()
  }

  if (selectStatus && selectRecipientList.value.length === 0) {
    openSelect()
  }

}

function addRecipients(value, field = 'receiveEmail') {
  const existing = field === 'cc' ? [...form.receiveEmail, ...form.cc] : form.receiveEmail
  const {emails, invalid} = parseRecipientText(value, existing)
  form[field].push(...emails)
  // To takes precedence when the same address is also in CC.
  if (field === 'receiveEmail' && form.cc) {
    const to = new Set(form.receiveEmail.map(email => email.toLowerCase()))
    form.cc = form.cc.filter(email => !to.has(email.toLowerCase()))
  }
  if (field === 'receiveEmail' && selectStatus) openSelect()
  if (invalid.length) {
    ElMessage({message: t('recipientInvalidMsg'), type: 'warning', plain: true})
  }
  return invalid
}

function pasteRecipients(event, field = 'receiveEmail') {
  const text = event.clipboardData?.getData('text/plain')
  if (!text) return
  const input = event.target
  const value = input.value.slice(0, input.selectionStart) + text + input.value.slice(input.selectionEnd)
  event.preventDefault()
  const invalid = addRecipients(value, field)
  // Keep invalid entries editable and synchronise InputTag's pending input.
  input.value = invalid.join(', ')
  input.dispatchEvent(new Event('input', {bubbles: true}))
}

function addTagChange(val, field = 'receiveEmail') {
  form[field].pop()
  addRecipients(val, field)
}

function addRecipientTags(val, field) {
  if (typeof val !== 'string') return false
  const list = form[field]
  if (list.length && list[list.length - 1] === val) list.pop()
  const other = ['receiveEmail', 'cc', 'bcc'].filter(key => key !== field)
    .flatMap(key => form[key]).map(email => email.toLowerCase())
  let added = false
  for (const email of val.split(/[,，;；\s]+/).map(item => item.trim()).filter(Boolean)) {
    const lower = email.toLowerCase()
    if (isEmail(email) && !list.some(item => item.toLowerCase() === lower) && !other.includes(lower)) {
      list.push(email)
      added = true
    }
  }
  return added
}

function clearContent() {
  ElMessageBox.confirm(t('clearContentConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    resetForm()
  })

}

function delAtt(index) {
  form.attachments.splice(index, 1);
}

function chooseFile() {
  const doc = document.createElement("input")
  doc.setAttribute("type", "file")
  doc.multiple = true;
  doc.click()
  doc.onchange = async (e) => {

    const fileList = e.target.files;

    for (const file of fileList) {

      const size = file.size
      const filename = file.name
      const contentType = file.type

      const content = await fileToBase64(file)
      form.attachments.push({content, filename, size, contentType})

    }

  }
}

async function sendEmail() {

  const recipientError = composeRecipientError(form);
  if (recipientError) {
    ElMessage({ message: t(recipientError), type: 'error', plain: true })
    return
  }

  form.content = editor.value.getContent();

  if (!form.content) {
    ElMessage({
      message: t('emptyContentMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (sending) {
    ElMessage({
      message: t('sendingErrorMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  sending = true
  let progressMessage
  try {
    if (!await saveSenderName(false)) return

    progressMessage = ElMessage({
      message: () => h(sendPercent, {value: percent.value, desc: t('sending')}),
      dangerouslyUseHTMLString: true,
      plain: true,
      duration: 0,
      customClass: 'message-bottom'
    })
    show.value = false

    const {manyType, ...draft} = form
    // 名称由服务端读取，避免旧草稿或已打开的写信窗口覆盖最新设置。
    const payload = {...draft, attachments: [...form.attachments], name: undefined}
    const {emails, interruption} = manyType === 'divide'
      ? await emailSendSeparately(payload, progress => { percent.value = progress })
      : {emails: await emailSend(payload, event => {
          if (event.total) percent.value = Math.round((event.loaded * 98) / event.total)
        })}

    emails.forEach(item => emailStore.sendScroll?.addItem(item))
    if (emails.length) userStore.refreshUserInfo()
    addRecipientRecord()

    if (interruption) {
      Object.assign(form, interruption.remaining)
      show.value = true
      if (form.draftId) {
        await persistExistingDraft({...toRaw(form)}).catch(() => ElMessage.warning(t('draftSaveFailed')))
      }
      ElNotification({
        title: t('separateSendInterrupted'),
        type: 'warning',
        message: h('div', [
          h('div', t('separateSendInterruptedDetail', {count: emails.length, address: interruption.address})),
          interruption.message ? h('div', interruption.message) : null,
        ]),
        position: 'bottom-right',
        duration: 0,
      })
      return
    }

    ElNotification({
      title: t('sendSuccessMsg'),
      type: "success",
      message: h('span', {style: 'color: teal'}, emails[0].subject || t('noSubject')),
      position: 'bottom-right'
    })

    if (form.draftId) {
      form.subject = ''
      form.content = ''
      form.receiveEmail = []
      form.cc = []
      form.bcc = []
      await persistExistingDraft({...toRaw(form)}).catch(() => ElMessage.warning(t('draftCleanupFailed')))
    }

    show.value = false
    resetForm();
  } catch (e) {
    ElNotification({
      title: t('sendFailMsg'),
      type: e.code === 403 ? 'warning' : 'error',
      message: h('span', {style: 'color: teal'}, e.message),
      position: 'bottom-right'
    })
    if (e.code === 401) {
      const serverStore = useServerStore();
      serverStore.clearToken(serverStore.activeServerId);
      router.replace('/login');
    }
    show.value = true
    addRecipientRecord();
  } finally {
    if (progressMessage) {
      progressMessage.close()
      percent.value = 0
    }
    sending = false
  }
}

function addRecipientRecord() {
  const recipients = [...form.receiveEmail, ...form.cc, ...form.bcc]
  writerStore.sendRecipientRecord = writerStore.sendRecipientRecord.filter(
      email => !recipients.includes(email)
  );

  writerStore.sendRecipientRecord.unshift(...recipients);
  writerStore.sendRecipientRecord = writerStore.sendRecipientRecord.slice(0, 500);
}

function resetForm() {
  form.receiveEmail = []
  form.cc = []
  form.bcc = []
  showCc.value = false
  showBcc.value = false
  form.subject = ''
  form.content = ''
  form.manyType = null
  form.attachments = []
  form.sendType = ''
  form.emailId = 0
  form.draftId = null
  backReply.content = ''
  backReply.subject = ''
  backReply.receiveEmail = []
  backReply.cc = []
  backReply.bcc = []
  backReply.sendType = ''
  editor.value.clearEditor()
}

function change(content, text) {
  form.content = content;
  form.text = text
}

function focusChange() {
  if (selectStatus) openSelect()
}

async function openForward(email) {
  if (sending) return
  resetForm();

  email.subject = email.subject || ''

  form.subject = email.subject
  form.sendType = 'forward'

  defValue.value = ''

  // 列表只带摘要，引用原文前先取完整正文
  try { await ensureEmailContent(email) } catch (e) { console.error(e) }

  setTimeout(() => {
    defValue.value = `
      ${formatImage(email.content,email.attachmentUrls) || `<pre style="font-family: inherit;word-break: break-word;white-space: pre-wrap;margin: 0">${email.text}</pre>`}
    `
    open()

    nextTick(() => {
      backReply.content = editor.value.getContent()
      backReply.subject = form.subject
      backReply.receiveEmail = form.receiveEmail
      backReply.cc = form.cc
      backReply.bcc = form.bcc
      backReply.sendType = form.sendType
    })

  });
}

async function openReply(email) {
  if (sending) return

  resetForm();

  email.subject = email.subject || ''

  form.receiveEmail.push(email.sendEmail)
  form.subject = (
      email.subject.startsWith('Re:') ||
      email.subject.startsWith('Re：') ||
      email.subject.startsWith('回复：') ||
      email.subject.startsWith('回复:')) ? email.subject : 'Re: ' + email.subject
  form.sendType = 'reply'
  form.emailId = email.emailId

  defValue.value = ''

  // 列表只带摘要，引用原文前先取完整正文
  try { await ensureEmailContent(email) } catch (e) { console.error(e) }

  setTimeout(() => {
    defValue.value = `
    <div></div>
    <div>
    <br>
        ${formatDetailDate(email.createTime)} ${email.name} &lt${email.sendEmail}&gt ${t('wrote')}:
    </div>
    <blockquote class="mceNonEditable" style="margin: 0 0 0 0.8ex;border-left: 1px solid rgb(204,204,204);padding-left: 1ex;">
      <articl>
          ${formatImage(email.content,email.attachmentUrls) || `<pre style="font-family: inherit;word-break: break-word;white-space: pre-wrap;margin: 0">${email.text}</pre>`}
      </article>
    </blockquote>`
    open()

    nextTick(() => {
      backReply.content = editor.value.getContent()
      backReply.subject = form.subject
      backReply.receiveEmail = form.receiveEmail
      backReply.cc = form.cc
      backReply.bcc = form.bcc
      backReply.sendType = form.sendType
    })
  })

}

function formatImage(content,urls) {
  content = formatPrivateImages(content,urls);
  const domain = settingStore.settings.objectProxyBase || settingStore.settings.r2Domain;
  return content.replace(/{{domain}}/g, toOssDomain(domain) + '/');
}

function open() {
  if (sending) return
  if (!accountStore.currentAccount.email) {
    form.sendEmail = userStore.user.email;
    form.accountId = userStore.user.account?.accountId;
    form.name = userStore.user.name;
  } else {
    form.sendEmail = accountStore.currentAccount.email;
    form.accountId = accountStore.currentAccount.accountId;
    form.name = accountStore.currentAccount.name;
  }
  loadAccounts()
  show.value = true;
  editor.value.focus()
}

function openDraft(draft) {
  if (sending) return
  Object.assign(form, {...draft})
  form.manyType = draft.manyType === 'divide' ? 'divide' : null
  form.cc = Array.isArray(form.cc) ? form.cc : []
  form.bcc = Array.isArray(form.bcc) ? form.bcc : []
  showCc.value = form.cc.length > 0
  showBcc.value = form.bcc.length > 0
  defValue.value = ''
  setTimeout(() => defValue.value = form.content)
  show.value = true;
  editor.value.focus()
}

const handleKeyDown = (event) => {
  if (event.key === 'Escape') {
    close()
  }
};

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown);
});

async function persistExistingDraft(snapshot) {
  const {draftId, attachments, ...draft} = snapshot;
  await db.value.transaction('rw', db.value.draft, db.value.att, async () => {
    if (!draft.content && !draft.subject && !draft.receiveEmail?.length && !draft.cc?.length && !draft.bcc?.length) {
      await db.value.draft.delete(draftId);
      await db.value.att.delete(draftId);
    } else {
      await db.value.draft.update(draftId, {...draft,createTime:dayjs().utc().format('YYYY-MM-DD HH:mm:ss')});
      await db.value.att.put({draftId,attachments:toRaw(attachments || [])});
    }
  });
  draftStore.refreshList++;
}

async function close() {
  if (sending || senderNameLoading.value) return

  if (selectStatus) openSelect();

  form.content = editor.value.getContent();

  if (form.draftId) {
    try { await persistExistingDraft({...toRaw(form)}) }
    catch { ElMessage.error(t('draftSaveFailed')); return; }
    show.value = false
    resetForm()
    return;
  }

  if (!(form.content || form.subject || form.receiveEmail.length > 0 || form.cc.length > 0 || form.bcc.length > 0)) {
    show.value = false
    resetForm()
    return;
  }

  if (backReply.sendType === 'reply' || backReply.sendType === 'forward') {
    let subjectFlag = form.subject === backReply.subject
    let contentFlag = editor.value.getContent() === backReply.content
    let receiveFlag = form.receiveEmail.length === 1 && form.receiveEmail[0] === backReply.receiveEmail[0]
      && JSON.stringify(form.cc) === JSON.stringify(backReply.cc)
      && JSON.stringify(form.bcc) === JSON.stringify(backReply.bcc)
    if (backReply.sendType === 'forward' && form.receiveEmail.length === 0 && form.cc.length === 0 && form.bcc.length === 0) {
      receiveFlag = true;
    }
    if (subjectFlag && contentFlag && receiveFlag && form.cc.length === 0) {
      resetForm();
      close()
      return;
    }
  }

  ElMessageBox.confirm(t('saveDraftConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning',
    distinguishCancelAndClose: true
  }).then(async () => {
    const formData = {...toRaw(form)};
    delete formData.draftId
    delete formData.attachments
    formData.createTime = dayjs().utc().format('YYYY-MM-DD HH:mm:ss');
    const draftId = await db.value.draft.add({...formData})
    db.value.att.add({draftId, attachments: toRaw(form.attachments)})
    draftStore.refreshList++
    show.value = false
    await nextTick(() => {
      resetForm()
    })
  }).catch((action) => {
    if (action === 'cancel') {
      show.value = false
      resetForm()
    }
  })

}

</script>
<style>
.write-select .el-select-dropdown__list {
  padding: 4px 4px !important;
}
.write-select .el-select-dropdown__item {
  padding: 0 10px 0 10px;
}

.write-select .el-select-dropdown {
  min-width: 0 !important;
}

.el-popper.sender-select-popper {
  width: min(420px, calc(100vw - 32px)) !important;
  min-width: 0 !important;
  max-width: calc(100vw - 32px) !important;
  box-sizing: border-box;
}
.el-select-dropdown.sender-select-popper {
  width: 100% !important;
  min-width: 0 !important;
  max-width: 100% !important;
}

.sender-select-popper .el-select-dropdown__item {
  height: auto;
  min-height: 46px;
  padding: 9px 12px;
}

.sender-option {
  display: flex;
  align-items: center;
  gap: 10px;
  line-height: 1.4;
}
.sender-option > svg { flex-shrink: 0; color: var(--el-text-color-secondary); }
.sender-option-text { display: flex; flex-direction: column; min-width: 0; flex: 1; gap: 2px; }
.sender-option .sender-option-check { color: var(--el-color-primary); }

.sender-option-name {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sender-option-email {
  font-size: 13px;
  color: var(--el-text-color-primary);
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
<style scoped lang="scss">
.send {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  background: rgb(15 23 42 / 18%);

  .write-box {
    background: var(--el-bg-color);
    width: min(960px, calc(100% - 48px));
    box-shadow: 0 16px 48px rgb(15 23 42 / 16%);
    border: 1px solid var(--el-border-color-light);
    padding: 18px 20px 16px;
    border-radius: 14px;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    overflow: hidden;
    @media (max-width: 1024px) {
      width: 100%;
      height: 100%;
      border-radius: 0;
      border: 0;
      padding-top: 10px;
    }

    @media (min-width: 1025px) {
      height: min(760px, calc(100vh - 48px));
    }

    .title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 34px;
      margin-bottom: 10px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--el-border-color-lighter);
      font-size: 15px;
      font-weight: 600;

      .title-left {
        align-items: center;
        display: flex;
        gap: 9px;
        min-width: 0;
        flex: 1;
        flex-wrap: wrap;
      }

      .title-text {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        color: var(--el-color-primary);
        svg { width: 18px; height: 18px; fill: currentColor; }
      }
    }

    .sender-row { display:flex; align-items:center; gap:8px; min-width:0; min-height:40px; padding:0 10px; border:1px solid var(--el-border-color); border-radius:var(--el-border-radius-base); }
    .sender-label { width:52px; flex-shrink:0; color:var(--el-text-color-secondary); font-size:13px; }
    .sender-select { flex:1; min-width:0; width:0; }
    .sender-select :deep(.el-select__wrapper) { min-height:38px; padding:0; box-shadow:none; background:transparent; }
    .sender-select :deep(.el-select__selected-item) { min-width:0; font-size:13px; }
    .sender-row:focus-within { border-color:var(--el-color-primary); }
    .sender-selected { display:flex; align-items:center; min-width:0; gap:10px; }
    .sender-selected-label { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--el-text-color-primary); }
    .sender-selected-name { max-width:160px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--el-text-color-secondary); font-size:12px; }
    .sender-internal-tag { flex-shrink:0; font-size:11px; line-height:22px; padding:0 6px; border-radius:4px; color:var(--el-color-warning); background:var(--el-color-warning-light-9); }
    .item-title { min-width:52px; color:var(--el-text-color-secondary); font-size:13px; }
    .recipient-field :deep(.el-input-tag__wrapper), .recipient-field :deep(.el-input__wrapper), .subject-field :deep(.el-input__wrapper) { min-height:40px; }
    .recipient-stack { display:grid; gap:7px; min-width:0; }
    .recipient-extra-actions { display:flex; gap:2px; flex-shrink:0; min-height:24px; align-items:center; }
    .recipient-extra-actions button { min-height:24px; border:1px solid transparent; border-radius:5px; padding:0 7px; background:transparent; color:var(--el-text-color-secondary); font:inherit; font-size:12px; cursor:pointer; }
    .recipient-extra-actions button:hover, .recipient-extra-actions button.active { color:var(--el-color-primary); background:var(--el-color-primary-light-9); }
    .separate-send {
      height: 24px;
      margin-right: 4px;
      :deep(.el-checkbox__label) { padding-left: 5px; font-size: 12px; }
    }
    @media(max-width:500px) {
      .sender-row { flex-wrap: wrap; row-gap: 0; }
      .sender-selected-name { display:none; }
      .sender-label { width:40px; }
      .sender-internal-tag { max-width:36px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .recipient-extra-actions { flex-basis: 100%; justify-content: flex-end; }
      .recipient-extra-actions button { padding:0 4px; }
      .item-title { min-width:44px; }
    }

    .container {
      height: 100%;
      min-height: 0;
      display: grid;
      grid-template-rows: auto auto auto auto minmax(0, 1fr) auto;
      gap: 9px;

      .recipient-input {
        max-height: min(180px, 25vh);
        overflow-y: auto;
      }

      .button-item {
        display: grid;
        grid-template-columns: auto auto minmax(0, 1fr) auto;
        align-items: center;
        gap: 8px;
        padding-top: 8px;
        border-top: 1px solid var(--el-border-color-lighter);

        .att-add {
          cursor: pointer;
        }

        .att-clear {
          cursor: pointer;
        }

        .att-list {
          display: grid;
          gap: 5px;
          grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
          min-width: 0;
          max-height: 110px;
          overflow-y: auto;
          @media (max-width: 450px) {
            grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
          }

          .att-item {
            display: grid;
            grid-template-columns: auto 1fr auto auto;
            gap: 5px;
            height: 32px;
            font-size: 14px;
            padding: 4px 5px;
            background: var(--light-ill);
            border-radius: 4px;
            .att-filename {
              white-space: nowrap;
              text-overflow: ellipsis;
              overflow: hidden;
            }
          }
        }
      }
    }
  }

}

.email-row {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

:deep(.el-dialog) {
  width: 420px !important;
  @media (max-width: 460px) {
    width: calc(100% - 40px) !important;
    margin-right: 20px !important;
    margin-left: 20px !important;
  }
}

.contacts-bottom {
  display: flex;
  justify-content: end;
  margin-top: 10px;
}

.add-contact {
  color: var(--regular-text-color)
}

.write-select {
  position: absolute;
  width: 300px;
  left: 60px;
  z-index: 0;
  opacity: 0;
  pointer-events: none;
}

:deep(.el-input-tag__suffix) {
  padding-right: 4px;
}

.icon {
  cursor: pointer;
}
</style>

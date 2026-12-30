<template>
  <div class="three-pane">
  <div class="list-pane">
  <emailScroll :compact="wide" ref="sendScroll"
               :cancel-success="cancelStar"
               :star-success="addStar"
               :getEmailList="getEmailList"
               :emailDelete="emailDelete"
               :star-add="starAdd"
               show-status
               actionLeft="4px"
               :star-cancel="starCancel"
               :search-params="sendStore.searchParams"
               @jump="jumpContent"
               :type="'send'"
  >
  </emailScroll>
  </div>
  <ReadingPane v-if="wide" :email-id="paneEmailId"/>
  </div>
</template>

<script setup>
import {useAccountStore} from "@/store/account.js";
import {useEmailStore} from "@/store/email.js";
import {useSendStore} from "@/store/send.js";
import emailScroll from "@/components/email-scroll/index.vue"
import {emailList, emailDelete} from "@/request/email.js";
import {starAdd, starCancel} from "@/request/star.js";
import {defineOptions, onMounted, ref, watch} from "vue";
import router from "@/router/index.js";
import ReadingPane from "@/components/reading-pane/index.vue";
import {useThreePane} from "@/utils/three-pane.js";

defineOptions({
  name: 'send'
})

const emailStore = useEmailStore();
const {wide, paneEmailId, openInPane} = useThreePane();
const sendStore = useSendStore();
const accountStore = useAccountStore();
const sendScroll = ref({})
onMounted(() => {
  emailStore.sendScroll = sendScroll;
})

watch(() => accountStore.currentAccountId, () => {
  sendScroll.value.refreshList();
})

watch(
  () => sendStore.searchParams,
  () => {
    sendScroll.value.refreshList()
  },
  {deep: true}
)

function jumpContent(email) {
  emailStore.contentData.email = { ...email }
  emailStore.contentData.delType = 'logic'
  emailStore.contentData.showStar = true
  emailStore.contentData.showReply = true
  if (!openInPane(email)) router.push({name: 'content', params: {mailbox: 'sent'}})
}

function addStar(email) {
  emailStore.starScroll?.addItem(email)
}

function cancelStar(email) {
  emailStore.starScroll?.deleteEmail([email.emailId])
}

function getEmailList(emailId, size) {
  const accountId =  accountStore.currentAccountId;
  const allReceive = accountStore.currentAccount.allReceive;
  return emailList({accountId, allReceive, emailId, timeSort: 0, size, type: 1}, sendStore.searchParams).then(data => {
    if (data.latestEmail) {
      data.latestEmail.reqAccountId = accountId;
      data.latestEmail.allReceive = allReceive;
    }
    return data;
  })
}

</script>

<style scoped>
.icon {
  cursor: pointer;
}
</style>

<style scoped lang="scss">
.three-pane {
  display: grid;
  grid-template-columns: minmax(340px, 420px) 1fr;
  height: 100%;
  min-height: 0;
}
.list-pane {
  min-width: 0;
  height: 100%;
  overflow: hidden;
}
@media (max-width: 1279px) {
  .three-pane { grid-template-columns: 1fr; }
}
</style>

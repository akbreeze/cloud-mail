<template>
  <div class="three-pane">
  <div class="list-pane">
  <emailScroll :compact="wide" type="star" ref="scroll"
               :search-params="search.searchParams"
               :allow-star="false"
               :cancel-success="cancelStar"
               :getEmailList="getEmailList"
               :emailDelete="emailDelete"
               :email-read="emailRead"
               show-unread
               :star-add="starAdd"
               :star-cancel="starCancel"
               @jump="jumpContent"
               actionLeft="6px"
               :show-account-icon="false"
  />
  </div>
  <ReadingPane v-if="wide" :email-id="paneEmailId"/>
  </div>
</template>

<script setup>
import emailScroll from "@/components/email-scroll/index.vue"
import {emailDelete, emailRead} from "@/request/email.js";
import {starAdd, starCancel, starList} from "@/request/star.js";
import {useEmailStore} from "@/store/email.js";
import {defineOptions, onMounted, ref, watch} from "vue";
import router from "@/router/index.js";
import ReadingPane from "@/components/reading-pane/index.vue";
import {useThreePane} from "@/utils/three-pane.js";

defineOptions({
  name: 'star'
})

const scroll = ref({})
const emailStore = useEmailStore();
const {wide, paneEmailId, openInPane} = useThreePane();
const search = emailStore.mailboxSearch('star')
watch(() => search.searchParams, () => scroll.value.refreshList())

function jumpContent(email) {
  emailStore.contentData.email = { ...email }
  emailStore.contentData.delType = 'logic'
  emailStore.contentData.showUnread = true
  emailStore.contentData.showStar = true
  emailStore.contentData.showReply = true
  if (!openInPane(email)) router.push({name: 'content', params: {mailbox: 'starred'}})
}

function getEmailList(emailId, size) {
  const params = search.searchParams
  return starList(emailId, size, params)
}

function cancelStar(email) {
  scroll.value.deleteEmail([email.emailId])
}

onMounted(() => {
  emailStore.starScroll = scroll
})

</script>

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

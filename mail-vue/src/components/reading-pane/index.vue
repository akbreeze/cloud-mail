<template>
  <div class="reading-pane">
    <!-- key 按邮件重挂载：官方列表只给邮件头，正文在详情组件内按 id 加载 -->
    <Content v-if="emailId && emailStore.contentData.email?.emailId === emailId" :key="emailId" embedded/>
    <div v-else class="reading-empty">
      <Icon icon="fluent:mail-48-regular" width="56" height="56"/>
      <div>{{ $t('selectEmailHint') }}</div>
    </div>
  </div>
</template>

<script setup>
import {Icon} from '@iconify/vue';
import Content from '@/views/content/index.vue';
import {useEmailStore} from '@/store/email.js';

defineProps({
  emailId: {type: Number, default: 0},
});

const emailStore = useEmailStore();
</script>

<style scoped lang="scss">
.reading-pane {
  height: 100%;
  min-width: 0;
  overflow: hidden;
  border-left: 1px solid var(--el-border-color);
  background: var(--el-bg-color);
}

.reading-empty {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  color: var(--secondary-text-color, #909399);
  font-size: 14px;
}
</style>

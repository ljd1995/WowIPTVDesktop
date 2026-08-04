<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { NButton, NResult } from "naive-ui";
defineProps<{ message?: string }>();
const emit = defineEmits<{ (e: "retry"): void }>();
const { t } = useI18n();
</script>

<template>
  <div class="py-16">
    <NResult status="error" :title="t('common.error')" :description="message">
      <template #footer>
        <NButton type="primary" @click="emit('retry')">{{ t("common.retry") }}</NButton>
      </template>
    </NResult>
  </div>
</template>

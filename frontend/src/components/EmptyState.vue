<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { NEmpty } from "naive-ui";
defineProps<{ icon?: string }>();
const { t } = useI18n();
</script>

<template>
  <div class="py-16">
    <NEmpty :description="t('common.empty')" />
  </div>
</template>

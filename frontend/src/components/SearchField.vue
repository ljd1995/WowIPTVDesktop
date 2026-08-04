<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { NInput } from "naive-ui";
const model = defineModel<string>();
const props = defineProps<{ placeholder?: string }>();
const { t } = useI18n();
</script>

<template>
  <NInput v-model:value="model" :placeholder="props.placeholder ?? t('common.searchPlaceholder')" clearable size="medium" />
</template>

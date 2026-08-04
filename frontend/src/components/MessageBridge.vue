<script setup lang="ts">
import { useMessage } from "naive-ui";
import { initMessage } from "../composables/useToast";
initMessage(useMessage());
</script>
<template><span style="display: none" /></template>

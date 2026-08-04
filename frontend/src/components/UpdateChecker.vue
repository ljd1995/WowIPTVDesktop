<script setup lang="ts">
import { h, onMounted } from "vue";
import { NButton, useNotification } from "naive-ui";
import { useSettingsStore } from "../stores/settingsStore";
import { checkForUpdate } from "../composables/useUpdateCheck";
import { OpenerService } from "../../bindings/wowiptvdesktop/internal/services/index.js";
import { i18n } from "../i18n";

const settings = useSettingsStore();
const notification = useNotification();

onMounted(() => {
  if (!settings.autoCheckUpdate) return;
  checkForUpdate().then((r) => {
    if (r.status !== "available") return;
    notification.warning({
      title: i18n.global.t("settings.updateAvailable", { version: r.latestVersion }),
      content: `${i18n.global.t("settings.version")} ${r.version} → ${r.latestVersion}`,
      duration: 10000,
      action: () =>
        h(NButton, { size: "small", type: "primary", onClick: () => OpenerService.OpenUrl(r.url) }, {
          default: () => i18n.global.t("settings.openDownload"),
        }),
    });
  }).catch(() => {});
});
</script>

<template>
  <span class="hidden" />
</template>

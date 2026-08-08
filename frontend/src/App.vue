<script setup lang="ts">
import { computed, onMounted, watch } from "vue";
import {
  darkTheme, zhCN, dateZhCN, enUS, dateEnUS,
  NConfigProvider, NMessageProvider, NDialogProvider, NNotificationProvider,
} from "naive-ui";
import type { GlobalThemeOverrides } from "naive-ui";
import TitleBar from "./components/TitleBar.vue";
import SideNav from "./components/SideNav.vue";
import MessageBridge from "./components/MessageBridge.vue";
import UpdateChecker from "./components/UpdateChecker.vue";
import { useSettingsStore } from "./stores/settingsStore";
import { useSourceStore } from "./stores/sourceStore";
import { useSyncStore } from "./stores/syncStore";
import { useTheme } from "./composables/useTheme";
import { i18n, resolveLocale } from "./i18n";
import { useRoute } from "vue-router";

const settings = useSettingsStore();
const sourceStore = useSourceStore();
const sync = useSyncStore();
const route = useRoute();
const theme = useTheme();

onMounted(async () => {
  if (!sourceStore.loaded) await sourceStore.loadSources();
  const active = sourceStore.activeSource;
  if (active) sync.syncSource(active).catch(() => {});
});

watch(() => settings.language, (lang) => {
  const resolved = resolveLocale(lang);
  i18n.global.locale.value = resolved as never;
  document.documentElement.lang = resolved === "en-US" ? "en" : "zh-CN";
}, { immediate: true });

const naiveLocale = computed(() =>
  resolveLocale(settings.language) === "en-US" ? enUS : zhCN
);
const naiveDateLocale = computed(() =>
  resolveLocale(settings.language) === "en-US" ? dateEnUS : dateZhCN
);

const themeOverrides = computed<GlobalThemeOverrides>(() => ({
  common: {
    primaryColor: theme.brandColor.value,
    primaryColorHover: theme.brandColor.value,
    primaryColorPressed: theme.brandColor.value,
    bodyColor: "#0d0f14",
    cardColor: "#161a23",
    modalColor: "#161a23",
    popoverColor: "#161a23",
    borderRadius: "10px",
  },
}));
</script>

<template>
  <NConfigProvider class="h-full" :theme="darkTheme" :theme-overrides="themeOverrides" :locale="naiveLocale" :date-locale="naiveDateLocale">
    <NMessageProvider>
      <NDialogProvider>
        <NNotificationProvider>
          <MessageBridge />
          <UpdateChecker />
          <div class="h-full flex flex-col">
            <TitleBar />
            <div class="flex-1 min-h-0 flex">
              <SideNav />
              <main class="flex-1 min-w-0 overflow-hidden">
                <router-view :key="route.fullPath" />
              </main>
            </div>
          </div>
        </NNotificationProvider>
      </NDialogProvider>
    </NMessageProvider>
  </NConfigProvider>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { NInput } from "naive-ui";
import { useI18n } from "vue-i18n";
import { Events } from "@wailsio/runtime";
import { AppService, WindowService } from "../../bindings/wowiptvdesktop/internal/services/index.js";
import { Copy, Minus, Search, Square, X } from "@lucide/vue";
import appIcon from "../assets/app-icon.png";

const router = useRouter();
const route = useRoute();
const { t } = useI18n();
const kw = ref("");
const maximized = ref(false);
const version = ref("");

onMounted(async () => {
  maximized.value = await WindowService.IsMaximised();
  version.value = await AppService.AppVersion();
  Events.On("window:resize", (ev) => { maximized.value = ev.data as boolean; });
});

let debounce: ReturnType<typeof setTimeout> | undefined;
watch(kw, (v) => {
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => {
    const q = v.trim();
    if (q) {
      router.push({ path: "/search", query: { q } });
    } else if (route.path === "/search") {
      router.push("/search");
    }
  }, 350);
});
</script>

<template>
  <div class="h-12 flex items-center px-3 border-b border-white/8 glass flex-shrink-0 select-none" style="--wails-draggable: drag">
    <div class="flex items-center gap-2.5 px-2 h-full flex-shrink-0">
      <span class="w-7 h-7 rounded-lg overflow-hidden flex-shrink-0">
        <img :src="appIcon" class="w-full h-full object-cover" alt="" />
      </span>
      <span class="font-bold text-base bg-gradient-to-r from-brand-500 via-brand-400 to-brand-700 bg-clip-text text-transparent">{{ t("app.name") }}</span>
      <span v-if="version" class="text-xs text-text-secondary/60 font-medium">v{{ version }}</span>
    </div>
    <div class="flex-1 flex justify-center px-4 min-w-0">
      <div class="w-full max-w-md">
        <NInput
          v-model:value="kw"
          :placeholder="t('common.searchPlaceholder')"
          clearable
          size="small"
          style="--wails-draggable: no-drag"
          @keyup.enter="router.push({ path: '/search', query: { q: kw.trim() } })"
        >
          <template #prefix><Search :size="14" /></template>
        </NInput>
      </div>
    </div>
    <div class="flex items-center flex-shrink-0 -mr-3" style="--wails-draggable: no-drag">
      <button
        class="w-11 h-12 flex items-center justify-center text-text-secondary hover:bg-white/10 transition-colors"
        title="Minimize"
        @click="WindowService.Minimise()"
      >
        <Minus :size="16" />
      </button>
      <button
        class="w-11 h-12 flex items-center justify-center text-text-secondary hover:bg-white/10 transition-colors"
        :title="maximized ? 'Restore' : 'Maximize'"
        @click="WindowService.ToggleMaximise()"
      >
        <Copy v-if="maximized" :size="14" />
        <Square v-else :size="13" />
      </button>
      <button
        class="w-11 h-12 flex items-center justify-center text-text-secondary hover:bg-red-500 hover:text-white transition-colors"
        title="Close"
        @click="WindowService.Close()"
      >
        <X :size="16" />
      </button>
    </div>
  </div>
</template>

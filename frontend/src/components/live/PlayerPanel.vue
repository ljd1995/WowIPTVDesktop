<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useSourceStore } from "../../stores/sourceStore";
import { useSettingsStore } from "../../stores/settingsStore";
import { useProgressStore } from "../../stores/progressStore";
import { Tv } from "@lucide/vue";
import { streamUrl } from "../../api/streamUrl";
import ArtPlayerView from "../ArtPlayerView.vue";
import type { LiveStream } from "../../types";

const props = defineProps<{ stream: LiveStream | null }>();
const { t } = useI18n();
const sourceStore = useSourceStore();
const settings = useSettingsStore();
const progress = useProgressStore();
const active = computed(() => sourceStore.activeSource);
const url = computed(() => {
  if (!props.stream || !active.value) return "";
  if (props.stream.m3uUrl) return props.stream.m3uUrl;
  return streamUrl(active.value, "live", String(props.stream.streamId));
});
const speed = computed(() => settings.defaultSpeed);
const status = ref("");
const reloadKey = ref(0);
let retryCount = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

watch(url, () => {
  retryCount = 0;
  status.value = "";
  clearRetryTimer();
}, { immediate: true });

watch(() => props.stream, (s) => {
  if (s && active.value) {
    progress.saveProgress({
      contentId: `live_${s.streamId}`, sourceId: active.value.id, contentType: "live",
      name: s.name ?? "", icon: s.streamIcon ?? undefined,
      position: 0, duration: 0,
    });
  }
});

function clearRetryTimer() {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function onError() {
  if (retryCount >= 3) {
    status.value = t("player.loadFailed");
    return;
  }
  retryCount++;
  const delay = 2000 * 2 ** (retryCount - 1);
  status.value = t("player.reconnect");
  clearRetryTimer();
  retryTimer = setTimeout(() => {
    reloadKey.value++;
    status.value = "";
  }, delay);
}
</script>

<template>
  <div class="relative h-full w-full bg-black">
    <ArtPlayerView
      v-if="url"
      :key="`${url}-${reloadKey}`"
      :url="url"
      type="live"
      :title="stream?.name"
      :default-speed="speed"
      @error="onError"
    />
    <div v-else class="h-full flex flex-col items-center justify-center gap-4">
      <div class="w-20 h-20 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
        <Tv :size="36" class="text-brand-400" />
      </div>
      <div class="text-center px-6">
        <div class="text-sm font-medium text-text-primary">{{ active ? t("live.selectChannel") : t("common.noSource") }}</div>
        <div class="text-xs text-text-secondary mt-1.5">{{ active ? t("live.pickHint") : t("common.noSourceHint") }}</div>
      </div>
    </div>
    <div v-if="status" class="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-black/60 text-xs text-brand-300">
      {{ status }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useSourceStore } from "../stores/sourceStore";
import { useLiveStore } from "../stores/liveStore";
import EpgTimeline from "../components/epg/EpgTimeline.vue";
import SearchField from "../components/SearchField.vue";

const sourceStore = useSourceStore();
const live = useLiveStore();
const { t } = useI18n();
const keyword = ref("");

const timelineChannels = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  const list = live.streams.map((s) => ({ streamId: s.streamId, name: s.name, iconUrl: s.streamIcon, epgChannelId: s.epgChannelId }));
  return kw ? list.filter((c) => c.name.toLowerCase().includes(kw)) : list;
});

async function loadData() {
  if (!sourceStore.loaded) await sourceStore.loadSources();
  const a = sourceStore.activeSource;
  if (!a) return;
  try {
    await live.loadCachedStreams();
    if (live.streams.length === 0) {
      await live.loadStreams();
    }
    await live.loadCachedEpg();
    if (Object.keys(live.allEpg).length === 0 || live.isEpgStale(a)) {
      await live.refreshEpg();
    }
  } catch { /* 静默失败,保留旧数据 */ }
}

let refreshTimer: number | undefined;

function startAutoRefresh() {
  stopAutoRefresh();
  refreshTimer = window.setInterval(() => {
    const a = sourceStore.activeSource;
    if (a && live.isEpgStale(a)) live.refreshEpg().catch(() => {});
  }, 30 * 60 * 1000);
}

function stopAutoRefresh() {
  if (refreshTimer != null) {
    clearInterval(refreshTimer);
    refreshTimer = undefined;
  }
}

onMounted(() => {
  loadData();
  startAutoRefresh();
});

watch(() => sourceStore.activeSource?.id, () => {
  if (!sourceStore.loaded) return;
  live.abortEpg();
  loadData();
  startAutoRefresh();
});

onUnmounted(() => {
  stopAutoRefresh();
  live.abortEpg();
});
</script>

<template>
  <div class="h-full flex flex-col p-4 gap-3">
    <div class="flex-shrink-0">
      <h1 class="text-2xl font-bold">{{ t("nav.epg") }}</h1>
      <p class="text-xs text-text-secondary mt-1">{{ t("page.epg") }}</p>
    </div>
    <div class="flex-shrink-0 max-w-sm">
      <SearchField v-model="keyword" :placeholder="t('live.searchChannel')" />
    </div>
    <div class="flex-1 min-h-0">
      <EpgTimeline v-if="live.streams.length" :channels="timelineChannels" :epg="live.allEpg" />
      <div v-else class="h-full flex items-center justify-center text-text-secondary">
        {{ t("epg.noEpg") }}
      </div>
    </div>
  </div>
</template>

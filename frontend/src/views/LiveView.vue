<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { NSelect } from "naive-ui";
import { useI18n } from "vue-i18n";
import { CalendarRange } from "@lucide/vue";
import { useLiveStore } from "../stores/liveStore";
import { useSourceStore } from "../stores/sourceStore";
import ChannelList from "../components/live/ChannelList.vue";
import EpgBar from "../components/live/EpgBar.vue";
import PlayerPanel from "../components/live/PlayerPanel.vue";
import SearchField from "../components/SearchField.vue";

const live = useLiveStore();
const sourceStore = useSourceStore();
const { t } = useI18n();
const siderWidth = ref(380);
const sortKey = ref<"nameAsc" | "nameDesc" | "newest" | "oldest">("nameAsc");
const keyword = ref("");
const epgEnabled = ref(false);

function toggleEpg() {
  epgEnabled.value = !epgEnabled.value;
  if (epgEnabled.value) {
    live.epgAborted = false;
  } else {
    live.abortEpg();
  }
}

const categoryOptions = computed(() => {
  const total = live.streams.length;
  const list = live.categories.map((c) => ({
    label: `${c.categoryName} (${live.streams.filter((s) => String(s.categoryId) === String(c.categoryId)).length})`,
    value: String(c.categoryId),
  }));
  return [{ label: `${t("live.all")} (${total})`, value: "__all" }, ...list];
});

const selectedCategoryValue = computed({
  get: () => live.selectedCategory ?? "__all",
  set: (v: string) => live.selectCategory(v === "__all" ? null : v),
});

const sortOptions = computed(() => [
  { label: t("home.sortNameAsc"), value: "nameAsc" },
  { label: t("home.sortNameDesc"), value: "nameDesc" },
  { label: t("home.sortNewest"), value: "newest" },
  { label: t("home.sortOldest"), value: "oldest" },
]);

const sortedStreams = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  const list = kw
    ? live.filteredStreams.filter((s) => s.name.toLowerCase().includes(kw))
    : [...live.filteredStreams];
  switch (sortKey.value) {
    case "nameAsc": return list.sort((a, b) => a.name.localeCompare(b.name));
    case "nameDesc": return list.sort((a, b) => b.name.localeCompare(a.name));
    case "newest": return list.sort((a, b) => (b.added || "").localeCompare(a.added || ""));
    case "oldest": return list.sort((a, b) => (a.added || "").localeCompare(b.added || ""));
    default: return list;
  }
});

onMounted(async () => {
  if (!sourceStore.loaded) await sourceStore.loadSources();
  await live.loadCachedStreams();
  if (live.streams.length === 0) {
    await live.loadStreams();
  }
  await live.loadCachedEpg();
  const a = sourceStore.activeSource;
  if (a && live.isEpgStale(a)) {
    live.refreshEpg().catch(() => {});
  }
  if (sourceStore.activeSource?.type === "xtream") {
    live.loadCategories();
  }
});

watch(() => sourceStore.activeSource?.id, async () => {
  await live.loadCachedStreams();
  if (live.streams.length === 0) {
    await live.loadStreams();
  }
  await live.loadCachedEpg();
  const a = sourceStore.activeSource;
  if (a && live.isEpgStale(a)) {
    live.refreshEpg().catch(() => {});
  }
});

let epgTimer: ReturnType<typeof setInterval> | undefined;
epgTimer = setInterval(() => {
  if (live.selectedStreamId != null) {
    live.loadEpg(live.selectedStreamId);
  }
}, 120_000);
onUnmounted(() => { if (epgTimer) clearInterval(epgTimer); });

const selectedStream = computed(() =>
  live.streams.find((s) => s.streamId === live.selectedStreamId) ?? null
);
const epgMap = computed(() => live.allEpg);

function onResize(e: MouseEvent) {
  const startX = e.clientX;
  const startW = siderWidth.value;
  const move = (ev: MouseEvent) => {
    siderWidth.value = Math.min(560, Math.max(240, startW + ev.clientX - startX));
  };
  const up = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
}
</script>

<template>
  <div class="h-full flex">
    <div class="flex flex-col border-r border-white/5"
         :style="{ width: `${siderWidth}px` }">
      <div class="flex items-center gap-2 p-3 border-b border-white/5">
        <NSelect
          v-model:value="selectedCategoryValue"
          :options="categoryOptions"
          :placeholder="t('live.categories')"
          size="small"
          class="flex-1"
        />
        <NSelect
          v-model:value="sortKey"
          :options="sortOptions"
          :placeholder="t('home.statsChannels')"
          size="small"
          class="flex-1"
        />
        <button
          class="h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium border transition-colors flex-shrink-0"
          :class="epgEnabled
            ? 'bg-brand-500/20 text-brand-300 border-brand-400/40'
            : 'bg-white/[0.03] text-text-secondary border-white/10 hover:bg-white/[0.06]'"
          :title="t('live.epg')"
          @click="toggleEpg"
        >
          <CalendarRange :size="13" />
          EPG
        </button>
      </div>
      <div class="p-3 border-b border-white/5 flex items-center">
        <SearchField v-model="keyword" :placeholder="t('live.searchChannel')" class="w-full" />
      </div>
      <ChannelList
        :streams="sortedStreams"
        :selected-id="live.selectedStreamId"
        :epg-map="epgMap"
        :total="live.streams.length"
        :epg-enabled="epgEnabled"
        @select="live.selectStream"
      />
    </div>
    <div class="w-1 cursor-col-resize bg-white/5 hover:bg-brand-500/40 flex-shrink-0"
         @mousedown="onResize" />
    <div class="flex-1 flex flex-col min-w-0">
      <div class="aspect-video w-full max-h-[62%] flex-shrink-0">
        <PlayerPanel :stream="selectedStream" />
      </div>
      <div class="flex-1 min-h-[120px] border-t border-white/5 overflow-y-auto brand-scroll">
        <EpgBar :entries="live.currentEpg" :stream-name="selectedStream?.name" :stream-icon="selectedStream?.streamIcon" />
      </div>
    </div>
  </div>
</template>

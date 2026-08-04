<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useSourceStore } from "../stores/sourceStore";
import { useLiveStore } from "../stores/liveStore";
import { useVodStore } from "../stores/vodStore";
import { useSeriesStore } from "../stores/seriesStore";
import { useProgressStore } from "../stores/progressStore";
import GridCard from "../components/GridCard.vue";

const { t } = useI18n();
const router = useRouter();
const sourceStore = useSourceStore();
const live = useLiveStore();
const vod = useVodStore();
const series = useSeriesStore();
const progress = useProgressStore();
const tab = ref<"all" | "live" | "vod" | "series">("all");

const DAYS = 3;
const MAX = 50;

function catName(list: Array<{ categoryId: string; categoryName: string }>, id: string | number | undefined): string | undefined {
  if (id == null) return undefined;
  return list.find((c) => String(c.categoryId) === String(id))?.categoryName;
}

interface Item {
  kind: "live" | "vod" | "series";
  id: string;
  name: string;
  icon?: string;
  rating?: string;
  categoryName?: string;
  fav: boolean;
  addedTs: number | null;
}

function parseAdded(s?: string): number | null {
  if (!s) return null;
  const trimmed = s.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return n > 9999999999 ? n : n * 1000;
  }
  const ts = Date.parse(trimmed);
  return Number.isNaN(ts) ? null : ts;
}

const allItems = computed<Item[]>(() => {
  const a = sourceStore.activeSource;
  const src = a?.id ?? 0;
  const cutoff = Date.now() - DAYS * 86400000;
  const byKind: Record<"live" | "vod" | "series", Item[]> = { live: [], vod: [], series: [] };

  live.streams.forEach((s) => {
    byKind.live.push({
      kind: "live", id: String(s.streamId), name: s.name, icon: s.streamIcon,
      rating: undefined, categoryName: catName(live.categories, s.categoryId),
      fav: progress.favoriteStreams.some((f) => f.streamId === s.streamId && f.sourceId === src),
      addedTs: parseAdded(s.added),
    });
  });
  vod.items.forEach((s) => {
    byKind.vod.push({
      kind: "vod", id: String(s.streamId), name: s.name, icon: s.streamIcon,
      rating: s.rating, categoryName: catName(vod.categories, s.categoryId),
      fav: progress.favoriteVods.some((f) => f.vodId === s.streamId && f.sourceId === src),
      addedTs: parseAdded(s.added),
    });
  });
  series.items.forEach((s) => {
    byKind.series.push({
      kind: "series", id: String(s.seriesId), name: s.name, icon: s.cover,
      rating: s.rating, categoryName: catName(series.categories, s.categoryId),
      fav: progress.favoriteSeries.some((f) => f.seriesId === s.seriesId && f.sourceId === src),
      addedTs: parseAdded(s.added),
    });
  });

  const list: Item[] = [];
  for (const kind of ["live", "vod", "series"] as const) {
    const all = byKind[kind];
    const withTs = all.filter((i) => i.addedTs != null).sort((x, y) => (y.addedTs ?? 0) - (x.addedTs ?? 0));
    const without = all.filter((i) => i.addedTs == null);
    const recent = withTs.filter((i) => (i.addedTs ?? 0) >= cutoff);
    const fromAdded = recent.length >= MAX ? recent.slice(0, MAX) : withTs.slice(0, MAX);
    if (fromAdded.length >= MAX) {
      list.push(...fromAdded);
    } else {
      list.push(...[...fromAdded, ...without].slice(0, MAX));
    }
  }
  return list.sort((x, y) => (y.addedTs ?? 0) - (x.addedTs ?? 0));
});

const shownItems = computed(() => {
  if (tab.value === "all") return allItems.value;
  return allItems.value.filter((i) => i.kind === tab.value);
});

const tabs = computed(() => [
  { value: "all" as const, label: t("live.all") },
  { value: "live" as const, label: t("nav.live") },
  { value: "vod" as const, label: t("nav.movies") },
  { value: "series" as const, label: t("nav.series") },
]);

async function loadData() {
  if (!sourceStore.loaded) await sourceStore.loadSources();
  await progress.loadAll();
  await live.loadCachedStreams();
  await vod.loadCached();
  await series.loadCached();
}

onMounted(loadData);

watch(() => sourceStore.activeSource?.id, () => {
  if (sourceStore.loaded) loadData();
});

async function toggleFav(r: { kind: string; id: string }) {
  const a = sourceStore.activeSource;
  if (!a) return;
  const num = Number(r.id);
  if (r.kind === "live") {
    const s = live.streams.find((x) => x.streamId === num);
    if (!s) return;
    await progress.toggleFavoriteStream({
      streamId: num, sourceId: a.id, name: s.name, iconUrl: s.streamIcon,
      categoryId: s.categoryId ? Number(s.categoryId) : undefined,
    });
  } else if (r.kind === "vod") {
    const s = vod.items.find((x) => x.streamId === num);
    if (!s) return;
    await progress.toggleFavoriteVod({
      vodId: num, sourceId: a.id, name: s.name, iconUrl: s.streamIcon,
      categoryId: s.categoryId ? Number(s.categoryId) : undefined,
    });
  } else {
    const s = series.items.find((x) => x.seriesId === num);
    if (!s) return;
    await progress.toggleFavoriteSeries({
      seriesId: num, sourceId: a.id, name: s.name, coverUrl: s.cover,
      categoryId: s.categoryId ? Number(s.categoryId) : undefined,
    });
  }
}

function go(r: { kind: string; id: string }) {
  if (r.kind === "live") router.push("/live");
  if (r.kind === "vod") router.push(`/movies/${r.id}`);
  if (r.kind === "series") router.push(`/series/${r.id}`);
}
</script>

<template>
  <div class="h-full flex flex-col p-4 gap-3">
    <div class="flex-shrink-0">
      <h1 class="text-2xl font-bold">{{ t("nav.recentAdded") }}</h1>
      <p class="text-xs text-text-secondary mt-1">{{ t("page.recentAdded") }}</p>
    </div>
    <div class="flex gap-2 flex-shrink-0">
      <button
        v-for="tb in tabs"
        :key="tb.value"
        class="px-3.5 h-8 rounded-lg text-xs font-medium border transition-colors"
        :class="tab === tb.value
          ? 'bg-brand-500/20 text-brand-300 border-brand-400/40'
          : 'bg-white/[0.03] text-text-secondary border-white/10 hover:bg-white/[0.06]'"
        @click="tab = tb.value"
      >
        {{ tb.label }}
      </button>
    </div>
    <div class="flex-1 min-h-0 overflow-y-auto brand-scroll">
      <div v-if="shownItems.length === 0" class="h-full flex items-center justify-center text-text-secondary/60 text-sm">
        {{ t("search.noResult") }}
      </div>
      <div v-else class="grid grid-cols-6 xl:grid-cols-8 gap-4">
        <GridCard
          v-for="r in shownItems"
          :key="`${r.kind}-${r.id}`"
          :title="r.name"
          :icon="r.icon"
          :live="r.kind === 'live'"
          :rating="r.rating"
          :category-name="r.categoryName"
          :favorite="r.fav"
          @click="go(r)"
          @toggle-favorite="toggleFav(r)"
        />
      </div>
    </div>
  </div>
</template>
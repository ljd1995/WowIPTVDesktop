<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useSourceStore } from "../stores/sourceStore";
import { useLiveStore } from "../stores/liveStore";
import { useVodStore } from "../stores/vodStore";
import { useSeriesStore } from "../stores/seriesStore";
import { useProgressStore } from "../stores/progressStore";
import { XtreamApi } from "../api/xtreamApi";
import GridCard from "../components/GridCard.vue";
import type { LiveStream, VodStream, SeriesItem } from "../types";

const { t } = useI18n();
const sourceStore = useSourceStore();
const live = useLiveStore();
const vod = useVodStore();
const series = useSeriesStore();
const progress = useProgressStore();
const route = useRoute();
const router = useRouter();
const q = ref("");

const liveResults = ref<LiveStream[]>([]);
const vodResults = ref<VodStream[]>([]);
const seriesResults = ref<SeriesItem[]>([]);

const hasQuery = computed(() => q.value.trim().length > 0);
const tab = ref<"all" | "live" | "vod" | "series">("all");

const tabs = computed(() => [
  { value: "all" as const, label: t("live.all") },
  { value: "live" as const, label: t("nav.live") },
  { value: "vod" as const, label: t("nav.movies") },
  { value: "series" as const, label: t("nav.series") },
]);

const shownResults = computed(() => {
  if (tab.value === "all") return allResults.value;
  return allResults.value.filter((r) => r.kind === tab.value);
});

function catName(list: Array<{ categoryId: string; categoryName: string }>, id: string | number | undefined): string | undefined {
  if (id == null) return undefined;
  return list.find((c) => String(c.categoryId) === String(id))?.categoryName;
}

const allResults = computed(() => {
  const a = sourceStore.activeSource;
  const src = a?.id ?? 0;
  function pct(p: { position: number; duration: number } | undefined): number | undefined {
    return p && p.duration > 0 ? (p.position / p.duration) * 100 : undefined;
  }
  return hasQuery.value
    ? [
        ...liveResults.value.map((s) => ({
          kind: "live" as const, id: String(s.streamId), name: s.name, icon: s.streamIcon,
          rating: undefined as string | undefined,
          categoryName: catName(live.categories, s.categoryId),
          fav: progress.favoriteStreams.some((f) => f.streamId === s.streamId && f.sourceId === src),
          progress: undefined as number | undefined,
        })),
        ...vodResults.value.map((s) => ({
          kind: "vod" as const, id: String(s.streamId), name: s.name, icon: s.streamIcon,
          rating: s.rating,
          categoryName: catName(vod.categories, s.categoryId),
          fav: progress.favoriteVods.some((f) => f.vodId === s.streamId && f.sourceId === src),
          progress: pct(progress.progressList.find((x) => x.contentId === `vod_${s.streamId}` && x.sourceId === src)),
        })),
        ...seriesResults.value.map((s) => ({
          kind: "series" as const, id: String(s.seriesId), name: s.name, icon: s.cover,
          rating: s.rating,
          categoryName: catName(series.categories, s.categoryId),
          fav: progress.favoriteSeries.some((f) => f.seriesId === s.seriesId && f.sourceId === src),
          progress: pct(progress.progressList.find((x) => x.contentType === "series" && x.icon === s.cover && x.sourceId === src)),
        })),
      ]
    : [];
});

async function toggleFav(r: { kind: string; id: string }) {
  const a = sourceStore.activeSource;
  if (!a) return;
  const num = Number(r.id);
  if (r.kind === "live") {
    const s = liveResults.value.find((x) => x.streamId === num);
    if (!s) return;
    await progress.toggleFavoriteStream({
      streamId: num, sourceId: a.id, name: s.name, iconUrl: s.streamIcon,
      categoryId: s.categoryId ? Number(s.categoryId) : undefined,
    });
  } else if (r.kind === "vod") {
    const s = vodResults.value.find((x) => x.streamId === num);
    if (!s) return;
    await progress.toggleFavoriteVod({
      vodId: num, sourceId: a.id, name: s.name, iconUrl: s.streamIcon,
      categoryId: s.categoryId ? Number(s.categoryId) : undefined,
    });
  } else {
    const s = seriesResults.value.find((x) => x.seriesId === num);
    if (!s) return;
    await progress.toggleFavoriteSeries({
      seriesId: num, sourceId: a.id, name: s.name, coverUrl: s.cover,
      categoryId: s.categoryId ? Number(s.categoryId) : undefined,
    });
  }
}

onMounted(async () => {
  if (!sourceStore.loaded) await sourceStore.loadSources();
  await progress.loadAll();
  await live.loadCachedStreams();
  await vod.loadCached();
  await series.loadCached();
});

let debounce: ReturnType<typeof setTimeout> | undefined;
watch(() => route.query.q, (qq) => {
  q.value = typeof qq === "string" ? qq : "";
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => {
    if (q.value.trim()) {
      search();
    } else {
      liveResults.value = [];
      vodResults.value = [];
      seriesResults.value = [];
    }
  }, 350);
}, { immediate: true });

async function search() {
  const kw = q.value.trim();
  if (!kw) return;
  const a = sourceStore.activeSource;
  if (!a || a.type === "m3u") {
    liveResults.value = live.streams.filter((s) => s.name.toLowerCase().includes(kw.toLowerCase()));
    return;
  }
  const api = new XtreamApi(a);
  liveResults.value = await api.getLiveStreams();
  vodResults.value = await api.getVodStreams();
  seriesResults.value = await api.getSeries();
  const k = kw.toLowerCase();
  liveResults.value = liveResults.value.filter((s) => s.name.toLowerCase().includes(k));
  vodResults.value = vodResults.value.filter((s) => s.name.toLowerCase().includes(k));
  seriesResults.value = seriesResults.value.filter((s) => s.name.toLowerCase().includes(k));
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
      <h1 class="text-2xl font-bold">{{ t("nav.search") }}</h1>
      <p class="text-xs text-text-secondary mt-1">{{ t("page.search") }}</p>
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
      <div v-if="!hasQuery" class="h-full flex items-center justify-center text-text-secondary/60 text-sm">
        {{ t("search.hint") }}
      </div>
      <div v-else-if="shownResults.length === 0" class="h-full flex items-center justify-center text-text-secondary/60 text-sm">
        {{ t("search.noResult") }}
      </div>
      <div v-else class="grid grid-cols-6 xl:grid-cols-8 gap-4">
        <GridCard
          v-for="r in shownResults"
          :key="`${r.kind}-${r.id}`"
          :title="r.name"
          :icon="r.icon"
          :live="r.kind === 'live'"
          :rating="r.rating"
          :category-name="r.categoryName"
          :favorite="r.fav"
          :progress="r.progress"
          @click="go(r)"
          @toggle-favorite="toggleFav(r)"
        />
      </div>
    </div>
  </div>
</template>
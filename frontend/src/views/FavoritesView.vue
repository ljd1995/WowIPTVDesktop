<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { NEmpty } from "naive-ui";
import { useI18n } from "vue-i18n";
import { useProgressStore } from "../stores/progressStore";
import { useSourceStore } from "../stores/sourceStore";
import { useLiveStore } from "../stores/liveStore";
import { useVodStore } from "../stores/vodStore";
import { useSeriesStore } from "../stores/seriesStore";
import GridCard from "../components/GridCard.vue";

const progress = useProgressStore();
const sourceStore = useSourceStore();
const live = useLiveStore();
const vod = useVodStore();
const series = useSeriesStore();
const router = useRouter();
const { t } = useI18n();
const tab = ref<"all" | "live" | "movies" | "series">("all");

const tabs = computed(() => [
  { value: "all" as const, label: t("live.all") },
  { value: "live" as const, label: t("nav.live") },
  { value: "movies" as const, label: t("nav.movies") },
  { value: "series" as const, label: t("nav.series") },
]);

onMounted(async () => {
  if (!sourceStore.loaded) await sourceStore.loadSources();
  await progress.loadAll();
  await live.loadCachedStreams();
  await vod.loadCached();
  await series.loadCached();
});

watch(() => sourceStore.activeSource?.id, async () => {
  if (!sourceStore.loaded) return;
  await live.loadCachedStreams();
  await vod.loadCached();
  await series.loadCached();
});

function liveCatName(catId: number | string | undefined): string | undefined {
  if (catId == null) return undefined;
  return live.categories.find((c) => String(c.categoryId) === String(catId))?.categoryName;
}
function vodName(catId: number | string | undefined): string | undefined {
  if (catId == null) return undefined;
  return vod.categories.find((c) => String(c.categoryId) === String(catId))?.categoryName;
}
function seriesName(catId: number | string | undefined): string | undefined {
  if (catId == null) return undefined;
  return series.categories.find((c) => String(c.categoryId) === String(catId))?.categoryName;
}

const allItems = computed(() => {
  const src = sourceStore.activeSource?.id ?? 0;
  const items: Array<{
    kind: "live" | "movies" | "series";
    id: string;
    name: string;
    icon?: string;
    rating?: string;
    categoryName?: string;
  }> = [
    ...progress.favoriteStreams
      .filter((f) => f.sourceId === src)
      .map((f) => ({
        kind: "live" as const, id: String(f.streamId), name: f.name, icon: f.iconUrl,
        categoryName: liveCatName(f.categoryId),
      })),
    ...progress.favoriteVods
      .filter((f) => f.sourceId === src)
      .map((f) => {
        const v = vod.items.find((i) => i.streamId === f.vodId);
        return {
          kind: "movies" as const, id: String(f.vodId), name: f.name || v?.name || "",
          icon: f.iconUrl || v?.streamIcon, rating: v?.rating,
          categoryName: vodName(f.categoryId ?? v?.categoryId),
        };
      }),
    ...progress.favoriteSeries
      .filter((f) => f.sourceId === src)
      .map((f) => {
        const s = series.items.find((i) => i.seriesId === f.seriesId);
        return {
          kind: "series" as const, id: String(f.seriesId), name: f.name || s?.name || "",
          icon: f.coverUrl || s?.cover, rating: s?.rating,
          categoryName: seriesName(f.categoryId ?? s?.categoryId),
        };
      }),
  ];
  return items;
});

const shownItems = computed(() => {
  if (tab.value === "all") return allItems.value;
  return allItems.value.filter((i) => i.kind === tab.value);
});

function go(item: { kind: string; id: string }) {
  if (item.kind === "live") router.push("/live");
  if (item.kind === "movies") router.push(`/movies/${item.id}`);
  if (item.kind === "series") router.push(`/series/${item.id}`);
}
</script>

<template>
  <div class="h-full flex flex-col p-4 gap-3">
    <div class="flex-shrink-0">
      <h1 class="text-2xl font-bold">{{ t("nav.favorites") }}</h1>
      <p class="text-xs text-text-secondary mt-1">{{ t("page.favorites") }}</p>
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
    <div class="flex-1 overflow-y-auto brand-scroll">
      <div v-if="shownItems.length === 0" class="h-full flex items-center justify-center">
        <NEmpty :description="t('common.empty')" />
      </div>
      <div v-else class="grid grid-cols-6 xl:grid-cols-8 gap-4">
        <GridCard
          v-for="item in shownItems"
          :key="`${item.kind}-${item.id}`"
          :title="item.name"
          :icon="item.icon"
          :live="item.kind === 'live'"
          :rating="item.rating"
          :category-name="item.categoryName"
          :favorite="true"
          dismissable
          @click="go(item)"
        />
      </div>
    </div>
  </div>
</template>

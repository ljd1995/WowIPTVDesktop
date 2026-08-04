<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { NEmpty } from "naive-ui";
import { useI18n } from "vue-i18n";
import { useProgressStore } from "../stores/progressStore";
import { useSourceStore } from "../stores/sourceStore";
import { useVodStore } from "../stores/vodStore";
import { useSeriesStore } from "../stores/seriesStore";
import GridCard from "../components/GridCard.vue";

const progress = useProgressStore();
const sourceStore = useSourceStore();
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
  await vod.loadCached();
  await series.loadCached();
});

watch(() => sourceStore.activeSource?.id, async () => {
  if (!sourceStore.loaded) return;
  await vod.loadCached();
  await series.loadCached();
});

function catName(type: string, catId: string | undefined): string | undefined {
  if (catId == null) return undefined;
  const list = type === "vod" ? vod.categories : series.categories;
  return list.find((c) => String(c.categoryId) === String(catId))?.categoryName;
}

const historyItems = computed(() =>
  progress.progressList
    .filter((p) => p.sourceId === (sourceStore.activeSource?.id ?? 0))
    .map((p) => {
      const id = p.contentId.replace(/^(vod|series)_/, "");
      const num = Number(id);
      const item = p.contentType === "vod"
        ? vod.items.find((v) => v.streamId === num)
        : series.items.find((s) => s.seriesId === num);
      return {
        key: p.contentId,
        name: p.name || item?.name || "",
        icon: p.icon,
        progress: p.duration > 0 ? (p.position / p.duration) * 100 : 0,
        contentType: p.contentType,
        id,
        rating: item?.rating,
        categoryName: catName(p.contentType, item?.categoryId),
      };
    })
);

function go(item: { contentType: string; id: string }) {
  if (item.contentType === "vod") router.push(`/movies/${item.id}`);
  if (item.contentType === "series") router.push(`/series/${item.id}`);
  if (item.contentType === "live") router.push("/live");
}

const shownItems = computed(() => {
  if (tab.value === "all") return historyItems.value;
  const kind = tab.value === "movies" ? "vod" : tab.value === "series" ? "series" : "live";
  return historyItems.value.filter((i) => i.contentType === kind);
});
</script>

<template>
  <div class="h-full flex flex-col p-4 gap-3">
    <div class="flex-shrink-0">
      <h1 class="text-2xl font-bold">{{ t("nav.history") }}</h1>
      <p class="text-xs text-text-secondary mt-1">{{ t("page.history") }}</p>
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
          :key="item.key"
          :title="item.name"
          :icon="item.icon"
          :progress="item.progress"
          :rating="item.rating"
          :category-name="item.categoryName"
          :live="item.contentType === 'live'"
          @click="go(item)"
        />
      </div>
    </div>
  </div>
</template>

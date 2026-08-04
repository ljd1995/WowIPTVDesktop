<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { NRadioButton, NRadioGroup, NSelect } from "naive-ui";
import { useI18n } from "vue-i18n";
import { useSeriesStore } from "../stores/seriesStore";
import { useSourceStore } from "../stores/sourceStore";
import { useProgressStore } from "../stores/progressStore";
import { SourceNotSupportedError } from "../errors";
import GridCard from "../components/GridCard.vue";
import ErrorView from "../components/ErrorView.vue";
import SearchField from "../components/SearchField.vue";
import EmptyState from "../components/EmptyState.vue";

const series = useSeriesStore();
const sourceStore = useSourceStore();
const progress = useProgressStore();
const router = useRouter();
const { t } = useI18n();
const keyword = ref("");
const sortKey = ref<"nameAsc" | "nameDesc" | "newest" | "oldest">("nameAsc");
const density = ref<"sm" | "md" | "lg">("md");
const initialLoading = ref(true);

const categoryNameMap = computed(() => {
  const m: Record<string, string> = {};
  for (const c of series.categories) m[String(c.categoryId)] = c.categoryName;
  return m;
});

function isFav(seriesId: number) {
  return progress.favoriteSeries.some((f) => f.seriesId === seriesId && f.sourceId === sourceStore.activeSource?.id);
}

async function toggleFav(seriesId: number, name: string, cover: string | undefined, categoryId: string | undefined) {
  const a = sourceStore.activeSource;
  if (!a) return;
  await progress.toggleFavoriteSeries({
    seriesId, sourceId: a.id, name, coverUrl: cover,
    categoryId: categoryId ? Number(categoryId) : undefined,
  });
}

const categoryOptions = computed(() => [
  { label: `${t("live.all")} (${series.items.length})`, value: "__all" },
  ...series.categories.map((c) => ({
    label: `${c.categoryName} (${series.items.filter((i) => String(i.categoryId) === String(c.categoryId)).length})`,
    value: String(c.categoryId),
  })),
]);

const catValue = computed({
  get: () => series.selectedCategories[0] ?? "__all",
  set: (v: string) => series.setSelectedCategories(v === "__all" ? [] : [v]),
});

const sortOptions = computed(() => [
  { label: t("home.sortNameAsc"), value: "nameAsc" },
  { label: t("home.sortNameDesc"), value: "nameDesc" },
  { label: t("home.sortNewest"), value: "newest" },
  { label: t("home.sortOldest"), value: "oldest" },
]);

const sortedItems = computed(() => {
  const list = [...series.filteredItems];
  switch (sortKey.value) {
    case "nameAsc": return list.sort((a, b) => a.name.localeCompare(b.name));
    case "nameDesc": return list.sort((a, b) => b.name.localeCompare(a.name));
    case "newest": return list.sort((a, b) => (b.added || "").localeCompare(a.added || ""));
    case "oldest": return list.sort((a, b) => (a.added || "").localeCompare(b.added || ""));
    default: return list;
  }
});

const gridClass = computed(() => {
  if (density.value === "sm") return "grid-cols-8 xl:grid-cols-10";
  if (density.value === "lg") return "grid-cols-4 xl:grid-cols-6";
  return "grid-cols-6 xl:grid-cols-8";
});

async function loadData() {
  if (!sourceStore.loaded) await sourceStore.loadSources();
  await progress.loadAll();
  initialLoading.value = true;
  try {
    await series.loadCached();
    if (series.items.length === 0) {
      await series.loadCategories();
      await series.loadItems();
    }
  } catch (e) {
    if (e instanceof SourceNotSupportedError) router.replace("/");
  } finally {
    initialLoading.value = false;
  }
}

onMounted(loadData);

watch(() => sourceStore.activeSource?.id, () => {
  if (sourceStore.loaded) loadData();
});
watch(keyword, (k) => series.setKeyword(k));
</script>

<template>
  <div class="h-full flex flex-col p-4 gap-3">
    <div class="flex-shrink-0">
      <h1 class="text-2xl font-bold">{{ t("nav.series") }}</h1>
      <p class="text-xs text-text-secondary mt-1">{{ t("page.series") }}</p>
    </div>
    <div class="flex items-center gap-3 flex-wrap">
      <div class="w-56 flex-shrink-0">
        <NSelect
          v-model:value="catValue"
          clearable
          :options="categoryOptions"
          :placeholder="t('live.categories')"
          size="small"
        />
      </div>
      <div class="w-40 flex-shrink-0">
        <NSelect v-model:value="sortKey" :options="sortOptions" size="small" />
      </div>
      <NRadioGroup v-model:value="density" size="small">
        <NRadioButton value="sm">{{ t("home.densitySm") }}</NRadioButton>
        <NRadioButton value="md">{{ t("home.densityMd") }}</NRadioButton>
        <NRadioButton value="lg">{{ t("home.densityLg") }}</NRadioButton>
      </NRadioGroup>
      <div class="flex-1 min-w-[160px] max-w-sm"><SearchField v-model="keyword" /></div>
    </div>
    <div class="flex-1 overflow-y-auto brand-scroll">
      <ErrorView v-if="series.error" :message="series.error" @retry="series.loadItems" />
      <div v-else-if="initialLoading || (series.loading && series.filteredItems.length === 0)" class="grid gap-4" :class="gridClass">
        <div v-for="i in 12" :key="i" class="aspect-[2/3] rounded-xl bg-surface-variant/60 animate-pulse" />
      </div>
      <div v-else-if="series.filteredItems.length === 0" class="h-full flex items-center justify-center">
        <EmptyState />
      </div>
      <div v-else class="grid gap-4" :class="gridClass">
        <GridCard
          v-for="s in sortedItems"
          :key="s.seriesId"
          :title="s.name"
          :icon="s.cover"
          :size="density"
          :rating="s.rating"
          :category-name="categoryNameMap[String(s.categoryId)]"
          :favorite="isFav(s.seriesId)"
          @click="router.push(`/series/${s.seriesId}`)"
          @toggle-favorite="toggleFav(s.seriesId, s.name, s.cover, s.categoryId)"
        />
      </div>
    </div>
  </div>
</template>

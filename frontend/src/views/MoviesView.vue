<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { NRadioButton, NRadioGroup, NSelect } from "naive-ui";
import { useI18n } from "vue-i18n";
import { useVodStore } from "../stores/vodStore";
import { useSourceStore } from "../stores/sourceStore";
import { useProgressStore } from "../stores/progressStore";
import { SourceNotSupportedError } from "../errors";
import GridCard from "../components/GridCard.vue";
import ErrorView from "../components/ErrorView.vue";
import SearchField from "../components/SearchField.vue";
import EmptyState from "../components/EmptyState.vue";

const vod = useVodStore();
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
  for (const c of vod.categories) m[String(c.categoryId)] = c.categoryName;
  return m;
});

function isFav(vodId: number) {
  return progress.favoriteVods.some((f) => f.vodId === vodId && f.sourceId === sourceStore.activeSource?.id);
}

async function toggleFav(streamId: number, name: string, icon: string | undefined, categoryId: string | undefined) {
  const a = sourceStore.activeSource;
  if (!a) return;
  await progress.toggleFavoriteVod({
    vodId: streamId, sourceId: a.id, name, iconUrl: icon,
    categoryId: categoryId ? Number(categoryId) : undefined,
  });
}

const categoryOptions = computed(() => [
  { label: `${t("live.all")} (${vod.items.length})`, value: "__all" },
  ...vod.categories.map((c) => ({
    label: `${c.categoryName} (${vod.items.filter((i) => String(i.categoryId) === String(c.categoryId)).length})`,
    value: String(c.categoryId),
  })),
]);

const catValue = computed({
  get: () => vod.selectedCategories[0] ?? "__all",
  set: (v: string) => vod.setSelectedCategories(v === "__all" ? [] : [v]),
});

const sortOptions = computed(() => [
  { label: t("home.sortNameAsc"), value: "nameAsc" },
  { label: t("home.sortNameDesc"), value: "nameDesc" },
  { label: t("home.sortNewest"), value: "newest" },
  { label: t("home.sortOldest"), value: "oldest" },
]);

const sortedItems = computed(() => {
  const list = [...vod.filteredItems];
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
    await vod.loadCached();
    if (vod.items.length === 0) {
      await vod.loadCategories();
      await vod.loadItems();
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

watch(keyword, (k) => vod.setKeyword(k));
</script>

<template>
  <div class="h-full flex flex-col p-4 gap-3">
    <div class="flex-shrink-0">
      <h1 class="text-2xl font-bold">{{ t("nav.movies") }}</h1>
      <p class="text-xs text-text-secondary mt-1">{{ t("page.movies") }}</p>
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
      <ErrorView v-if="vod.error" :message="vod.error" @retry="vod.loadItems" />
      <div v-else-if="initialLoading || (vod.loading && vod.filteredItems.length === 0)" class="grid gap-4" :class="gridClass">
        <div v-for="i in 12" :key="i" class="aspect-[2/3] rounded-xl bg-surface-variant/60 animate-pulse" />
      </div>
      <div v-else-if="vod.filteredItems.length === 0" class="h-full flex items-center justify-center">
        <EmptyState />
      </div>
      <div v-else class="grid gap-4" :class="gridClass">
        <GridCard
          v-for="m in sortedItems"
          :key="m.streamId"
          :title="m.name"
          :icon="m.streamIcon"
          :size="density"
          :rating="m.rating"
          :category-name="categoryNameMap[String(m.categoryId)]"
          :favorite="isFav(m.streamId)"
          @click="router.push(`/movies/${m.streamId}`)"
          @toggle-favorite="toggleFav(m.streamId, m.name, m.streamIcon, m.categoryId)"
        />
      </div>
    </div>
  </div>
</template>

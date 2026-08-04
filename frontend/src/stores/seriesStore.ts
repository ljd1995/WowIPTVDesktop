import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { useSourceStore } from "./sourceStore";
import { XtreamApi } from "../api/xtreamApi";
import { SeriesService } from "../../bindings/wowiptvdesktop/internal/services/index.js";
import type { SeriesCategory, SeriesInfo, SeriesItem, Source } from "../types";
import { SourceNotSupportedError } from "../errors";

export const useSeriesStore = defineStore("series", () => {
  const sourceStore = useSourceStore();
  const categories = ref<SeriesCategory[]>([]);
  const items = ref<SeriesItem[]>([]);
  const selectedCategories = ref<string[]>([]);
  const keyword = ref("");
  const loading = ref(false);
  const error = ref<string | null>(null);
  const detail = ref<SeriesInfo | null>(null);
  const detailLoading = ref(false);

  const active = computed(() => sourceStore.activeSource);
  const filteredItems = computed(() => {
    let list = items.value;
    if (selectedCategories.value.length > 0) {
      const set = new Set(selectedCategories.value);
      list = list.filter((s) => set.has(String(s.categoryId)));
    }
    if (keyword.value.trim()) {
      const q = keyword.value.toLowerCase();
      list = list.filter((s) => s.name.toLowerCase().includes(q));
    }
    return list;
  });

  async function ensureXtream() {
    const a = active.value;
    if (!a || a.type !== "xtream") throw new SourceNotSupportedError();
    return new XtreamApi(a);
  }

  async function loadCategories() {
    const api = await ensureXtream();
    categories.value = await api.getSeriesCategories();
  }

  async function loadItems() {
    const api = await ensureXtream();
    loading.value = true;
    error.value = null;
    try {
      items.value = await api.getSeries();
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    } finally {
      loading.value = false;
    }
  }

  async function loadDetail(id: number) {
    detailLoading.value = true;
    try {
      const api = await ensureXtream();
      detail.value = await api.getSeriesInfo(id);
    } finally {
      detailLoading.value = false;
    }
  }

  async function cacheAll(source?: Source) {
    const a = source ?? active.value;
    if (!a) return;
    await SeriesService.ReplaceSeriesCategories(a.id, categories.value.map((c) => ({
      categoryId: c.categoryId, name: c.categoryName, parentId: c.parentId,
    })));
    await SeriesService.ReplaceSeriesItems(a.id, items.value.map((s) => ({
      seriesId: s.seriesId, name: s.name, cover: s.cover ?? null, plot: s.plot ?? null,
      cast: s.cast ?? null, director: s.director ?? null, genre: s.genre ?? null,
      releaseDate: s.releaseDate ?? null, rating: s.rating ?? null,
      categoryId: s.categoryId ?? null, added: s.added ?? null,
    })));
  }

  async function loadCached() {
    const a = active.value;
    if (!a) return;
    const rows = (await SeriesService.LoadSeriesItems(a.id)) ?? [];
    if (rows.length > 0) {
      items.value = rows.map((r) => ({
        seriesId: r.seriesId, name: r.name, cover: r.cover ?? undefined,
        plot: r.plot ?? undefined, cast: r.cast ?? undefined, director: r.director ?? undefined,
        genre: r.genre ?? undefined, releaseDate: r.releaseDate ?? undefined,
        rating: r.rating ?? undefined, categoryId: r.categoryId ?? undefined, added: r.added ?? undefined,
      }));
    }
    const catRows = (await SeriesService.LoadSeriesCategories(a.id)) ?? [];
    if (catRows.length > 0) {
      categories.value = catRows.map((r) => ({
        categoryId: r.categoryId, categoryName: r.name, parentId: r.parentId,
      }));
    }
  }

  function setSelectedCategories(ids: string[]) { selectedCategories.value = ids; }
  function setKeyword(k: string) { keyword.value = k; }

  return {
    categories, items, selectedCategories, keyword, loading, error, detail, detailLoading,
    filteredItems, active, loadCategories, loadItems, loadDetail, cacheAll, loadCached,
    setSelectedCategories, setKeyword,
  };
});

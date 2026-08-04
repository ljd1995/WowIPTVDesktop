import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { useSourceStore } from "./sourceStore";
import { XtreamApi } from "../api/xtreamApi";
import { VodService } from "../../bindings/wowiptvdesktop/internal/services/index.js";
import type { VodCategory, VodInfo, VodStream, Source } from "../types";
import { SourceNotSupportedError } from "../errors";

export const useVodStore = defineStore("vod", () => {
  const sourceStore = useSourceStore();
  const categories = ref<VodCategory[]>([]);
  const items = ref<VodStream[]>([]);
  const selectedCategories = ref<string[]>([]);
  const keyword = ref("");
  const loading = ref(false);
  const error = ref<string | null>(null);
  const detail = ref<VodInfo | null>(null);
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
    categories.value = await api.getVodCategories();
  }

  async function loadItems() {
    const api = await ensureXtream();
    loading.value = true;
    error.value = null;
    try {
      items.value = await api.getVodStreams();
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
      detail.value = await api.getVodInfo(id);
    } finally {
      detailLoading.value = false;
    }
  }

  async function cacheAll(source?: Source) {
    const a = source ?? active.value;
    if (!a) return;
    await VodService.ReplaceVodCategories(a.id, categories.value.map((c) => ({
      categoryId: c.categoryId, name: c.categoryName, parentId: c.parentId,
    })));
    await VodService.ReplaceVodStreams(a.id, items.value.map((s) => ({
      streamId: s.streamId, name: s.name, streamIcon: s.streamIcon ?? null,
      rating: s.rating ?? null, categoryId: s.categoryId ?? null,
      containerExtension: s.containerExtension ?? null, added: s.added ?? null,
    })));
  }

  async function loadCached() {
    const a = active.value;
    if (!a) return;
    const rows = (await VodService.LoadVodStreams(a.id)) ?? [];
    if (rows.length > 0) {
      items.value = rows.map((r) => ({
        streamId: r.streamId, name: r.name, streamIcon: r.streamIcon ?? undefined,
        rating: r.rating ?? undefined, categoryId: r.categoryId ?? undefined,
        containerExtension: r.containerExtension ?? undefined, added: r.added ?? undefined,
      }));
    }
    const catRows = (await VodService.LoadVodCategories(a.id)) ?? [];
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

import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { useSourceStore } from "./sourceStore";
import { XtreamApi } from "../api/xtreamApi";
import { getDb } from "../db";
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
    const db = await getDb();
    await db.execute("DELETE FROM series_items WHERE source_id=?", [a.id]);
    await db.execute("DELETE FROM series_categories WHERE source_id=?", [a.id]);
    for (const c of categories.value) {
      await db.execute(
        "INSERT OR REPLACE INTO series_categories (category_id, source_id, name, parent_id) VALUES (?,?,?,?)",
        [c.categoryId, a.id, c.categoryName, c.parentId]
      );
    }
    for (const s of items.value) {
      await db.execute(
        `INSERT OR REPLACE INTO series_items
         (series_id, source_id, name, cover, plot, cast, director, genre, release_date, rating, category_id, added)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [s.seriesId, a.id, s.name, s.cover ?? null, s.plot ?? null, s.cast ?? null,
         s.director ?? null, s.genre ?? null, s.releaseDate ?? null, s.rating ?? null,
         s.categoryId ?? null, s.added ?? null]
      );
    }
  }

  async function loadCached() {
    const a = active.value;
    if (!a) return;
    const db = await getDb();
    const rows = await db.select<Array<{
      series_id: number; name: string; cover: string | null; plot: string | null;
      cast: string | null; director: string | null; genre: string | null;
      release_date: string | null; rating: string | null; category_id: string | null; added: string | null;
    }>>("SELECT * FROM series_items WHERE source_id=?", [a.id]);
    if (rows.length > 0) {
      items.value = rows.map((r) => ({
        seriesId: r.series_id, name: r.name, cover: r.cover ?? undefined,
        plot: r.plot ?? undefined, cast: r.cast ?? undefined, director: r.director ?? undefined,
        genre: r.genre ?? undefined, releaseDate: r.release_date ?? undefined,
        rating: r.rating ?? undefined, categoryId: r.category_id ?? undefined, added: r.added ?? undefined,
      }));
    }
    const catRows = await db.select<Array<{ category_id: string; name: string; parent_id: number }>>(
      "SELECT * FROM series_categories WHERE source_id=?", [a.id]
    );
    if (catRows.length > 0) {
      categories.value = catRows.map((r) => ({
        categoryId: r.category_id, categoryName: r.name, parentId: r.parent_id,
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

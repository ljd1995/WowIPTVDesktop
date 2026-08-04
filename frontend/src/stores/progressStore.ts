import { ref } from "vue";
import { defineStore } from "pinia";
import { FavoritesService, ProgressService } from "../../bindings/wowiptvdesktop/internal/services/index.js";
import type { FavoriteSeries, FavoriteStream, FavoriteVod, StreamType, WatchProgress } from "../types";

export const useProgressStore = defineStore("progress", () => {
  const progressList = ref<WatchProgress[]>([]);
  const favoriteStreams = ref<FavoriteStream[]>([]);
  const favoriteVods = ref<FavoriteVod[]>([]);
  const favoriteSeries = ref<FavoriteSeries[]>([]);

  async function loadAll() {
    const rows = (await ProgressService.ListProgress()) ?? [];
    progressList.value = rows.map((r) => ({
      contentId: r.contentId, sourceId: r.sourceId, contentType: r.contentType as StreamType,
      name: r.name, icon: r.icon ?? undefined, position: r.position, duration: r.duration,
      lastWatched: r.lastWatched,
    }));
    const bundle = await FavoritesService.ListFavorites();
    favoriteStreams.value = (bundle.streams ?? []).map((r) => ({
      streamId: r.streamId, sourceId: r.sourceId, name: r.name,
      iconUrl: r.iconUrl ?? undefined, categoryId: r.categoryId ?? undefined,
    }));
    favoriteVods.value = (bundle.vods ?? []).map((r) => ({
      vodId: r.vodId, sourceId: r.sourceId, name: r.name,
      iconUrl: r.iconUrl ?? undefined, categoryId: r.categoryId ?? undefined,
    }));
    favoriteSeries.value = (bundle.series ?? []).map((r) => ({
      seriesId: r.seriesId, sourceId: r.sourceId, name: r.name,
      coverUrl: r.coverUrl ?? undefined, categoryId: r.categoryId ?? undefined,
    }));
  }

  async function saveProgress(p: Omit<WatchProgress, "lastWatched">) {
    await ProgressService.SaveProgress({
      contentId: p.contentId, sourceId: p.sourceId, contentType: p.contentType,
      name: p.name, icon: p.icon ?? null, position: p.position, duration: p.duration,
      lastWatched: 0,
    });
    await loadAll();
  }

  async function isFavoriteStream(streamId: number, sourceId: number): Promise<boolean> {
    return FavoritesService.IsFavoriteStream(streamId, sourceId);
  }

  async function toggleFavoriteStream(f: FavoriteStream) {
    const added = await FavoritesService.ToggleFavoriteStream({
      streamId: f.streamId, sourceId: f.sourceId, name: f.name,
      iconUrl: f.iconUrl ?? null, categoryId: f.categoryId ?? null,
    });
    await loadAll();
    return added;
  }

  async function isFavoriteVod(vodId: number, sourceId: number): Promise<boolean> {
    return FavoritesService.IsFavoriteVod(vodId, sourceId);
  }

  async function toggleFavoriteVod(f: FavoriteVod) {
    const added = await FavoritesService.ToggleFavoriteVod({
      vodId: f.vodId, sourceId: f.sourceId, name: f.name,
      iconUrl: f.iconUrl ?? null, categoryId: f.categoryId ?? null,
    });
    await loadAll();
    return added;
  }

  async function isFavoriteSeries(seriesId: number, sourceId: number): Promise<boolean> {
    return FavoritesService.IsFavoriteSeries(seriesId, sourceId);
  }

  async function toggleFavoriteSeries(f: FavoriteSeries) {
    const added = await FavoritesService.ToggleFavoriteSeries({
      seriesId: f.seriesId, sourceId: f.sourceId, name: f.name,
      coverUrl: f.coverUrl ?? null, categoryId: f.categoryId ?? null,
    });
    await loadAll();
    return added;
  }

  async function clearAll() {
    await FavoritesService.ClearAll();
    await loadAll();
  }

  async function clearFavorites() {
    await FavoritesService.ClearFavorites();
    await loadAll();
  }

  async function clearHistory() {
    await ProgressService.ClearHistory();
    await loadAll();
  }

  async function clearProgress() {
    await clearHistory();
  }

  return {
    progressList, favoriteStreams, favoriteVods, favoriteSeries,
    loadAll, saveProgress, isFavoriteStream, toggleFavoriteStream,
    isFavoriteVod, toggleFavoriteVod,
    isFavoriteSeries, toggleFavoriteSeries,
    clearAll, clearFavorites, clearHistory, clearProgress,
  };
});

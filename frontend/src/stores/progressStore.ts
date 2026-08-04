import { ref } from "vue";
import { defineStore } from "pinia";
import { getDb } from "../db";
import type { FavoriteSeries, FavoriteStream, FavoriteVod, StreamType, WatchProgress } from "../types";

interface ProgressRow {
  content_id: string;
  source_id: number;
  content_type: StreamType;
  name: string;
  icon: string | null;
  position: number;
  duration: number;
  last_watched: number;
}

interface FavoriteStreamRow {
  stream_id: number;
  source_id: number;
  name: string;
  icon_url: string | null;
  category_id: number | null;
}

interface FavoriteVodRow {
  vod_id: number;
  source_id: number;
  name: string;
  icon_url: string | null;
  category_id: number | null;
}

interface FavoriteSeriesRow {
  series_id: number;
  source_id: number;
  name: string;
  cover_url: string | null;
  category_id: number | null;
}

function mapProgressRow(r: ProgressRow): WatchProgress {
  return {
    contentId: r.content_id,
    sourceId: r.source_id,
    contentType: r.content_type,
    name: r.name,
    icon: r.icon ?? undefined,
    position: r.position,
    duration: r.duration,
    lastWatched: r.last_watched,
  };
}

function mapStreamRow(r: FavoriteStreamRow): FavoriteStream {
  return {
    streamId: r.stream_id,
    sourceId: r.source_id,
    name: r.name,
    iconUrl: r.icon_url ?? undefined,
    categoryId: r.category_id ?? undefined,
  };
}

function mapVodRow(r: FavoriteVodRow): FavoriteVod {
  return {
    vodId: r.vod_id,
    sourceId: r.source_id,
    name: r.name,
    iconUrl: r.icon_url ?? undefined,
    categoryId: r.category_id ?? undefined,
  };
}

function mapSeriesRow(r: FavoriteSeriesRow): FavoriteSeries {
  return {
    seriesId: r.series_id,
    sourceId: r.source_id,
    name: r.name,
    coverUrl: r.cover_url ?? undefined,
    categoryId: r.category_id ?? undefined,
  };
}

export const useProgressStore = defineStore("progress", () => {
  const progressList = ref<WatchProgress[]>([]);
  const favoriteStreams = ref<FavoriteStream[]>([]);
  const favoriteVods = ref<FavoriteVod[]>([]);
  const favoriteSeries = ref<FavoriteSeries[]>([]);

  async function loadAll() {
    const db = await getDb();
    const rows = await db.select<ProgressRow[]>(
      "SELECT * FROM watch_progress ORDER BY last_watched DESC"
    );
    progressList.value = rows.map(mapProgressRow);
    const streamRows = await db.select<FavoriteStreamRow[]>("SELECT * FROM favorite_streams");
    favoriteStreams.value = streamRows.map(mapStreamRow);
    const vodRows = await db.select<FavoriteVodRow[]>("SELECT * FROM favorite_vods");
    favoriteVods.value = vodRows.map(mapVodRow);
    const seriesRows = await db.select<FavoriteSeriesRow[]>("SELECT * FROM favorite_series");
    favoriteSeries.value = seriesRows.map(mapSeriesRow);
  }

  async function saveProgress(p: Omit<WatchProgress, "lastWatched">) {
    const db = await getDb();
    await db.execute(
      `INSERT OR REPLACE INTO watch_progress
       (content_id, source_id, content_type, name, icon, position, duration, last_watched)
       VALUES (?,?,?,?,?,?,?,?)`,
      [p.contentId, p.sourceId, p.contentType, p.name, p.icon ?? null,
       p.position, p.duration, Math.floor(Date.now() / 1000)]
    );
    await loadAll();
  }

  async function isFavoriteStream(streamId: number, sourceId: number): Promise<boolean> {
    const db = await getDb();
    const rows = await db.select<{ c: number }[]>(
      "SELECT COUNT(*) as c FROM favorite_streams WHERE stream_id=? AND source_id=?",
      [streamId, sourceId]
    );
    return (rows[0]?.c ?? 0) > 0;
  }

  async function toggleFavoriteStream(f: FavoriteStream) {
    const db = await getDb();
    const existing = await isFavoriteStream(f.streamId, f.sourceId);
    if (existing) {
      await db.execute("DELETE FROM favorite_streams WHERE stream_id=? AND source_id=?", [f.streamId, f.sourceId]);
    } else {
      await db.execute(
        "INSERT INTO favorite_streams (stream_id, source_id, name, icon_url, category_id) VALUES (?,?,?,?,?)",
        [f.streamId, f.sourceId, f.name, f.iconUrl ?? null, f.categoryId ?? null]
      );
    }
    await loadAll();
    return !existing;
  }

  async function isFavoriteVod(vodId: number, sourceId: number): Promise<boolean> {
    const db = await getDb();
    const rows = await db.select<{ c: number }[]>(
      "SELECT COUNT(*) as c FROM favorite_vods WHERE vod_id=? AND source_id=?",
      [vodId, sourceId]
    );
    return (rows[0]?.c ?? 0) > 0;
  }

  async function toggleFavoriteVod(f: FavoriteVod) {
    const db = await getDb();
    const existing = await isFavoriteVod(f.vodId, f.sourceId);
    if (existing) {
      await db.execute("DELETE FROM favorite_vods WHERE vod_id=? AND source_id=?", [f.vodId, f.sourceId]);
    } else {
      await db.execute(
        "INSERT INTO favorite_vods (vod_id, source_id, name, icon_url, category_id) VALUES (?,?,?,?,?)",
        [f.vodId, f.sourceId, f.name, f.iconUrl ?? null, f.categoryId ?? null]
      );
    }
    await loadAll();
    return !existing;
  }

  async function isFavoriteSeries(seriesId: number, sourceId: number): Promise<boolean> {
    const db = await getDb();
    const rows = await db.select<{ c: number }[]>(
      "SELECT COUNT(*) as c FROM favorite_series WHERE series_id=? AND source_id=?",
      [seriesId, sourceId]
    );
    return (rows[0]?.c ?? 0) > 0;
  }

  async function toggleFavoriteSeries(f: FavoriteSeries) {
    const db = await getDb();
    const existing = await isFavoriteSeries(f.seriesId, f.sourceId);
    if (existing) {
      await db.execute("DELETE FROM favorite_series WHERE series_id=? AND source_id=?", [f.seriesId, f.sourceId]);
    } else {
      await db.execute(
        "INSERT INTO favorite_series (series_id, source_id, name, cover_url, category_id) VALUES (?,?,?,?,?)",
        [f.seriesId, f.sourceId, f.name, f.coverUrl ?? null, f.categoryId ?? null]
      );
    }
    await loadAll();
    return !existing;
  }

  async function clearAll() {
    const db = await getDb();
    await db.execute("DELETE FROM watch_progress");
    await db.execute("DELETE FROM favorite_streams");
    await db.execute("DELETE FROM favorite_vods");
    await db.execute("DELETE FROM favorite_series");
    await loadAll();
  }

  async function clearFavorites() {
    const db = await getDb();
    await db.execute("DELETE FROM favorite_streams");
    await db.execute("DELETE FROM favorite_vods");
    await db.execute("DELETE FROM favorite_series");
    await loadAll();
  }

  async function clearHistory() {
    const db = await getDb();
    await db.execute("DELETE FROM watch_progress");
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

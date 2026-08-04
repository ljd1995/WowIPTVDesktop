import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { invoke } from "@tauri-apps/api/core";
import { useSourceStore } from "./sourceStore";
import { XtreamApi } from "../api/xtreamApi";
import { parseM3u } from "../api/m3uParser";
import { getDb } from "../db";
import type { EpgEntry, LiveCategory, LiveStream, Source } from "../types";

export const useLiveStore = defineStore("live", () => {
  const sourceStore = useSourceStore();
  const categories = ref<LiveCategory[]>([]);
  const streams = ref<LiveStream[]>([]);
  const selectedCategory = ref<string | null>(null);
  const currentEpg = ref<EpgEntry[]>([]);
  const allEpg = ref<Record<number, EpgEntry[]>>({});
  const epgAborted = ref(false);
  const epgRequested = new Set<number>();
  const epgFetchQueue: number[] = [];
  let epgBusy = false;
  const selectedStreamId = ref<number | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);

  const active = computed(() => sourceStore.activeSource);
  const filteredStreams = computed(() =>
    selectedCategory.value == null
      ? streams.value
      : streams.value.filter((s) => String(s.categoryId) === selectedCategory.value)
  );

  async function loadCategories() {
    const a = active.value;
    if (!a) return;
    if (a.type === "m3u") return;
    const api = new XtreamApi(a);
    const list = await api.getLiveCategories();
    categories.value = list;
    const db = await getDb();
    await db.execute("DELETE FROM live_categories WHERE source_id=?", [a.id]);
    for (const c of list) {
      await db.execute(
        "INSERT OR REPLACE INTO live_categories (category_id, source_id, name, parent_id) VALUES (?,?,?,?)",
        [c.categoryId, a.id, c.categoryName, c.parentId]
      );
    }
  }

  async function loadStreams(source?: Source) {
    const a = source ?? active.value;
    if (!a) return;
    loading.value = true;
    error.value = null;
    try {
      if (a.type === "xtream") {
        const api = new XtreamApi(a);
        streams.value = await api.getLiveStreams();
      } else {
        streams.value = await loadM3uStreams(a);
      }
      cacheStreams(a);
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    } finally {
      loading.value = false;
    }
  }

  async function loadM3uStreams(a: Source) {
    let text: string;
    if (a.m3uContent) {
      text = a.m3uContent;
    } else {
      const res = await invoke<{ ok: boolean; status: number; body: string }>("http_request", {
        url: a.serverUrl,
        query: {},
        timeoutMs: 30000,
        method: "GET",
      }).catch((e) => {
        throw new Error(e instanceof Error ? e.message : String(e));
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      text = res.body;
    }
    const channels = parseM3u(text, a.m3uContent ? "" : a.serverUrl);
    const categoryMap = new Map<string, string>();
    const out: LiveStream[] = channels.map((ch, i) => {
      let catId = "0";
      if (ch.groupTitle) {
        if (!categoryMap.has(ch.groupTitle)) categoryMap.set(ch.groupTitle, String(i + 1));
        catId = categoryMap.get(ch.groupTitle)!;
      }
      return {
        streamId: i + 1, name: ch.name, streamIcon: ch.logo,
        categoryId: catId, m3uUrl: ch.url, tvArchive: 0,
      };
    });
    categories.value = [...categoryMap.entries()].map(([name, id]) => ({
      categoryId: id, categoryName: name, parentId: 0,
    }));
    return out;
  }

  async function cacheStreams(source?: Source) {
    const a = source ?? active.value;
    if (!a) return;
    const db = await getDb();
    await db.execute("DELETE FROM live_streams WHERE source_id=?", [a.id]);
    await db.execute("DELETE FROM live_categories WHERE source_id=?", [a.id]);
    for (const c of categories.value) {
      await db.execute(
        "INSERT OR REPLACE INTO live_categories (category_id, source_id, name, parent_id) VALUES (?,?,?,?)",
        [c.categoryId, a.id, c.categoryName, c.parentId]
      );
    }
    for (const s of streams.value) {
      await db.execute(
        `INSERT OR REPLACE INTO live_streams
         (stream_id, source_id, name, stream_icon, epg_channel_id, category_id, tv_archive, m3u_url, added)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [s.streamId, a.id, s.name, s.streamIcon ?? null, s.epgChannelId ?? null,
         s.categoryId ?? null, s.tvArchive ?? 0, s.m3uUrl ?? null, s.added ?? null]
      );
    }
  }

  async function loadCachedStreams() {
    const a = active.value;
    if (!a) return;
    epgRequested.clear();
    epgFetchQueue.length = 0;
    const db = await getDb();
    const rows = await db.select<Array<{
      stream_id: number; name: string; stream_icon: string | null;
      epg_channel_id: string | null; category_id: string | null; tv_archive: number | null; m3u_url: string | null; added: string | null;
    }>>("SELECT * FROM live_streams WHERE source_id=?", [a.id]);
    if (rows.length > 0) {
      streams.value = rows.map((r) => ({
        streamId: r.stream_id, name: r.name, streamIcon: r.stream_icon ?? undefined,
        epgChannelId: r.epg_channel_id ?? undefined, categoryId: r.category_id ?? undefined,
        tvArchive: r.tv_archive ?? 0, m3uUrl: r.m3u_url ?? undefined, added: r.added ?? undefined,
      }));
    }
    const catRows = await db.select<Array<{ category_id: string; name: string; parent_id: number }>>(
      "SELECT * FROM live_categories WHERE source_id=?", [a.id]
    );
    if (catRows.length > 0) {
      categories.value = catRows.map((r) => ({
        categoryId: r.category_id, categoryName: r.name, parentId: r.parent_id,
      }));
    }
  }

  async function loadEpg(streamId: number) {
    const a = active.value;
    if (!a || a.type === "m3u") return;
    const api = new XtreamApi(a);
    const res = await api.getShortEpg(streamId, 12);
    currentEpg.value = res.epg_listings ?? [];
  }

  async function loadAllEpg() {
    const a = active.value;
    if (!a || a.type === "m3u") return;
    const api = new XtreamApi(a);
    const map: Record<number, EpgEntry[]> = {};
    const channels = streams.value;
    epgAborted.value = false;
    const CONCURRENCY = 2;
    for (let i = 0; i < channels.length && !epgAborted.value; i += CONCURRENCY) {
      const batch = channels.slice(i, i + CONCURRENCY);
      await Promise.all(batch.map(async (s) => {
        if (epgAborted.value) return;
        try {
          const res = await api.getShortEpg(s.streamId, 12);
          const entries = res.epg_listings ?? [];
          if (entries.length > 0) map[s.streamId] = entries;
        } catch { /* 单频道失败忽略 */ }
      }));
      await new Promise((r) => setTimeout(r, 30));
    }
    if (epgAborted.value) return;
    allEpg.value = map;
  }

  function abortEpg() {
    epgAborted.value = true;
  }

  async function cacheEpgOne(streamId: number, entries: EpgEntry[]) {
    const a = active.value;
    if (!a) return;
    const db = await getDb();
    await db.execute("DELETE FROM epg_entries WHERE source_id=? AND stream_id=?", [a.id, streamId]);
    for (const e of entries) {
      await db.execute(
        `INSERT OR REPLACE INTO epg_entries
         (stream_id, epg_id, title, description, start_timestamp, stop_timestamp, now_playing, source_id)
         VALUES (?,?,?,?,?,?,?,?)`,
        [streamId, e.epgId ?? null, e.title ?? null, e.description ?? null,
         e.startTimestamp ?? null, e.stopTimestamp ?? null, e.nowPlaying ?? null, a.id]
      );
    }
  }

  async function drainEpgQueue() {
    if (epgBusy) return;
    epgBusy = true;
    const a = active.value;
    while (epgFetchQueue.length > 0 && !epgAborted.value && a) {
      const id = epgFetchQueue.shift()!;
      try {
        const api = new XtreamApi(a);
        const res = await api.getShortEpg(id, 12);
        const entries = res.epg_listings ?? [];
        if (entries.length > 0) {
          allEpg.value = { ...allEpg.value, [id]: entries };
          await cacheEpgOne(id, entries);
        }
      } catch { /* 单频道失败忽略 */ }
    }
    epgBusy = false;
  }

  function enqueueEpgFetch(streamId: number) {
    if (epgRequested.has(streamId) || epgAborted.value) return;
    epgRequested.add(streamId);
    epgFetchQueue.push(streamId);
    drainEpgQueue();
  }

  async function cacheEpg(source?: Source) {
    const a = source ?? active.value;
    if (!a) return;
    const db = await getDb();
    await db.execute("DELETE FROM epg_entries WHERE source_id=?", [a.id]);
    for (const [sid, entries] of Object.entries(allEpg.value)) {
      for (const e of entries) {
        await db.execute(
          `INSERT OR REPLACE INTO epg_entries
           (stream_id, epg_id, title, description, start_timestamp, stop_timestamp, now_playing, source_id)
           VALUES (?,?,?,?,?,?,?,?)`,
          [Number(sid), e.epgId ?? null, e.title ?? null, e.description ?? null,
           e.startTimestamp ?? null, e.stopTimestamp ?? null, e.nowPlaying ?? null, a.id]
        );
      }
    }
  }

  async function loadCachedEpg() {
    const a = active.value;
    if (!a) return;
    const db = await getDb();
    const rows = await db.select<Array<{
      stream_id: number; title: string | null; description: string | null;
      start_timestamp: number | null; stop_timestamp: number | null; now_playing: number | null;
    }>>("SELECT stream_id, title, description, start_timestamp, stop_timestamp, now_playing FROM epg_entries WHERE source_id=?", [a.id]);
    const map: Record<number, EpgEntry[]> = {};
    for (const r of rows) {
      if (!map[r.stream_id]) map[r.stream_id] = [];
      map[r.stream_id].push({
        title: r.title ?? undefined, description: r.description ?? undefined,
        startTimestamp: r.start_timestamp ?? undefined, stopTimestamp: r.stop_timestamp ?? undefined,
        nowPlaying: r.now_playing ?? undefined,
      });
    }
    allEpg.value = map;
  }

  function selectCategory(id: string | null) { selectedCategory.value = id; }
  function selectStream(id: number) {
    selectedStreamId.value = id;
    loadEpg(id);
  }

  return {
    categories, streams, selectedCategory, currentEpg, allEpg, selectedStreamId,
    loading, error, filteredStreams, active,
    loadCategories, loadStreams, loadCachedStreams, loadEpg, loadAllEpg, abortEpg, epgAborted, enqueueEpgFetch, cacheEpg, loadCachedEpg, cacheStreams,
    selectCategory, selectStream,
  };
});

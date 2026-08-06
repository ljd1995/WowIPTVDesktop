import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { HttpService, LiveService } from "../../bindings/wowiptvdesktop/internal/services/index.js";
import { useSourceStore } from "./sourceStore";
import { useSettingsStore } from "./settingsStore";
import { XtreamApi } from "../api/xtreamApi";
import { parseM3u } from "../api/m3uParser";
import { fetchM3uEpg } from "../api/m3uEpg";
import type { EpgEntry, LiveCategory, LiveStream, Source } from "../types";

export const useLiveStore = defineStore("live", () => {
  const sourceStore = useSourceStore();
  const EPG_STALE_TTL = 6 * 3600;
  const categories = ref<LiveCategory[]>([]);
  const streams = ref<LiveStream[]>([]);
  const selectedCategory = ref<string | null>(null);
  const currentEpg = ref<EpgEntry[]>([]);
  const allEpg = ref<Record<number, EpgEntry[]>>({});
  const epgAborted = ref(false);
  const epgRefreshing = ref(false);
  const epgRequested = new Set<number>();
  const epgFetchQueue: number[] = [];
  let epgBusy = false;
  let m3uEpgCache: { tvgUrl: string; map: Record<string, EpgEntry[]> } | null = null;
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
    await LiveService.ReplaceLiveCategories(a.id, list.map((c) => ({
      categoryId: c.categoryId, name: c.categoryName, parentId: c.parentId,
    })));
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
      const settingsStore = useSettingsStore();
      const res = await HttpService.HttpRequest(a.serverUrl, {}, 30000, "GET", settingsStore.globalUserAgent).catch((e) => {
        throw new Error(e instanceof Error ? e.message : String(e));
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      text = res.body;
    }
    const parsed = parseM3u(text, a.m3uContent ? "" : a.serverUrl);
    const channels = parsed.channels;
    if (parsed.tvgUrl && parsed.tvgUrl !== a.tvgUrl) {
      m3uEpgCache = null;
      await sourceStore.updateSource(a.id, {
        name: a.name, serverUrl: a.serverUrl, username: a.username, password: a.password,
        type: "m3u", m3uContent: a.m3uContent, tvgUrl: parsed.tvgUrl,
      });
    }
    const categoryMap = new Map<string, string>();
    const out: LiveStream[] = channels.map((ch, i) => {
      let catId = "0";
      if (ch.groupTitle) {
        if (!categoryMap.has(ch.groupTitle)) categoryMap.set(ch.groupTitle, String(i + 1));
        catId = categoryMap.get(ch.groupTitle)!;
      }
      return {
        streamId: i + 1, name: ch.name, streamIcon: ch.logo,
        epgChannelId: ch.tvgId, categoryId: catId, m3uUrl: ch.url, tvArchive: 0,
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
    await LiveService.ReplaceLiveCategories(a.id, categories.value.map((c) => ({
      categoryId: c.categoryId, name: c.categoryName, parentId: c.parentId,
    })));
    await LiveService.ReplaceLiveStreams(a.id, streams.value.map((s) => ({
      streamId: s.streamId, name: s.name, streamIcon: s.streamIcon ?? null,
      epgChannelId: s.epgChannelId ?? null, categoryId: s.categoryId ?? null,
      tvArchive: s.tvArchive ?? 0, m3uUrl: s.m3uUrl ?? null, added: s.added ?? null,
    })));
  }

  async function loadCachedStreams() {
    const a = active.value;
    if (!a) return;
    epgRequested.clear();
    epgFetchQueue.length = 0;
    const rows = (await LiveService.LoadLiveStreams(a.id)) ?? [];
    const contentHasTvgId = a.m3uContent ? a.m3uContent.includes("tvg-id=") : true;
    const cacheMissingEpgIds = a.type === "m3u" && rows.length > 0 && contentHasTvgId && !rows.some((r) => r.epgChannelId);
    if (rows.length > 0 && !cacheMissingEpgIds) {
      streams.value = rows.map((r) => ({
        streamId: r.streamId, name: r.name, streamIcon: r.streamIcon ?? undefined,
        epgChannelId: r.epgChannelId ?? undefined, categoryId: r.categoryId ?? undefined,
        tvArchive: r.tvArchive ?? 0, m3uUrl: r.m3uUrl ?? undefined, added: r.added ?? undefined,
      }));
    } else if (cacheMissingEpgIds) {
      streams.value = [];
    }
    const catRows = (await LiveService.LoadLiveCategories(a.id)) ?? [];
    if (catRows.length > 0) {
      categories.value = catRows.map((r) => ({
        categoryId: r.categoryId, categoryName: r.name, parentId: r.parentId,
      }));
    }
  }

  async function getM3uEpg(a: Source): Promise<Record<string, EpgEntry[]>> {
    if (!a.tvgUrl) return {};
    if (m3uEpgCache?.tvgUrl === a.tvgUrl) return m3uEpgCache.map;
    const settingsStore = useSettingsStore();
    const map = await fetchM3uEpg(a.tvgUrl, settingsStore.globalUserAgent);
    m3uEpgCache = { tvgUrl: a.tvgUrl, map };
    return map;
  }

  async function loadEpg(streamId: number) {
    const a = active.value;
    if (!a) return;
    if (a.type === "m3u") {
      const s = streams.value.find((x) => x.streamId === streamId);
      if (!s) return;
      const map = await getM3uEpg(a);
      currentEpg.value = s.epgChannelId ? (map[s.epgChannelId] ?? []) : [];
      return;
    }
    const api = new XtreamApi(a);
    const res = await api.getShortEpg(streamId, 12);
    currentEpg.value = res.epg_listings ?? [];
  }

  function isEpgStale(a: Source): boolean {
    if (!a.epgUpdatedAt) return true;
    return Math.floor(Date.now() / 1000) - a.epgUpdatedAt > EPG_STALE_TTL;
  }

  async function loadAllEpg() {
    const a = active.value;
    if (!a) return;
    if (a.type === "m3u") {
      if (epgAborted.value) return;
      if (!a.tvgUrl) return;
      const map = await getM3uEpg(a);
      if (epgAborted.value) return;
      allEpg.value = {};
      for (const s of streams.value) {
        const key = s.epgChannelId;
        if (!key) continue;
        const entries = map[key];
        if (entries?.length) allEpg.value[s.streamId] = entries;
      }
      if (!epgAborted.value) await sourceStore.markEpgUpdated(a.id);
      return;
    }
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
    if (!epgAborted.value) await sourceStore.markEpgUpdated(a.id);
  }

  function abortEpg() {
    epgAborted.value = true;
  }

  async function refreshEpg() {
    if (epgRefreshing.value || epgAborted.value) return;
    epgRefreshing.value = true;
    try {
      await loadAllEpg();
      if (!epgAborted.value) await cacheEpg();
    } finally {
      epgRefreshing.value = false;
    }
  }

  async function cacheEpgOne(streamId: number, entries: EpgEntry[]) {
    const a = active.value;
    if (!a) return;
    await LiveService.ReplaceEpgForStream(a.id, streamId, entries.map((e) => ({
      streamId, epgId: e.epgId ?? null, title: e.title ?? null, description: e.description ?? null,
      startTimestamp: e.startTimestamp ?? null, stopTimestamp: e.stopTimestamp ?? null,
      nowPlaying: e.nowPlaying ?? null,
    })));
  }

  async function drainEpgQueue() {
    if (epgBusy) return;
    epgBusy = true;
    const a = active.value;
    while (epgFetchQueue.length > 0 && !epgAborted.value && a) {
      const id = epgFetchQueue.shift()!;
      try {
        let entries: EpgEntry[] = [];
        if (a.type === "m3u") {
          if (!a.tvgUrl) continue;
          const map = await getM3uEpg(a);
          const s = streams.value.find((x) => x.streamId === id);
          entries = s?.epgChannelId ? (map[s.epgChannelId] ?? []) : [];
        } else {
          const api = new XtreamApi(a);
          const res = await api.getShortEpg(id, 12);
          entries = res.epg_listings ?? [];
        }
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
    const flat: Array<{
      streamId: number; epgId?: string; title?: string; description?: string;
      startTimestamp?: number; stopTimestamp?: number; nowPlaying?: number;
    }> = [];
    for (const [sid, entries] of Object.entries(allEpg.value)) {
      for (const e of entries) {
        flat.push({
          streamId: Number(sid), epgId: e.epgId, title: e.title, description: e.description,
          startTimestamp: e.startTimestamp, stopTimestamp: e.stopTimestamp, nowPlaying: e.nowPlaying,
        });
      }
    }
    await LiveService.ReplaceEpgForSource(a.id, flat.map((e) => ({
      streamId: e.streamId, epgId: e.epgId ?? null, title: e.title ?? null, description: e.description ?? null,
      startTimestamp: e.startTimestamp ?? null, stopTimestamp: e.stopTimestamp ?? null, nowPlaying: e.nowPlaying ?? null,
    })));
  }

  async function loadCachedEpg() {
    const a = active.value;
    if (!a) return;
    const rows = (await LiveService.LoadEpg(a.id)) ?? [];
    const map: Record<number, EpgEntry[]> = {};
    for (const r of rows) {
      if (!map[r.streamId]) map[r.streamId] = [];
      map[r.streamId].push({
        title: r.title ?? undefined, description: r.description ?? undefined,
        startTimestamp: r.startTimestamp ?? undefined, stopTimestamp: r.stopTimestamp ?? undefined,
        nowPlaying: r.nowPlaying ?? undefined,
      });
    }
    allEpg.value = map;
  }

  function selectCategory(id: string | null) { selectedCategory.value = id; }
  function selectStream(id: number) {
    selectedStreamId.value = id;
    loadEpg(id);
  }

  function reset() {
    categories.value = [];
    streams.value = [];
    selectedCategory.value = null;
    selectedStreamId.value = null;
    currentEpg.value = [];
    allEpg.value = {};
    epgRequested.clear();
    epgFetchQueue.length = 0;
    epgAborted.value = false;
    m3uEpgCache = null;
    error.value = null;
  }

  return {
    categories, streams, selectedCategory, currentEpg, allEpg, selectedStreamId,
    loading, error, filteredStreams, active,
    loadCategories, loadStreams, loadCachedStreams, loadEpg, loadAllEpg, abortEpg, epgAborted, epgRefreshing, refreshEpg, enqueueEpgFetch, cacheEpg, loadCachedEpg, cacheStreams, isEpgStale,
    selectCategory, selectStream, reset,
  };
});

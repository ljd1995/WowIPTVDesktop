import { ref } from "vue";
import { defineStore } from "pinia";
import { useLiveStore } from "./liveStore";
import { useVodStore } from "./vodStore";
import { useSeriesStore } from "./seriesStore";
import { XtreamApi } from "../api/xtreamApi";
import { SourcesService } from "../../bindings/wowiptvdesktop/internal/services/index.js";
import type { Source, UserInfo } from "../types";

export const useSyncStore = defineStore("sync", () => {
  const live = useLiveStore();
  const vod = useVodStore();
  const series = useSeriesStore();
  const syncing = ref(false);
  const userInfo = ref<Record<number, UserInfo>>({});
  const lastError = ref<string | null>(null);

  async function saveUserInfo(sourceId: number, info: UserInfo | undefined) {
    if (!info) return;
    userInfo.value[sourceId] = info;
    await SourcesService.SaveUserInfo({
      sourceId, username: info.username ?? null, expDate: info.expDate ?? null,
      maxConnections: info.maxConnections ?? null, activeCons: info.activeCons ?? null,
      status: info.status ?? null, auth: info.auth ?? null, createdAt: info.createdAt ?? null,
    });
  }

  async function loadUserInfo(sourceId: number) {
    const r = await SourcesService.LoadUserInfo(sourceId);
    if (r.username !== null || r.expDate !== null || r.status !== null) {
      userInfo.value[sourceId] = {
        username: r.username ?? undefined,
        expDate: r.expDate ?? undefined,
        maxConnections: r.maxConnections ?? undefined,
        activeCons: r.activeCons ?? undefined,
        status: r.status ?? undefined,
        auth: r.auth ?? undefined,
        createdAt: r.createdAt ?? undefined,
      };
    }
  }

  async function syncSource(source: Source): Promise<void> {
    syncing.value = true;
    lastError.value = null;
    try {
      if (source.type === "xtream") {
        const api = new XtreamApi(source);
        const auth = await api.authenticate();
        const ui = auth.userInfo;
        if (ui) await saveUserInfo(source.id, ui);
        live.categories = await api.getLiveCategories();
        live.streams = await api.getLiveStreams();
        vod.categories = await api.getVodCategories();
        vod.items = await api.getVodStreams();
        series.categories = await api.getSeriesCategories();
        series.items = await api.getSeries();
        await live.cacheStreams(source);
        await vod.cacheAll(source);
        await series.cacheAll(source);
        await live.loadAllEpg();
        await live.cacheEpg(source);
      } else {
        await live.loadStreams(source);
        await live.cacheStreams(source);
      }
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      syncing.value = false;
    }
  }

  return { syncing, userInfo, lastError, syncSource, saveUserInfo, loadUserInfo };
});

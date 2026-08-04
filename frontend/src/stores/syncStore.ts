import { ref } from "vue";
import { defineStore } from "pinia";
import { useLiveStore } from "./liveStore";
import { useVodStore } from "./vodStore";
import { useSeriesStore } from "./seriesStore";
import { XtreamApi } from "../api/xtreamApi";
import { getDb } from "../db";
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
    const db = await getDb();
    await db.execute(
      `INSERT OR REPLACE INTO user_info
       (source_id, username, exp_date, max_connections, active_cons, status, auth, created_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      [sourceId, info.username ?? null, info.expDate ?? null, info.maxConnections ?? null,
       info.activeCons ?? null, info.status ?? null, info.auth ?? null, info.createdAt ?? null]
    );
  }

  async function loadUserInfo(sourceId: number) {
    const db = await getDb();
    const rows = await db.select<Array<{
      source_id: number; username: string | null; exp_date: string | null;
      max_connections: string | null; active_cons: string | null;
      status: string | null; auth: number | null; created_at: string | null;
    }>>("SELECT * FROM user_info WHERE source_id=?", [sourceId]);
    if (rows.length > 0) {
      const r = rows[0];
      userInfo.value[sourceId] = {
        username: r.username ?? undefined,
        expDate: r.exp_date ?? undefined,
        maxConnections: r.max_connections ?? undefined,
        activeCons: r.active_cons ?? undefined,
        status: r.status ?? undefined,
        auth: r.auth ?? undefined,
        createdAt: r.created_at ?? undefined,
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

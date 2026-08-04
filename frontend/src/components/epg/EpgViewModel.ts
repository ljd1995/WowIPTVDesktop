import { ref } from "vue";
import type { Source } from "../../types";
import { XtreamApi } from "../../api/xtreamApi";

export interface TimelineChannel {
  streamId: number;
  name: string;
  iconUrl?: string;
  epgChannelId?: string;
}

export interface TimelineProgram {
  title?: string;
  description?: string;
  startTimestamp?: number;
  stopTimestamp?: number;
  nowPlaying?: number;
}

export type EpgMap = Record<number, TimelineProgram[]>;

export function useEpgData() {
  const channels = ref<TimelineChannel[]>([]);
  const epgMap = ref<EpgMap>({});
  const loading = ref(false);
  const error = ref<string | null>(null);

  async function load(source: Source, allStreams: TimelineChannel[]) {
    if (source.type === "m3u") return;
    loading.value = true;
    error.value = null;
    channels.value = allStreams;
    try {
      const api = new XtreamApi(source);
      const table = await api.getSimpleDataTable();
      // 按 epgChannelId 映射到频道
      const byEpgId = new Map<string, TimelineProgram[]>();
      for (const [k, v] of Object.entries(table)) byEpgId.set(k, v);
      const map: EpgMap = {};
      for (const ch of allStreams) {
        const key = ch.epgChannelId ?? String(ch.streamId);
        const entries = byEpgId.get(key) ?? byEpgId.get(String(ch.streamId)) ?? [];
        if (entries.length > 0) map[ch.streamId] = entries;
      }
      epgMap.value = map;
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    } finally {
      loading.value = false;
    }
  }

  return { channels, epgMap, loading, error, load };
}

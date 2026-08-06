import { computed, ref } from "vue";
import { defineStore } from "pinia";
import type { Source, SourceType } from "../types";
import { SourcesService } from "../../bindings/wowiptvdesktop/internal/services/index.js";

interface SourceInput {
  name: string; serverUrl: string;
  username: string; password: string; type: SourceType;
  m3uContent?: string;
  tvgUrl?: string;
}

interface Row {
  id: number; name: string; serverUrl: string;
  username: string; password: string; type: SourceType;
  isActive: number; m3uContent: string | null; tvgUrl: string | null; epgUpdatedAt: number | null;
}

function mapRow(r: Row): Source {
  return {
    id: r.id, name: r.name, serverUrl: r.serverUrl,
    username: r.username, password: r.password, type: r.type,
    isActive: r.isActive === 1,
    m3uContent: r.m3uContent ?? undefined,
    tvgUrl: r.tvgUrl ?? undefined,
    epgUpdatedAt: r.epgUpdatedAt ?? undefined,
  };
}

export const useSourceStore = defineStore("source", () => {
  const sources = ref<Source[]>([]);
  const loaded = ref(false);

  const activeSource = computed(() => sources.value.find((s) => s.isActive) ?? null);

  async function loadSources() {
    const rows = (await SourcesService.ListSources()) ?? [];
    if (rows.length === 0) {
      migrateFromLocalStorage();
    } else {
      sources.value = (rows as unknown as Row[]).map(mapRow);
      if (!sources.value.some((s) => s.isActive) && sources.value.length > 0) {
        const first = sources.value[0];
        await SourcesService.ActivateSource(first.id);
        first.isActive = true;
      }
    }
    loaded.value = true;
  }

  function migrateFromLocalStorage() {
    try {
      const raw = localStorage.getItem("wowiptv_sources");
      if (!raw) return;
      const arr = JSON.parse(raw) as Source[];
      sources.value = arr;
    } catch { /* ignore */ }
  }

  async function addSource(input: SourceInput): Promise<Source> {
    const created = await SourcesService.CreateSource({
      name: input.name, serverUrl: input.serverUrl,
      username: input.username, password: input.password, type: input.type,
      m3uContent: input.m3uContent ?? null,
      tvgUrl: input.tvgUrl ?? null,
    });
    const src: Source = { id: created.id, ...input, isActive: created.isActive === 1 };
    sources.value.push(src);
    return src;
  }

  async function updateSource(id: number, input: SourceInput) {
    await SourcesService.UpdateSource(id, {
      name: input.name, serverUrl: input.serverUrl,
      username: input.username, password: input.password, type: input.type,
      m3uContent: input.m3uContent ?? null,
      tvgUrl: input.tvgUrl ?? null,
    });
    const idx = sources.value.findIndex((s) => s.id === id);
    if (idx >= 0) sources.value[idx] = { ...sources.value[idx], ...input };
  }

  async function removeSource(id: number) {
    await SourcesService.DeleteSource(id);
    sources.value = sources.value.filter((s) => s.id !== id);
  }

  async function switchSource(id: number) {
    await SourcesService.ActivateSource(id);
    sources.value.forEach((s) => (s.isActive = s.id === id));
  }

  async function markEpgUpdated(id: number) {
    const ts = Math.floor(Date.now() / 1000);
    await SourcesService.UpdateEpgTimestamp(id, ts);
    const s = sources.value.find((x) => x.id === id);
    if (s) s.epgUpdatedAt = ts;
  }

  return {
    sources, loaded, activeSource,
    loadSources, addSource, updateSource, removeSource, switchSource, markEpgUpdated,
  };
});

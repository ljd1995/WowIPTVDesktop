import { computed, ref } from "vue";
import { defineStore } from "pinia";
import type { Source, SourceType } from "../types";
import { getDb } from "../db";

interface SourceInput {
  name: string; serverUrl: string;
  username: string; password: string; type: SourceType;
  m3uContent?: string;
}

interface Row {
  id: number; name: string; server_url: string;
  username: string; password: string; type: SourceType; is_active: number;
  m3u_content: string | null;
}

function mapRow(r: Row): Source {
  return {
    id: r.id, name: r.name, serverUrl: r.server_url,
    username: r.username, password: r.password, type: r.type,
    isActive: r.is_active === 1,
    m3uContent: r.m3u_content ?? undefined,
  };
}

export const useSourceStore = defineStore("source", () => {
  const sources = ref<Source[]>([]);
  const loaded = ref(false);

  const activeSource = computed(() => sources.value.find((s) => s.isActive) ?? null);

  async function loadSources() {
    const db = await getDb();
    const rows = await db.select<Row[]>("SELECT * FROM sources ORDER BY id");
    if (rows.length === 0) {
      migrateFromLocalStorage();
    } else {
      sources.value = rows.map(mapRow);
      if (!sources.value.some((s) => s.isActive) && sources.value.length > 0) {
        const first = sources.value[0];
        await db.execute("UPDATE sources SET is_active=1 WHERE id=?", [first.id]);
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
    const db = await getDb();
    const anyActive = sources.value.some((s) => s.isActive);
    const r = await db.execute(
      "INSERT INTO sources (name, server_url, username, password, type, is_active, m3u_content) VALUES (?,?,?,?,?,?,?)",
      [input.name, input.serverUrl, input.username, input.password, input.type, anyActive ? 0 : 1, input.m3uContent ?? null]
    );
    const id = r.lastInsertId!;
    if (!anyActive) {
      sources.value.forEach((s) => (s.isActive = false));
    }
    const created: Source = { id, ...input, isActive: !anyActive };
    sources.value.push(created);
    return created;
  }

  async function updateSource(id: number, input: SourceInput) {
    const db = await getDb();
    await db.execute(
      "UPDATE sources SET name=?, server_url=?, username=?, password=?, type=?, m3u_content=? WHERE id=?",
      [input.name, input.serverUrl, input.username, input.password, input.type, input.m3uContent ?? null, id]
    );
    const idx = sources.value.findIndex((s) => s.id === id);
    if (idx >= 0) sources.value[idx] = { ...sources.value[idx], ...input };
  }

  async function removeSource(id: number) {
    const db = await getDb();
    const wasActive = sources.value.find((s) => s.id === id)?.isActive;
    await db.execute("DELETE FROM sources WHERE id=?", [id]);
    sources.value = sources.value.filter((s) => s.id !== id);
    if (wasActive && sources.value.length > 0) {
      const next = sources.value[0];
      await db.execute("UPDATE sources SET is_active=1 WHERE id=?", [next.id]);
      next.isActive = true;
    }
  }

  async function switchSource(id: number) {
    const db = await getDb();
    await db.execute("UPDATE sources SET is_active=0");
    await db.execute("UPDATE sources SET is_active=1 WHERE id=?", [id]);
    sources.value.forEach((s) => (s.isActive = s.id === id));
  }

  return {
    sources, loaded, activeSource,
    loadSources, addSource, updateSource, removeSource, switchSource,
  };
});

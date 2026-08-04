import { ref } from "vue";
import { defineStore } from "pinia";
import type { StreamType } from "../types";

export const usePlayerStore = defineStore("player", () => {
  const active = ref(false);
  const url = ref("");
  const type = ref<StreamType>("live");
  const title = ref("");
  const seriesId = ref<number | null>(null);

  function play(opts: { url: string; type: StreamType; title?: string; seriesId?: number }) {
    url.value = opts.url;
    type.value = opts.type;
    title.value = opts.title ?? "";
    seriesId.value = opts.seriesId ?? null;
    active.value = true;
  }

  function close() {
    active.value = false;
    url.value = "";
    seriesId.value = null;
  }

  return { active, url, type, title, seriesId, play, close };
});

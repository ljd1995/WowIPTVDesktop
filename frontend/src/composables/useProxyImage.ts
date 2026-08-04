import { ref, watchEffect } from "vue";
import { proxyImageUrlQueued } from "../api/proxyImage";

export function useProxyImage(src: () => string | undefined) {
  const url = ref<string | null>(null);
  watchEffect(async () => {
    const s = src();
    url.value = null;
    if (s) url.value = await proxyImageUrlQueued(s);
  });
  return url;
}
